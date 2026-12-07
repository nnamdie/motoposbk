import { CreateRequestContext, EntityManager } from '@mikro-orm/core';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';

import { User } from '../../auth/entities/user.entity';
import { Invoice } from '../entities/invoice.entity';
import { Payment } from '../entities/payment.entity';
import { PaymentSchedule } from '../entities/payment-schedule.entity';
import { InvoiceStatus } from '../enums/invoice-status.enum';
import { PaymentStatus } from '../enums/payment-status.enum';
import { ScheduleStatus } from '../enums/schedule-status.enum';
import { InvoiceResponseDto } from '../models/invoice.response.dto';
import { InvoiceDetailResponseDto } from '../models/invoice-detail.response.dto';
import { ListInvoicesRequestDto } from '../models/list-invoices.request.dto';
import { ListPaymentsRequestDto } from '../models/list-payments.request.dto';
import { PaymentResponseDto } from '../models/payment.response.dto';
import { OrdersService } from './orders.service';
import { PaymentScheduleService } from './payment-schedule.service';

@Injectable()
export class InvoiceService {
  private readonly logger = new Logger(InvoiceService.name);

  constructor(
    private readonly em: EntityManager,
    private readonly ordersService: OrdersService,
    private readonly paymentScheduleService: PaymentScheduleService,
  ) {}

  async listInvoices(
    businessId: string,
    query: ListInvoicesRequestDto,
  ): Promise<{ invoices: InvoiceResponseDto[]; total: number }> {
    const [invoices, total] = await this.em.findAndCount(
      Invoice,
      {
        business: { ggId: businessId },
        ...(query.status && { status: query.status }),
        ...(query.customerId && { customer: { id: query.customerId } }),
        ...(query.search && {
          $or: [
            { invoiceNumber: { $ilike: `%${query.search}%` } },
            { customer: { firstName: { $ilike: `%${query.search}%` } } },
            { customer: { lastName: { $ilike: `%${query.search}%` } } },
            { customer: { phone: { $ilike: `%${query.search}%` } } },
          ],
        }),
      },
      {
        populate: ['customer', 'order'],
        limit: query.limit,
        offset: query.offset,
        orderBy: { createdAt: 'DESC' },
      },
    );

    return {
      invoices: invoices.map((i) => this.ordersService.mapToInvoiceResponse(i)),
      total,
    };
  }

  async getInvoice(
    businessId: string,
    invoiceId: number,
  ): Promise<InvoiceDetailResponseDto> {
    const invoice = await this.findInvoice(businessId, invoiceId);
    const payments = await this.em.find(
      Payment,
      { invoice },
      { populate: ['customer'], orderBy: { createdAt: 'ASC' } },
    );
    const schedule = await this.paymentScheduleService.getPaymentSchedule(
      businessId,
      invoice.id,
    );

    return {
      ...this.ordersService.mapToInvoiceResponse(invoice),
      payments: payments.map((p) => this.ordersService.mapToPaymentResponse(p)),
      paymentSchedule: schedule.map((s) =>
        this.paymentScheduleService.mapToPaymentScheduleResponse(s),
      ),
      shareText: this.buildShareText(invoice, payments, schedule),
    };
  }

  /**
   * Mark the invoice as issued to the customer. The response carries a
   * ready-made message the cashier can forward on WhatsApp/SMS.
   */
  async sendInvoice(
    businessId: string,
    invoiceId: number,
  ): Promise<InvoiceDetailResponseDto> {
    const invoice = await this.findInvoice(businessId, invoiceId);

    if (invoice.status === InvoiceStatus.VOIDED) {
      throw new BadRequestException('A voided invoice cannot be sent');
    }
    if (invoice.status === InvoiceStatus.DRAFT) {
      invoice.status = InvoiceStatus.SENT;
    }
    invoice.sentAt = new Date();
    await this.em.flush();

    return this.getInvoice(businessId, invoiceId);
  }

  async voidInvoice(
    businessId: string,
    invoiceId: number,
    reason: string,
    user: User,
  ): Promise<InvoiceDetailResponseDto> {
    await this.em.transactional(async (em) => {
      const invoice = await em.findOne(Invoice, {
        id: invoiceId,
        business: { ggId: businessId },
      });

      if (!invoice) throw new NotFoundException('Invoice not found');
      if (Number(invoice.paidAmount) > 0) {
        throw new BadRequestException(
          'Invoice has payments recorded. Refund them before voiding.',
        );
      }
      if (invoice.status === InvoiceStatus.VOIDED) {
        throw new BadRequestException('Invoice is already voided');
      }

      invoice.status = InvoiceStatus.VOIDED;
      invoice.voidedAt = new Date();
      invoice.voidedBy = user;
      invoice.voidReason = reason;

      await em.nativeUpdate(
        Payment,
        { invoice, status: PaymentStatus.PENDING },
        {
          status: PaymentStatus.CANCELLED,
          failedAt: new Date(),
          failureReason: 'Invoice voided',
        },
      );
      await em.nativeUpdate(
        PaymentSchedule,
        { invoice, status: { $ne: ScheduleStatus.PAID } },
        { status: ScheduleStatus.CANCELLED },
      );
    });

    return this.getInvoice(businessId, invoiceId);
  }

  async listPayments(
    businessId: string,
    query: ListPaymentsRequestDto,
  ): Promise<{ payments: PaymentResponseDto[]; total: number }> {
    const [payments, total] = await this.em.findAndCount(
      Payment,
      {
        business: { ggId: businessId },
        ...(query.status && { status: query.status }),
        ...(query.method && { method: query.method }),
        ...(query.search && {
          $or: [
            { paymentNumber: { $ilike: `%${query.search}%` } },
            { externalReference: { $ilike: `%${query.search}%` } },
            { customer: { phone: { $ilike: `%${query.search}%` } } },
          ],
        }),
      },
      {
        populate: ['invoice', 'customer'],
        limit: query.limit,
        offset: query.offset,
        orderBy: { createdAt: 'DESC' },
      },
    );

    return {
      payments: payments.map((p) => this.ordersService.mapToPaymentResponse(p)),
      total,
    };
  }

  async getPayment(
    businessId: string,
    paymentId: number,
  ): Promise<PaymentResponseDto> {
    const payment = await this.em.findOne(
      Payment,
      { id: paymentId, business: { ggId: businessId } },
      { populate: ['invoice', 'customer'] },
    );

    if (!payment) throw new NotFoundException('Payment not found');
    return this.ordersService.mapToPaymentResponse(payment);
  }

  /**
   * Daily housekeeping: flag overdue installments and invoices.
   */
  @Cron(CronExpression.EVERY_DAY_AT_1AM)
  @CreateRequestContext()
  async markOverdue(): Promise<{ schedules: number; invoices: number }> {
    const today = new Date();

    today.setHours(0, 0, 0, 0);

    const schedules = await this.em.nativeUpdate(
      PaymentSchedule,
      {
        dueDate: { $lt: today },
        status: { $in: [ScheduleStatus.PENDING, ScheduleStatus.PARTIAL_PAID] },
      },
      { status: ScheduleStatus.OVERDUE },
    );
    const invoices = await this.em.nativeUpdate(
      Invoice,
      {
        dueDate: { $lt: today },
        balanceAmount: { $gt: 0 },
        status: { $in: [InvoiceStatus.SENT, InvoiceStatus.PARTIAL_PAID] },
      },
      { status: InvoiceStatus.OVERDUE },
    );

    if (schedules || invoices) {
      this.logger.log(
        `Marked ${schedules} installment(s) and ${invoices} invoice(s) overdue`,
      );
    }
    return { schedules, invoices };
  }

  private async findInvoice(
    businessId: string,
    invoiceId: number,
  ): Promise<Invoice> {
    const invoice = await this.em.findOne(
      Invoice,
      { id: invoiceId, business: { ggId: businessId } },
      { populate: ['customer', 'order', 'business'] },
    );

    if (!invoice) throw new NotFoundException('Invoice not found');
    return invoice;
  }

  private buildShareText(
    invoice: Invoice,
    payments: Payment[],
    schedule: PaymentSchedule[],
  ): string {
    const naira = (n: number) =>
      `₦${Number(n).toLocaleString('en-NG', { minimumFractionDigits: 2 })}`;
    const lines = [
      `Hello ${invoice.customer.firstName},`,
      '',
      `Invoice ${invoice.invoiceNumber} from ${invoice.business.name}`,
      `Total: ${naira(invoice.total)}`,
      `Paid: ${naira(invoice.paidAmount)}`,
      `Balance: ${naira(invoice.balanceAmount)}`,
    ];

    const nextDue = schedule.find((s) => s.status !== ScheduleStatus.PAID);

    if (nextDue) {
      lines.push(
        `Next installment: ${naira(nextDue.remainingBalance)} due ${new Date(nextDue.dueDate).toDateString()}`,
      );
    }

    const transfer = payments.find(
      (p) =>
        p.status === PaymentStatus.PENDING &&
        p.accountNumber &&
        (!p.bankDetailsExpiryDate || p.bankDetailsExpiryDate > new Date()),
    );

    if (transfer) {
      lines.push(
        '',
        `Pay ${naira(transfer.amount)} by transfer to:`,
        `${transfer.bankName} ${transfer.accountNumber} (${transfer.accountName})`,
      );
    }

    lines.push('', 'Thank you for your business.');
    return lines.join('\n');
  }
}
