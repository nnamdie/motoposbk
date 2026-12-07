/* eslint-disable camelcase -- field names follow the provider API */
import { ConfigService } from '@nestjs/config';
import axios from 'axios';

import { CreateBankTransferRequest } from '../models/create-bank-transfer-request.interface';
import { FlutterwaveProvider } from './flutterwave-provider';

jest.mock('axios');

describe('FlutterwaveProvider', () => {
  const http = { post: jest.fn(), get: jest.fn() };
  let config: Record<string, string | undefined>;
  let provider: FlutterwaveProvider;

  const request: CreateBankTransferRequest = {
    amount: 20000,
    currency: 'NGN',
    customerName: 'Jane Doe',
    customerPhone: '08012345678',
    reference: 'TRF_FLW_1',
    description: 'Installment',
    expiryMinutes: 60,
    metadata: {
      invoiceId: 3,
      orderId: 4,
      paymentType: 'Installment',
      expectedAmount: 20000,
      businessId: 'XYZ789',
    },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    (axios.create as jest.Mock).mockReturnValue(http);
    config = {
      FLUTTERWAVE_SECRET_KEY: 'FLWSECK_TEST',
      FLUTTERWAVE_PUBLIC_KEY: 'FLWPUBK_TEST',
      FLUTTERWAVE_WEBHOOK_HASH: 'my-secret-hash',
    };
    provider = new FlutterwaveProvider({
      get: jest.fn((key: string, def?: string) => config[key] ?? def),
    } as unknown as ConfigService);
  });

  it('is identified as flutterwave', () => {
    expect(provider.providerName).toBe('flutterwave');
    expect(provider.getSupportedCurrencies()).toEqual(['NGN']);
  });

  it('is available only with both keys', () => {
    expect(provider.isAvailable()).toBe(true);
    config.FLUTTERWAVE_SECRET_KEY = undefined;
    expect(provider.isAvailable()).toBe(false);
  });

  describe('generateBankDetails', () => {
    it('creates a bank_transfer charge and maps the authorization', async () => {
      http.post.mockResolvedValue({
        data: {
          status: 'success',
          meta: {
            authorization: {
              transfer_account: 7824822527,
              transfer_bank: 'WEMA BANK',
              account_expiration: '2030-01-01 10:00:00',
              transfer_note: 'Please make a bank transfer to Moto Hub',
              transfer_amount: 20000,
            },
          },
        },
      });

      const result = await provider.generateBankDetails(request);
      const [path, body] = http.post.mock.calls[0];

      expect(path).toBe('/charges?type=bank_transfer');
      expect(body).toEqual(
        expect.objectContaining({
          tx_ref: 'TRF_FLW_1',
          amount: 20000,
          currency: 'NGN',
          is_permanent: false,
          email: '08012345678@customers.example.com',
        }),
      );
      expect(result).toEqual(
        expect.objectContaining({
          bankName: 'WEMA BANK',
          accountNumber: '7824822527',
          amount: 20000,
          reference: 'TRF_FLW_1',
        }),
      );
    });

    it('throws when Flutterwave returns no account', async () => {
      http.post.mockResolvedValue({
        data: { status: 'error', message: 'Unauthorized' },
      });
      await expect(provider.generateBankDetails(request)).rejects.toThrow(
        /Unauthorized/,
      );
    });
  });

  describe('verifyPayment', () => {
    it('reports a successful transaction', async () => {
      http.get.mockResolvedValue({
        data: {
          status: 'success',
          data: {
            id: 288200108,
            status: 'successful',
            charged_amount: 20000,
            currency: 'NGN',
            created_at: '2026-01-01T10:00:00.000Z',
          },
        },
      });

      const result = await provider.verifyPayment('TRF_FLW_1');

      expect(http.get).toHaveBeenCalledWith(
        '/transactions/verify_by_reference',
        expect.objectContaining({ params: { tx_ref: 'TRF_FLW_1' } }),
      );
      expect(result).toEqual(
        expect.objectContaining({
          isSuccessful: true,
          transactionId: '288200108',
          amount: 20000,
        }),
      );
    });

    it('reports a missing transaction as not successful', async () => {
      http.get.mockResolvedValue({
        data: { status: 'error', message: 'No transaction was found' },
      });

      const result = await provider.verifyPayment('nope');

      expect(result.isSuccessful).toBe(false);
      expect(result.failureReason).toBe('No transaction was found');
    });
  });

  describe('webhooks', () => {
    it('checks the verif-hash header against the configured secret', () => {
      expect(
        provider.verifyWebhookSignature('{}', {
          'verif-hash': 'my-secret-hash',
        }),
      ).toBe(true);
      expect(
        provider.verifyWebhookSignature('{}', { 'verif-hash': 'wrong' }),
      ).toBe(false);
      expect(provider.verifyWebhookSignature('{}', {})).toBe(false);
    });

    it('rejects all webhooks when no hash is configured', () => {
      config.FLUTTERWAVE_WEBHOOK_HASH = undefined;
      expect(
        provider.verifyWebhookSignature('{}', { 'verif-hash': 'anything' }),
      ).toBe(false);
    });

    it('parses charge.completed', () => {
      const event = provider.parseWebhookEvent({
        event: 'charge.completed',
        data: {
          id: 1,
          tx_ref: 'TRF_FLW_1',
          status: 'successful',
          amount: 20000,
          charged_amount: 20000,
          currency: 'NGN',
        },
      });

      expect(event).toEqual(
        expect.objectContaining({
          reference: 'TRF_FLW_1',
          isSuccessful: true,
          amount: 20000,
          transactionId: '1',
        }),
      );
    });

    it('treats a failed charge as unsuccessful', () => {
      const event = provider.parseWebhookEvent({
        event: 'charge.completed',
        data: { id: 2, tx_ref: 'TRF_FLW_2', status: 'failed', amount: 100 },
      });

      expect(event.isSuccessful).toBe(false);
    });
  });
});
