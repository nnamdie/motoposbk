import { CreateRequestContext, EntityManager, LockMode } from '@mikro-orm/core';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';

import { User } from '../../auth/entities/user.entity';
import { Invoice } from '../entities/invoice.entity';
import { Order } from '../entities/order.entity';
import { Payment } from '../entities/payment.entity';
import { InvoiceStatus } from '../enums/invoice-status.enum';
import { OrderStatus } from '../enums/order-status.enum';
import { PaymentMethod } from '../enums/payment-method.enum';
import { PaymentStatus } from '../enums/payment-status.enum';
import { PaymentType } from '../enums/payment-type.enum';
import { PaymentDistributionResult } from '../models/payment-distribution-result.interface';
import { PaymentVerificationResult } from '../models/payment-verification-result.interface';
import { PaymentProviderService } from './payment-provider.service';
import { PaymentScheduleService } from './payment-schedule.service';

export interface ProviderSettlement {
  amount: number;
  transactionId?: string;
  paidAt?: Date;
  raw?: unknown;
}

/**
 * The single place where money becomes "received": applying a completed
 * payment to its invoice, installment schedule and order.
 */
@Injectable()
export class PaymentConfirmationService {
  private readonly logger = new Logger(PaymentConfirmationService.name);

  /** Grace period after bank details expire before giving up on a transfer */
  private readonly expiryGraceMs = 60 * 60 * 1000;

  constructor(
    private readonly em: EntityManager,
    private readonly paymentScheduleService: PaymentScheduleService,
    private readonly paymentProviderService: PaymentProviderService,
  ) {}

  /**
   * Apply a payment that is already COMPLETED to its invoice.
   * Installment payments (other than the down payment) are spread across
   * the schedule oldest-first.
   */
  async applyCompletedPayment(
    payment: Payment,
    em: EntityManager = this.em,
  ): Promise<PaymentDistributionResult | undefined> {
    const invoice = await em.findOneOrFail(
      Invoice,
      { id: payment.invoice.id },
      { populate: ['business', 'order'] },
    );
    let distribution: PaymentDistributionResult | undefined;

    if (payment.type === PaymentType.INSTALLMENT && !payment.isDownPayment) {
      distribution = await this.paymentScheduleService.distributePayment(
        invoice.business.ggId,
        invoice.id,
        Number(payment.amount),
      );

      if (distribution.excessAmount > 0) {
        payment.notes = [
          payment.notes,
          `Overpayment of ₦${distribution.excessAmount.toLocaleString()} recorded`,
        ]
          .filter(Boolean)
          .join('\n');
      }
    }

    await this.recalculateInvoice(invoice, em);
    return distribution;
  }

  /**
   * Re-derive an invoice's paid/balance/status from its completed payments,
   * then move the order forward if it is now funded.
   */
  async recalculateInvoice(
    invoice: Invoice,
    em: EntityManager = this.em,
  ): Promise<Invoice> {
    await em.flush();
    const payments = await em.find(Payment, {
      invoice,
      status: PaymentStatus.COMPLETED,
    });
    const paid = payments.reduce(
      (sum, p) => sum + Number(p.amount) - Number(p.refundedAmount || 0),
      0,
    );
    const total = Number(invoice.total);

    invoice.paidAmount = round2(paid);
    invoice.balanceAmount = round2(Math.max(0, total - paid));

    if (invoice.status !== InvoiceStatus.VOIDED) {
      if (paid >= total) {
        invoice.status = InvoiceStatus.PAID;
        invoice.paidAt = invoice.paidAt || new Date();
      } else if (paid > 0) {
        invoice.status = InvoiceStatus.PARTIAL_PAID;
        invoice.paidAt = undefined;
      } else if (
        [InvoiceStatus.PAID, InvoiceStatus.PARTIAL_PAID].includes(
          invoice.status,
        )
      ) {
        // Everything was refunded
        invoice.status = invoice.sentAt
          ? InvoiceStatus.SENT
          : InvoiceStatus.DRAFT;
        invoice.paidAt = undefined;
      }
    }

    const order = await em.findOne(Order, { id: invoice.order.id });
    const downPaymentReceived = payments.some((p) => p.isDownPayment);

    if (
      order &&
      order.status === OrderStatus.PENDING &&
      (invoice.status === InvoiceStatus.PAID || downPaymentReceived)
    ) {
      order.status = OrderStatus.CONFIRMED;
      this.logger.log(
        `Order ${order.orderNumber} confirmed (payment received)`,
      );
    }

    await em.flush();
    return invoice;
  }

  /**
   * Mark a pending transfer as paid based on what the provider settled.
   * Idempotent: an already-completed payment is left untouched.
   */
  async confirmFromProvider(
    payment: Payment,
    settlement: ProviderSettlement,
    em: EntityManager = this.em,
  ): Promise<{ applied: boolean; payment: Payment }> {
    if (payment.status === PaymentStatus.COMPLETED) {
      return { applied: false, payment };
    }
    if (
      [PaymentStatus.REFUNDED].includes(payment.status) ||
      settlement.amount <= 0
    ) {
      return { applied: false, payment };
    }

    const expected = Number(payment.amount);
    const received = round2(settlement.amount);

    if (received !== expected) {
      payment.notes = [
        payment.notes,
        `Expected ₦${expected.toLocaleString()}, received ₦${received.toLocaleString()}`,
      ]
        .filter(Boolean)
        .join('\n');
      this.logger.warn(
        `Payment ${payment.paymentNumber}: expected ${expected}, received ${received}`,
      );
    }

    // Record what actually arrived; the invoice balance follows from it
    payment.amount = received;
    payment.status = PaymentStatus.COMPLETED;
    payment.paidAt = settlement.paidAt || new Date();
    payment.providerTransactionId =
      settlement.transactionId || payment.providerTransactionId;
    payment.failedAt = undefined;
    payment.failureReason = undefined;
    if (settlement.raw) {
      payment.providerResponse = JSON.stringify(settlement.raw).slice(0, 20000);
    }

    await em.flush();
    await this.applyCompletedPayment(payment, em);
    this.logger.log(
      `Payment ${payment.paymentNumber} confirmed (₦${received.toLocaleString()})`,
    );

    return { applied: true, payment };
  }

  async markFailed(
    payment: Payment,
    status: PaymentStatus.FAILED | PaymentStatus.CANCELLED,
    reason: string,
    em: EntityManager = this.em,
  ): Promise<void> {
    if (payment.status !== PaymentStatus.PENDING) return;
    payment.status = status;
    payment.failedAt = new Date();
    payment.failureReason = reason;
    await em.flush();
  }

  /**
   * Record money handed back to the customer (cash or transfer made
   * outside the system) and re-balance the invoice.
   */
  async refund(
    businessId: string,
    paymentId: number,
    amount: number,
    reason: string,
    user: User,
  ): Promise<Payment> {
    return this.em.transactional(async (em) => {
      const payment = await em.findOne(
        Payment,
        { id: paymentId, business: { ggId: businessId } },
        { lockMode: LockMode.PESSIMISTIC_WRITE },
      );

      if (!payment) throw new NotFoundException('Payment not found');
      if (
        ![PaymentStatus.COMPLETED, PaymentStatus.REFUNDED].includes(
          payment.status,
        )
      ) {
        throw new BadRequestException(
          'Only completed payments can be refunded',
        );
      }
      if (amount > payment.refundableAmount + 0.001) {
        throw new BadRequestException(
          `At most ₦${payment.refundableAmount.toLocaleString()} can be refunded`,
        );
      }

      payment.refundedAmount = round2(Number(payment.refundedAmount) + amount);
      payment.refundedAt = new Date();
      payment.refundedBy = user;
      payment.refundReason = [payment.refundReason, reason]
        .filter(Boolean)
        .join('\n');
      // Keep counting it as completed until nothing is left
      if (payment.refundedAmount >= Number(payment.amount)) {
        payment.status = PaymentStatus.REFUNDED;
      }

      await em.flush();
      await em.populate(payment, ['invoice', 'customer']);
      await this.recalculateInvoice(payment.invoice, em);
      return payment;
    });
  }

  /**
   * Ask the provider about one pending transfer right now.
   */
  async verifyNow(
    businessId: string,
    paymentId: number,
  ): Promise<{ payment: Payment; verification?: PaymentVerificationResult }> {
    const payment = await this.em.findOne(
      Payment,
      { id: paymentId, business: { ggId: businessId } },
      { populate: ['invoice', 'customer'] },
    );

    if (!payment) throw new NotFoundException('Payment not found');
    if (
      payment.status !== PaymentStatus.PENDING ||
      !payment.provider ||
      !payment.externalReference
    ) {
      return { payment };
    }

    const verification = await this.em.transactional(async (em) => {
      const locked = await em.findOneOrFail(Payment, { id: payment.id });

      return this.checkWithProvider(locked, em);
    });

    await this.em.refresh(payment);
    return { payment, verification };
  }

  /**
   * Safety net for missed webhooks: poll pending transfers and expire
   * the ones whose account window has closed.
   */
  @Cron(CronExpression.EVERY_10_MINUTES)
  @CreateRequestContext()
  async reconcilePendingTransfers(): Promise<{
    checked: number;
    confirmed: number;
    expired: number;
  }> {
    const stats = { checked: 0, confirmed: 0, expired: 0 };
    const pending = await this.em.find(
      Payment,
      {
        status: PaymentStatus.PENDING,
        method: PaymentMethod.BANK_TRANSFER,
        externalReference: { $ne: null },
        provider: { $ne: null },
        createdAt: { $lt: new Date(Date.now() - 2 * 60 * 1000) },
      },
      { limit: 100, orderBy: { createdAt: 'ASC' } },
    );

    for (const candidate of pending) {
      stats.checked++;
      try {
        await this.em.transactional(async (em) => {
          const payment = await em.findOneOrFail(Payment, { id: candidate.id });
          const result = await this.checkWithProvider(payment, em);

          if (payment.status === PaymentStatus.COMPLETED) stats.confirmed++;
          else if (
            !result?.isSuccessful &&
            payment.bankDetailsExpiryDate &&
            payment.bankDetailsExpiryDate.getTime() + this.expiryGraceMs <
              Date.now()
          ) {
            await this.markFailed(
              payment,
              PaymentStatus.CANCELLED,
              'Bank transfer window expired without payment',
              em,
            );
            stats.expired++;
          }
        });
      } catch (error) {
        this.logger.error(
          `Reconciliation failed for payment ${candidate.id}: ${error.message}`,
        );
      }
    }

    if (stats.checked) {
      this.logger.log(
        `Reconciliation: checked ${stats.checked}, confirmed ${stats.confirmed}, expired ${stats.expired}`,
      );
    }
    return stats;
  }

  private async checkWithProvider(
    payment: Payment,
    em: EntityManager,
  ): Promise<PaymentVerificationResult | undefined> {
    if (payment.status !== PaymentStatus.PENDING) return undefined;

    const result = await this.paymentProviderService.verifyPaymentWith(
      payment.provider,
      payment.externalReference,
    );

    if (result.isSuccessful) {
      await this.confirmFromProvider(
        payment,
        {
          amount: result.amount,
          transactionId: result.transactionId,
          paidAt: result.paidAt,
          raw: result.providerResponse,
        },
        em,
      );
    }
    return result;
  }
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
