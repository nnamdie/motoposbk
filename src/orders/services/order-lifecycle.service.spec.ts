import { EntityManager } from '@mikro-orm/core';
import { BadRequestException } from '@nestjs/common';

import { Invoice } from '../entities/invoice.entity';
import { Order } from '../entities/order.entity';
import { OrderItem } from '../entities/order-item.entity';
import { OrderStatus } from '../enums/order-status.enum';
import {
  ORDER_TRANSITIONS,
  OrderLifecycleService,
} from './order-lifecycle.service';

/**
 * A tiny in-memory stand-in for the EntityManager. It only knows the calls
 * the lifecycle service makes, which keeps these tests about business rules
 * rather than ORM plumbing.
 */
function buildEm(state: {
  order: any;
  invoices?: any[];
  orderItems?: any[];
  items?: any[];
}) {
  const persisted: any[] = [];
  const em: any = {
    persisted,
    transactional: jest.fn((fn: any) => fn(em)),
    findOne: jest.fn(async (entity: any) =>
      entity === Order ? state.order : null,
    ),
    find: jest.fn(async (entity: any) => {
      if (entity === Invoice) return state.invoices ?? [];
      if (entity === OrderItem) return state.orderItems ?? [];
      if (entity?.name === 'Item') return state.items ?? [];
      return [];
    }),
    populate: jest.fn(async (e: any) => e),
    create: jest.fn((_e: any, data: any) => data),
    persist: jest.fn((e: any) => {
      persisted.push(e);
      return em;
    }),
    flush: jest.fn(async () => undefined),
    nativeUpdate: jest.fn(async () => 0),
  };

  return em as EntityManager & { persisted: any[] };
}

const user: any = { id: 1, firstName: 'Ada', lastName: 'Obi' };

describe('OrderLifecycleService', () => {
  describe('transition table', () => {
    it('never lets a finished order move again', () => {
      expect(ORDER_TRANSITIONS[OrderStatus.DELIVERED]).toEqual([]);
      expect(ORDER_TRANSITIONS[OrderStatus.CANCELLED]).toEqual([]);
    });

    it('does not allow cancelling once shipped', () => {
      expect(ORDER_TRANSITIONS[OrderStatus.SHIPPED]).not.toContain(
        OrderStatus.CANCELLED,
      );
    });
  });

  describe('updateStatus', () => {
    it('refuses to cancel through the status endpoint', async () => {
      const service = new OrderLifecycleService(buildEm({ order: {} }));

      await expect(
        service.updateStatus('B1', 1, OrderStatus.CANCELLED, user),
      ).rejects.toThrow('Use the cancel endpoint');
    });

    it('rejects an illegal jump', async () => {
      const order = { id: 1, status: OrderStatus.DELIVERED, orderNumber: 'O1' };
      const service = new OrderLifecycleService(buildEm({ order }));

      await expect(
        service.updateStatus('B1', 1, OrderStatus.PROCESSING, user),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('moves a confirmed order to processing and appends notes', async () => {
      const order: any = {
        id: 1,
        status: OrderStatus.CONFIRMED,
        orderNumber: 'O1',
        notes: 'first',
      };
      const service = new OrderLifecycleService(buildEm({ order }));

      await service.updateStatus(
        'B1',
        1,
        OrderStatus.PROCESSING,
        user,
        'packed',
      );

      expect(order.status).toBe(OrderStatus.PROCESSING);
      expect(order.notes).toBe('first\npacked');
      expect(order.updatedBy).toBe(user);
    });
  });

  describe('cancel', () => {
    it('blocks cancelling while money is still held', async () => {
      const order = { id: 1, status: OrderStatus.CONFIRMED, orderNumber: 'O1' };
      const service = new OrderLifecycleService(
        buildEm({ order, invoices: [{ paidAmount: 5000 }] }),
      );

      await expect(
        service.cancel('B1', 1, 'changed mind', user),
      ).rejects.toThrow('Record the refund first');
    });

    it('rejects cancelling a delivered order', async () => {
      const order = { id: 1, status: OrderStatus.DELIVERED, orderNumber: 'O1' };
      const service = new OrderLifecycleService(buildEm({ order }));

      await expect(
        service.cancel('B1', 1, 'too late', user),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });
});
