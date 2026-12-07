/* eslint-disable camelcase -- field names follow the provider API */
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { createHmac } from 'crypto';

import { CreateBankTransferRequest } from '../models/create-bank-transfer-request.interface';
import { PaystackProvider } from './paystack-provider';

jest.mock('axios');

describe('PaystackProvider', () => {
  const secret = 'sk_test_mock_secret_key';
  const http = { post: jest.fn(), get: jest.fn() };
  let config: Record<string, string | undefined>;
  let provider: PaystackProvider;

  const request: CreateBankTransferRequest = {
    amount: 12500.5,
    currency: 'NGN',
    customerName: 'John Doe',
    customerPhone: '+2348012345678',
    reference: 'TRF_123',
    description: 'Payment for Order ORD_123',
    expiryMinutes: 60,
    metadata: {
      invoiceId: 1,
      orderId: 2,
      paymentType: 'OneTime',
      expectedAmount: 12500.5,
      businessId: 'ABC123',
    },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    (axios.create as jest.Mock).mockReturnValue(http);
    config = {
      PAYSTACK_SECRET_KEY: secret,
      PAYSTACK_PUBLIC_KEY: 'pk_test',
    };
    provider = new PaystackProvider({
      get: jest.fn((key: string, def?: string) => config[key] ?? def),
    } as unknown as ConfigService);
  });

  it('is identified as paystack and supports NGN', () => {
    expect(provider.providerName).toBe('paystack');
    expect(provider.getSupportedCurrencies()).toEqual(['NGN']);
    expect(provider.getConfigRequirements()).toEqual([
      'PAYSTACK_SECRET_KEY',
      'PAYSTACK_PUBLIC_KEY',
    ]);
  });

  describe('isAvailable', () => {
    it('is true when both keys are set', () => {
      expect(provider.isAvailable()).toBe(true);
    });

    it('is false when a key is missing', () => {
      config.PAYSTACK_PUBLIC_KEY = undefined;
      expect(provider.isAvailable()).toBe(false);
    });
  });

  describe('generateBankDetails', () => {
    it('creates a transfer charge in kobo and maps the account', async () => {
      http.post.mockResolvedValue({
        data: {
          status: true,
          data: {
            account_number: '9876543210',
            account_name: 'PAYSTACK/MOTO HUB',
            bank: { name: 'Wema Bank' },
            account_expires_at: '2030-01-01T00:00:00.000Z',
            display_text: 'Transfer exactly',
          },
        },
      });

      const result = await provider.generateBankDetails(request);

      expect(axios.create).toHaveBeenCalledWith(
        expect.objectContaining({
          baseURL: 'https://api.paystack.co',
          headers: expect.objectContaining({
            Authorization: `Bearer ${secret}`,
          }),
        }),
      );
      const [path, body] = http.post.mock.calls[0];

      expect(path).toBe('/charge');
      expect(body.amount).toBe(1250050);
      expect(body.reference).toBe('TRF_123');
      expect(body.email).toBe('2348012345678@customers.example.com');
      expect(body.bank_transfer.account_expires_at).toBeDefined();
      expect(body.metadata.business_id).toBe('ABC123');

      expect(result).toEqual(
        expect.objectContaining({
          bankName: 'Wema Bank',
          accountNumber: '9876543210',
          accountName: 'PAYSTACK/MOTO HUB',
          reference: 'TRF_123',
          amount: 12500.5,
          instructions: 'Transfer exactly',
        }),
      );
      expect(result.expiryDate.toISOString()).toBe('2030-01-01T00:00:00.000Z');
    });

    it('uses the customer email when provided', async () => {
      http.post.mockResolvedValue({
        data: { status: true, data: { account_number: '1', bank: {} } },
      });
      await provider.generateBankDetails({
        ...request,
        customerEmail: 'jd@example.org',
      });
      expect(http.post.mock.calls[0][1].email).toBe('jd@example.org');
    });

    it('throws when Paystack returns no account', async () => {
      http.post.mockResolvedValue({
        data: { status: false, message: 'Invalid key' },
      });
      await expect(provider.generateBankDetails(request)).rejects.toThrow(
        /Invalid key/,
      );
    });
  });

  describe('verifyPayment', () => {
    it('reports a successful transaction in naira', async () => {
      http.get.mockResolvedValue({
        data: {
          status: true,
          data: {
            status: 'success',
            id: 555,
            amount: 1250050,
            currency: 'NGN',
            paid_at: '2026-01-01T10:00:00.000Z',
          },
        },
      });

      const result = await provider.verifyPayment('TRF_123');

      expect(http.get.mock.calls[0][0]).toBe('/transaction/verify/TRF_123');
      expect(result).toEqual(
        expect.objectContaining({
          isSuccessful: true,
          transactionId: '555',
          amount: 12500.5,
          reference: 'TRF_123',
        }),
      );
    });

    it('reports a pending transaction as not successful', async () => {
      http.get.mockResolvedValue({
        data: {
          status: true,
          data: { status: 'pending', amount: 0, gateway_response: 'Pending' },
        },
      });

      const result = await provider.verifyPayment('TRF_123');

      expect(result.isSuccessful).toBe(false);
      expect(result.failureReason).toBe('Pending');
    });
  });

  describe('webhooks', () => {
    const body = JSON.stringify({ event: 'charge.success', data: {} });
    const sign = (payload: string, key = secret) =>
      createHmac('sha512', key).update(payload).digest('hex');

    it('accepts a correctly signed body', () => {
      expect(
        provider.verifyWebhookSignature(Buffer.from(body), {
          'x-paystack-signature': sign(body),
        }),
      ).toBe(true);
    });

    it('rejects a wrong or missing signature', () => {
      expect(
        provider.verifyWebhookSignature(Buffer.from(body), {
          'x-paystack-signature': sign(body, 'other'),
        }),
      ).toBe(false);
      expect(provider.verifyWebhookSignature(Buffer.from(body), {})).toBe(
        false,
      );
    });

    it('parses charge.success into naira', () => {
      const event = provider.parseWebhookEvent({
        event: 'charge.success',
        data: {
          id: 9,
          reference: 'TRF_123',
          status: 'success',
          amount: 500000,
          currency: 'NGN',
          paid_at: '2026-01-01T00:00:00Z',
        },
      });

      expect(event).toEqual(
        expect.objectContaining({
          eventId: 'charge.success:9',
          reference: 'TRF_123',
          isSuccessful: true,
          amount: 5000,
          transactionId: '9',
        }),
      );
    });

    it('ignores events it does not handle', () => {
      expect(
        provider.parseWebhookEvent({
          event: 'transfer.success',
          data: { reference: 'x' },
        }),
      ).toBeNull();
    });
  });
});
