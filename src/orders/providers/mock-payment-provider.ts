import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'crypto';

import { BankDetails } from '../models/bank-details.interface';
import { CreateBankTransferRequest } from '../models/create-bank-transfer-request.interface';
import { PaymentVerificationResult } from '../models/payment-verification-result.interface';
import { PaymentWebhookEvent } from '../models/payment-webhook-event.interface';
import { AbstractPaymentProvider } from './abstract-payment-provider';

/**
 * Offline provider for local development and automated tests.
 * Issues fake account numbers and accepts webhooks signed with
 * HMAC-SHA256(MOCK_PAYMENT_WEBHOOK_SECRET). Disabled in production.
 *
 * Webhook body: { "event": "charge.success", "reference": "...", "amount": 1000 }
 */
@Injectable()
export class MockPaymentProvider extends AbstractPaymentProvider {
  private readonly logger = new Logger(MockPaymentProvider.name);
  readonly providerName = 'mock';
  private readonly settled = new Map<string, PaymentWebhookEvent>();

  constructor(private readonly configService: ConfigService) {
    super();
  }

  async generateBankDetails(
    request: CreateBankTransferRequest,
  ): Promise<BankDetails> {
    this.logger.warn(`MOCK bank details issued for ${request.reference}`);
    const digits = request.reference.replace(/\D/g, '').slice(-10);

    return {
      bankName: 'Mock Bank',
      accountNumber: digits.padStart(10, '0'),
      accountName: 'MOCK PAYMENTS',
      reference: request.reference,
      amount: request.amount,
      currency: request.currency,
      expiryDate: new Date(
        Date.now() + (request.expiryMinutes || 60 * 24) * 60 * 1000,
      ),
      instructions: 'Development only. No real money moves.',
    };
  }

  async verifyPayment(reference: string): Promise<PaymentVerificationResult> {
    const settled = this.settled.get(reference);

    return {
      isSuccessful: !!settled?.isSuccessful,
      reference,
      transactionId: settled?.transactionId,
      amount: settled?.amount || 0,
      currency: 'NGN',
      paidAt: settled?.paidAt,
      failureReason: settled ? undefined : 'Payment not yet received',
    };
  }

  verifyWebhookSignature(
    rawBody: Buffer | string,
    headers: Record<string, string | string[] | undefined>,
  ): boolean {
    const signature = this.header(headers, 'x-mock-signature');

    if (!signature || !rawBody || !this.isAvailable()) return false;

    const expected = createHmac('sha256', this.secret())
      .update(rawBody)
      .digest('hex');
    const a = Buffer.from(expected);
    const b = Buffer.from(signature);

    return a.length === b.length && timingSafeEqual(a, b);
  }

  parseWebhookEvent(payload: any): PaymentWebhookEvent | null {
    if (!payload?.reference || !payload?.event) return null;

    const event: PaymentWebhookEvent = {
      eventId: payload.id || `${payload.event}:${payload.reference}`,
      eventType: payload.event,
      reference: payload.reference,
      isSuccessful: payload.event === 'charge.success',
      amount: Number(payload.amount || 0),
      currency: payload.currency || 'NGN',
      transactionId: payload.transactionId || `MOCK-${payload.reference}`,
      paidAt: new Date(),
    };

    this.settled.set(event.reference, event);
    return event;
  }

  getSupportedCurrencies(): string[] {
    return ['NGN'];
  }

  isAvailable(): boolean {
    return this.configService.get('NODE_ENV') !== 'production';
  }

  getConfigRequirements(): string[] {
    return ['MOCK_PAYMENT_WEBHOOK_SECRET'];
  }

  private secret(): string {
    return this.configService.get(
      'MOCK_PAYMENT_WEBHOOK_SECRET',
      'mock-webhook-secret',
    );
  }
}
