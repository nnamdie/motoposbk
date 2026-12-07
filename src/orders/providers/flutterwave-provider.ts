/* eslint-disable camelcase -- field names follow the provider API */
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios, { AxiosInstance } from 'axios';
import { timingSafeEqual } from 'crypto';

import { BankDetails } from '../models/bank-details.interface';
import { CreateBankTransferRequest } from '../models/create-bank-transfer-request.interface';
import { PaymentVerificationResult } from '../models/payment-verification-result.interface';
import { PaymentWebhookEvent } from '../models/payment-webhook-event.interface';
import { AbstractPaymentProvider } from './abstract-payment-provider';

/**
 * Flutterwave bank-transfer charges (temporary virtual accounts).
 * Amounts are in major units (naira) on both sides.
 *
 * Docs: https://developer.flutterwave.com/docs/collecting-payments/bank-transfer
 */
@Injectable()
export class FlutterwaveProvider extends AbstractPaymentProvider {
  private readonly logger = new Logger(FlutterwaveProvider.name);
  readonly providerName = 'flutterwave';
  private client?: AxiosInstance;

  constructor(private readonly configService: ConfigService) {
    super();
  }

  async generateBankDetails(
    request: CreateBankTransferRequest,
  ): Promise<BankDetails> {
    this.logger.log(
      `Creating Flutterwave transfer charge ${request.reference}`,
    );

    const { data } = await this.http().post('/charges?type=bank_transfer', {
      tx_ref: request.reference,
      amount: request.amount,
      currency: request.currency,
      email: this.customerEmail(request, this.emailDomain()),
      phone_number: request.customerPhone,
      fullname: request.customerName,
      narration: request.description,
      is_permanent: false,
      meta: {
        invoice_id: request.metadata.invoiceId,
        order_id: request.metadata.orderId,
        payment_type: request.metadata.paymentType,
        installment_number: request.metadata.installmentNumber,
        business_id: request.metadata.businessId,
      },
    });

    const auth = data?.meta?.authorization;

    if (data?.status !== 'success' || !auth?.transfer_account) {
      throw new Error(
        `Flutterwave did not return transfer details: ${data?.message || 'unknown error'}`,
      );
    }

    return {
      bankName: auth.transfer_bank,
      accountNumber: String(auth.transfer_account),
      accountName: auth.account_name || auth.transfer_note || 'Flutterwave',
      reference: request.reference,
      amount: Number(auth.transfer_amount ?? request.amount),
      currency: request.currency,
      expiryDate: auth.account_expiration
        ? new Date(auth.account_expiration)
        : request.expiryMinutes
          ? new Date(Date.now() + request.expiryMinutes * 60 * 1000)
          : undefined,
      instructions:
        auth.transfer_note ||
        'Transfer the exact amount to the account above. Payment is confirmed automatically.',
    };
  }

  async verifyPayment(reference: string): Promise<PaymentVerificationResult> {
    const { data } = await this.http().get(
      '/transactions/verify_by_reference',
      {
        params: { tx_ref: reference },
        validateStatus: (s) => s < 500,
      },
    );
    const tx = data?.data;
    const isSuccessful = tx?.status === 'successful';

    return {
      isSuccessful,
      reference,
      transactionId: tx?.id ? String(tx.id) : undefined,
      amount: Number(tx?.charged_amount ?? tx?.amount ?? 0),
      currency: tx?.currency || 'NGN',
      paidAt: tx?.created_at ? new Date(tx.created_at) : undefined,
      failureReason: isSuccessful
        ? undefined
        : tx?.processor_response || data?.message || 'Payment not yet received',
      providerResponse: data,
    };
  }

  verifyWebhookSignature(
    _rawBody: Buffer | string,
    headers: Record<string, string | string[] | undefined>,
  ): boolean {
    // Flutterwave sends the "secret hash" configured on the dashboard verbatim
    const provided = this.header(headers, 'verif-hash');
    const expected = this.configService.get<string>('FLUTTERWAVE_WEBHOOK_HASH');

    if (!provided || !expected) return false;
    const a = Buffer.from(provided);
    const b = Buffer.from(expected);

    return a.length === b.length && timingSafeEqual(a, b);
  }

  parseWebhookEvent(payload: any): PaymentWebhookEvent | null {
    const event = payload?.event || payload?.['event.type'];
    const tx = payload?.data;

    if (!tx?.tx_ref || event !== 'charge.completed') return null;

    return {
      eventId: `${event}:${tx.id ?? tx.tx_ref}:${tx.status}`,
      eventType: event,
      reference: tx.tx_ref,
      isSuccessful: tx.status === 'successful',
      amount: Number(tx.charged_amount ?? tx.amount ?? 0),
      currency: tx.currency || 'NGN',
      transactionId: tx.id ? String(tx.id) : undefined,
      paidAt: tx.created_at ? new Date(tx.created_at) : undefined,
    };
  }

  getSupportedCurrencies(): string[] {
    return ['NGN'];
  }

  isAvailable(): boolean {
    const secretKey = this.configService.get<string>('FLUTTERWAVE_SECRET_KEY');
    const publicKey = this.configService.get<string>('FLUTTERWAVE_PUBLIC_KEY');

    return !!(secretKey && publicKey);
  }

  getConfigRequirements(): string[] {
    return ['FLUTTERWAVE_SECRET_KEY', 'FLUTTERWAVE_PUBLIC_KEY'];
  }

  private http(): AxiosInstance {
    if (!this.client) {
      this.client = axios.create({
        baseURL: this.configService.get(
          'FLUTTERWAVE_BASE_URL',
          'https://api.flutterwave.com/v3',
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
    const key = this.configService.get<string>('FLUTTERWAVE_SECRET_KEY');

    if (!key) {
      throw new Error('Flutterwave secret key not configured');
    }
    return key;
  }
}
