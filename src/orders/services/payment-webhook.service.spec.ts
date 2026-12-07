import { UniqueConstraintViolationException } from '@mikro-orm/core';
import { UnauthorizedException } from '@nestjs/common';

import { PaymentStatus } from '../enums/payment-status.enum';
import { WebhookEventStatus } from '../enums/webhook-event-status.enum';
import { PaymentWebhookService } from './payment-webhook.service';

describe('PaymentWebhookService', () => {
  let service: PaymentWebhookService;
  let provider: any;
  let fork: any;
  let em: any;
  let confirmation: any;
  let payment: any;

  const event = {
    eventId: 'charge.success:1',
    eventType: 'charge.success',
    reference: 'TRF_1',
    isSuccessful: true,
    amount: 500,
    currency: 'NGN',
  };

  beforeEach(() => {
    payment = {
      id: 1,
      paymentNumber: 'PAY_1',
      status: PaymentStatus.PENDING,
    };
    provider = {
      verifyWebhookSignature: jest.fn().mockReturnValue(true),
      parseWebhookEvent: jest.fn().mockReturnValue(event),
    };
    fork = {
      create: jest.fn().mockImplementation((_e, data) => ({ id: 99, ...data })),
      flush: jest.fn(),
      findOne: jest.fn(),
      nativeUpdate: jest.fn(),
    };
    em = {
      fork: jest.fn().mockReturnValue(fork),
      transactional: jest
        .fn()
        .mockImplementation((cb) =>
          cb({ findOne: jest.fn().mockResolvedValue(payment) }),
        ),
    };
    confirmation = {
      confirmFromProvider: jest.fn().mockResolvedValue({ applied: true }),
      markFailed: jest.fn(),
    };
    service = new PaymentWebhookService(
      em,
      { getProviderByName: jest.fn().mockReturnValue(provider) } as any,
      confirmation,
    );
  });

  it('rejects a bad signature', async () => {
    provider.verifyWebhookSignature.mockReturnValue(false);
    await expect(service.handle('paystack', '{}', {}, {})).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('ignores events the provider does not handle', async () => {
    provider.parseWebhookEvent.mockReturnValue(null);
    const result = await service.handle('paystack', '{}', {}, {});

    expect(result.status).toBe('ignored');
    expect(fork.create).not.toHaveBeenCalled();
  });

  it('confirms the matching payment and records the event', async () => {
    const result = await service.handle('paystack', '{}', {}, { a: 1 });

    expect(result).toEqual(
      expect.objectContaining({ status: 'processed', paymentNumber: 'PAY_1' }),
    );
    expect(confirmation.confirmFromProvider).toHaveBeenCalledWith(
      payment,
      expect.objectContaining({ amount: 500 }),
      expect.anything(),
    );
    expect(fork.nativeUpdate).toHaveBeenCalledWith(
      expect.anything(),
      { id: 99 },
      expect.objectContaining({ status: WebhookEventStatus.PROCESSED }),
    );
  });

  it('skips an event that was already processed', async () => {
    fork.flush.mockRejectedValueOnce(
      new UniqueConstraintViolationException(new Error('dup')),
    );
    fork.findOne.mockResolvedValue({
      id: 5,
      status: WebhookEventStatus.PROCESSED,
    });

    const result = await service.handle('paystack', '{}', {}, {});

    expect(result.status).toBe('duplicate');
    expect(confirmation.confirmFromProvider).not.toHaveBeenCalled();
  });

  it('retries an event that previously failed', async () => {
    fork.flush.mockRejectedValueOnce(
      new UniqueConstraintViolationException(new Error('dup')),
    );
    fork.findOne.mockResolvedValue({
      id: 5,
      status: WebhookEventStatus.FAILED,
    });

    const result = await service.handle('paystack', '{}', {}, {});

    expect(result.status).toBe('processed');
  });

  it('marks the payment failed on a failure event', async () => {
    provider.parseWebhookEvent.mockReturnValue({
      ...event,
      eventType: 'charge.failed',
      isSuccessful: false,
    });

    await service.handle('paystack', '{}', {}, {});

    expect(confirmation.markFailed).toHaveBeenCalledWith(
      payment,
      PaymentStatus.FAILED,
      expect.stringContaining('charge.failed'),
      expect.anything(),
    );
  });

  it('ignores a reference that matches no payment', async () => {
    em.transactional.mockImplementation((cb) =>
      cb({ findOne: jest.fn().mockResolvedValue(null) }),
    );

    const result = await service.handle('paystack', '{}', {}, {});

    expect(result.status).toBe('ignored');
    expect(fork.nativeUpdate).toHaveBeenCalledWith(
      expect.anything(),
      { id: 99 },
      expect.objectContaining({ status: WebhookEventStatus.IGNORED }),
    );
  });

  it('records a failure and rethrows so the provider retries', async () => {
    confirmation.confirmFromProvider.mockRejectedValue(new Error('db down'));

    await expect(service.handle('paystack', '{}', {}, {})).rejects.toThrow(
      'db down',
    );
    expect(fork.nativeUpdate).toHaveBeenCalledWith(
      expect.anything(),
      { id: 99 },
      expect.objectContaining({
        status: WebhookEventStatus.FAILED,
        error: 'db down',
      }),
    );
  });
});
