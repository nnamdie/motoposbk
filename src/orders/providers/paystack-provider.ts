/* eslint-disable camelcase -- field names follow the provider API */
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios, { AxiosInstance } from 'axios';
import { createHmac, timingSafeEqual } from 'crypto';

import { BankDetails } from '../models/bank-details.interface';
import { CreateBankTransferRequest } from '../models/create-bank-transfer-request.interface';
import { PaymentVerificationResult } from '../models/payment-verification-result.interface';
import { PaymentWebhookEvent } from '../models/payment-webhook-event.interface';
import { AbstractPaymentProvider } from './abstract-payment-provider';

/**
 * Paystack "Pay with Transfer": every charge gets a temporary account
 * number. Paystack amounts are in kobo; the app works in naira.
 *
 * Docs: https://paystack.com/docs/payments/payment-channels/#bank-transfer
 */
@Injectable()
export class PaystackProvider extends AbstractPaymentProvider {
  private readonly logger = new Logger(PaystackProvider.name);
  readonly providerName = 'paystack';
  private client?: AxiosInstance;

  constructor(private readonly configService: ConfigService) {
    super();
  }

  async generateBankDetails(
    request: CreateBankTransferRequest,
  ): Promise<BankDetails> {
    const expiresAt = new Date(
      Date.now() + (request.expiryMinutes || 60 * 24) * 60 * 1000,
    );

    this.logger.log(`Creating Paystack transfer charge ${request.reference}`);

    const { data } = await this.http().post('/charge', {
      email: this.customerEmail(request, this.emailDomain()),
      amount: Math.round(request.amount * 100),
      currency: request.currency,
      reference: request.reference,
      bank_transfer: { account_expires_at: expiresAt.toISOString() },
      metadata: {
        invoice_id: request.metadata.invoiceId,
        order_id: request.metadata.orderId,
        payment_type: request.metadata.paymentType,
        installment_number: request.metadata.installmentNumber,
        expected_amount: request.metadata.expectedAmount,
        business_id: request.metadata.businessId,
        customer_name: request.customerName,
        customer_phone: request.customerPhone,
      },
    });

    const charge = data?.data;

    if (!data?.status || !charge?.account_number) {
      throw new Error(
        `Paystack did not return transfer details: ${data?.message || 'unknown error'}`,
      );
    }

    return {
      bankName: charge.bank?.name,
      accountNumber: charge.account_number,
      accountName: charge.account_name,
      reference: request.reference,
      amount: request.amount,
      currency: request.currency,
      expiryDate: charge.account_expires_at
        ? new Date(charge.account_expires_at)
        : expiresAt,
      instructions:
        charge.display_text ||
        'Transfer the exact amount to the account above. Payment is confirmed automatically.',
    };
  }

  async verifyPayment(reference: string): Promise<PaymentVerificationResult> {
    const { data } = await this.http().get(
      `/transaction/verify/${encodeURIComponent(reference)}`,
      { validateStatus: (s) => s < 500 },
    );
    const tx = data?.data;
    const isSuccessful = tx?.status === 'success';

    return {
      isSuccessful,
      reference,
      transactionId: tx?.id ? String(tx.id) : undefined,
      amount: tx?.amount ? tx.amount / 100 : 0,
      currency: tx?.currency || 'NGN',
      paidAt: tx?.paid_at ? new Date(tx.paid_at) : undefined,
      failureReason: isSuccessful
        ? undefined
        : tx?.gateway_response || data?.message || 'Payment not yet received',
      providerResponse: data,
    };
  }

  verifyWebhookSignature(
    rawBody: Buffer | string,
    headers: Record<string, string | string[] | undefined>,
  ): boolean {
    const signature = this.header(headers, 'x-paystack-signature');
    const secret = this.configService.get<string>('PAYSTACK_SECRET_KEY');

    if (!signature || !secret || !rawBody) return false;

    const expected = createHmac('sha512', secret).update(rawBody).digest('hex');
    const a = Buffer.from(expected);
    const b = Buffer.from(signature);

    return a.length === b.length && timingSafeEqual(a, b);
  }

  parseWebhookEvent(payload: any): PaymentWebhookEvent | null {
    const event = payload?.event;
    const tx = payload?.data;

    if (
      !tx?.reference ||
      !['charge.success', 'charge.failed'].includes(event)
    ) {
      return null;
    }

    return {
      eventId: `${event}:${tx.id ?? tx.reference}`,
      eventType: event,
      reference: tx.reference,
      isSuccessful: event === 'charge.success' && tx.status === 'success',
      amount: (tx.amount || 0) / 100,
      currency: tx.currency || 'NGN',
      transactionId: tx.id ? String(tx.id) : undefined,
      paidAt: tx.paid_at ? new Date(tx.paid_at) : undefined,
    };
  }

  getSupportedCurrencies(): string[] {
    return ['NGN'];
  }

  isAvailable(): boolean {
    const secretKey = this.configService.get<string>('PAYSTACK_SECRET_KEY');
    const publicKey = this.configService.get<string>('PAYSTACK_PUBLIC_KEY');

    return !!(secretKey && publicKey);
  }

  getConfigRequirements(): string[] {
    return ['PAYSTACK_SECRET_KEY', 'PAYSTACK_PUBLIC_KEY'];
  }

  private http(): AxiosInstance {
    if (!this.client) {
      this.client = axios.create({
        baseURL: this.configService.get(
          'PAYSTACK_BASE_URL',
          'https://api.paystack.co',
        ),
        timeout: 20000,
        headers: {
          Authorization: `Bearer ${this.getSecretKey()}`,
          'Content-Type': 'application/json',
        },
      });
    }
    return this.client;
  }

  private emailDomain(): string {
    return this.configService.get(
      'PAYMENT_CUSTOMER_EMAIL_DOMAIN',
      'customers.example.com',
    );
  }

  private getSecretKey(): string {
    const key = this.configService.get<string>('PAYSTACK_SECRET_KEY');

    if (!key) {
      throw new Error('Paystack secret key not configured');
    }
    return key;
  }
}
