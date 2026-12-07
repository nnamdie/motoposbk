import { EntityManager, LockMode } from '@mikro-orm/core';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import { User } from '../../auth/entities/user.entity';
import { Item } from '../../inventory/entities/item.entity';
import { Reservation } from '../../inventory/entities/reservation.entity';
import { StockEntry } from '../../inventory/entities/stock-entry.entity';
import { ReservationStatus } from '../../inventory/enums/reservation-status.enum';
import { StockEntryStatus } from '../../inventory/enums/stock-entry-status.enum';
import { StockEntryType } from '../../inventory/enums/stock-entry-type.enum';
import { Invoice } from '../entities/invoice.entity';
import { Order } from '../entities/order.entity';
import { OrderItem } from '../entities/order-item.entity';
import { Payment } from '../entities/payment.entity';
import { PaymentSchedule } from '../entities/payment-schedule.entity';
import { InvoiceStatus } from '../enums/invoice-status.enum';
import { OrderStatus } from '../enums/order-status.enum';
import { PaymentStatus } from '../enums/payment-status.enum';
import { ScheduleStatus } from '../enums/schedule-status.enum';

/** Which statuses an order may move to from each status */
export const ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  [OrderStatus.PENDING]: [
    OrderStatus.CONFIRMED,
    OrderStatus.PROCESSING,
    OrderStatus.CANCELLED,
  ],
  [OrderStatus.CONFIRMED]: [
    OrderStatus.PROCESSING,
    OrderStatus.SHIPPED,
    OrderStatus.DELIVERED,
    OrderStatus.CANCELLED,
  ],
  [OrderStatus.PROCESSING]: [
    OrderStatus.SHIPPED,
    OrderStatus.DELIVERED,
    OrderStatus.CANCELLED,
  ],
  [OrderStatus.SHIPPED]: [OrderStatus.DELIVERED],
  [OrderStatus.DELIVERED]: [],
  [OrderStatus.CANCELLED]: [],
};

@Injectable()
export class OrderLifecycleService {
  private readonly logger = new Logger(OrderLifecycleService.name);

  constructor(private readonly em: EntityManager) {}

  async updateStatus(
    businessId: string,
    orderId: number,
    status: OrderStatus,
    user: User,
    notes?: string,
  ): Promise<Order> {
    if (status === OrderStatus.CANCELLED) {
      throw new BadRequestException('Use the cancel endpoint to cancel');
    }

    return this.em.transactional(async (em) => {
      const order = await this.lockOrder(em, businessId, orderId);

      this.assertTransition(order.status, status);

      if (status === OrderStatus.DELIVERED) {
        await this.deliver(em, order, user);
      }

      order.status = status;
      order.updatedBy = user;
      if (notes) {
        order.notes = [order.notes, notes].filter(Boolean).join('\n');
      }
      await em.flush();

      this.logger.log(`Order ${order.orderNumber} -> ${status}`);
      return order;
    });
  }

  async cancel(
    businessId: string,
    orderId: number,
    reason: string,
    user: User,
  ): Promise<Order> {
    return this.em.transactional(async (em) => {
      const order = await this.lockOrder(em, businessId, orderId);

      this.assertTransition(order.status, OrderStatus.CANCELLED);

      const invoices = await em.find(Invoice, { order });
      const netPaid = invoices.reduce(
        (sum, i) => sum + Number(i.paidAmount),
        0,
      );

      if (netPaid > 0) {
        throw new BadRequestException(
          `₦${netPaid.toLocaleString()} has been paid on this order. Record the refund first.`,
        );
      }

      await this.releaseStock(em, order);

      for (const invoice of invoices) {
        if (invoice.status !== InvoiceStatus.VOIDED) {
          invoice.status = InvoiceStatus.VOIDED;
          invoice.voidedAt = new Date();
          invoice.voidedBy = user;
          invoice.voidReason = `Order cancelled: ${reason}`;
        }
        await em.nativeUpdate(
          Payment,
          { invoice, status: PaymentStatus.PENDING },
          {
            status: PaymentStatus.CANCELLED,
            failedAt: new Date(),
            failureReason: 'Order cancelled',
          },
        );
        await em.nativeUpdate(
          PaymentSchedule,
          { invoice, status: { $ne: ScheduleStatus.PAID } },
          { status: ScheduleStatus.CANCELLED },
        );
      }

      order.status = OrderStatus.CANCELLED;
      order.cancelledAt = new Date();
      order.cancelledBy = user;
      order.cancellationReason = reason;
      order.updatedBy = user;
      await em.flush();

      this.logger.log(`Order ${order.orderNumber} cancelled: ${reason}`);
      return order;
    });
  }

  /**
   * Hand the goods over: stock physically leaves the shop.
   */
  private async deliver(
    em: EntityManager,
    order: Order,
    user: User,
  ): Promise<void> {
    const lines = await em.find(OrderItem, { order }, { populate: ['item'] });
    const items = await this.lockItems(em, lines);

    for (const line of lines) {
      const item = items.get(line.item.id);

      if (!item.trackStock) {
        line.fulfilledQuantity = line.quantity;
        continue;
      }

      if (line.reservedQuantity < line.quantity) {
        throw new BadRequestException(
          `${line.itemName}: only ${line.reservedQuantity} of ${line.quantity} unit(s) are in stock for this order`,
        );
      }

      const previousStock = item.totalStock;

      item.totalStock -= line.quantity;
      item.reservedStock = Math.max(
        0,
        item.reservedStock - line.reservedQuantity,
      );
      line.reservedQuantity = 0;
      line.fulfilledQuantity = line.quantity;

      em.create(StockEntry, {
        business: order.business,
        item,
        type: StockEntryType.SALE,
        quantity: -line.quantity,
        previousStock,
        newStock: item.totalStock,
        reference: order.orderNumber,
        notes: `Delivered on order ${order.orderNumber}`,
        status: StockEntryStatus.COMPLETED,
        processedBy: user,
        processedAt: new Date(),
        createdBy: user,
      });
    }

    await em.nativeUpdate(
      Reservation,
      { orderItem: { $in: lines }, status: ReservationStatus.ACTIVE },
      { status: ReservationStatus.FULFILLED, fulfilledAt: new Date() },
    );
    order.deliveredAt = new Date();
  }

  /**
   * Return held units to the shelf and drop waiting pre-orders.
   */
  private async releaseStock(em: EntityManager, order: Order): Promise<void> {
    const lines = await em.find(OrderItem, { order }, { populate: ['item'] });
    const items = await this.lockItems(em, lines);

    for (const line of lines) {
      const item = items.get(line.item.id);

      if (item.trackStock && line.reservedQuantity > 0) {
        item.reservedStock = Math.max(
          0,
          item.reservedStock - line.reservedQuantity,
        );
      }
      line.reservedQuantity = 0;
    }

    await em.nativeUpdate(
      Reservation,
      {
        orderItem: { $in: lines },
        status: {
          $in: [ReservationStatus.ACTIVE, ReservationStatus.FULFILLED],
        },
      },
      { status: ReservationStatus.CANCELLED },
    );
    await em.flush();

    // Freed stock goes to the next customer waiting for it
    for (const item of items.values()) {
      await this.allocateToWaiting(em, item);
    }
  }

  private async allocateToWaiting(em: EntityManager, item: Item) {
    if (!item.trackStock || item.availableStock <= 0) return;

    const waiting = await em.find(
      Reservation,
      {
        item,
        status: ReservationStatus.ACTIVE,
        $or: [{ expiryDate: null }, { expiryDate: { $gt: new Date() } }],
      },
      { orderBy: { createdAt: 'ASC' }, populate: ['orderItem'] },
    );

    for (const reservation of waiting) {
      const allocate = Math.min(
        reservation.remainingQuantity,
        item.availableStock,
      );

      if (allocate <= 0) break;
      reservation.fulfilledQuantity += allocate;
      item.reservedStock += allocate;
      if (reservation.orderItem) {
        reservation.orderItem.reservedQuantity += allocate;
        reservation.orderItem.fulfilledQuantity += allocate;
      }
      if (reservation.isFullyFulfilled) {
        reservation.status = ReservationStatus.FULFILLED;
        reservation.fulfilledAt = new Date();
      }
    }
    await em.flush();
  }

  private async lockOrder(
    em: EntityManager,
    businessId: string,
    orderId: number,
  ): Promise<Order> {
    const order = await em.findOne(
      Order,
      { id: orderId, business: { ggId: businessId } },
      { lockMode: LockMode.PESSIMISTIC_WRITE },
    );

    if (!order) throw new NotFoundException('Order not found');
    return order;
  }

  /** Lock items in id order so concurrent orders can't deadlock */
  private async lockItems(
    em: EntityManager,
    lines: OrderItem[],
  ): Promise<Map<number, Item>> {
    const ids = [...new Set(lines.map((l) => l.item.id))].sort((a, b) => a - b);
    const items = await em.find(
      Item,
      { id: { $in: ids } },
      { lockMode: LockMode.PESSIMISTIC_WRITE, orderBy: { id: 'ASC' } },
    );

    return new Map(items.map((i) => [i.id, i]));
  }

  private assertTransition(from: OrderStatus, to: OrderStatus) {
    if (!ORDER_TRANSITIONS[from]?.includes(to)) {
      throw new BadRequestException(
        `An order that is ${from} cannot be moved to ${to}`,
      );
    }
  }
}
