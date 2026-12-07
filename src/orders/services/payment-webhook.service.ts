import {
  EntityManager,
  LockMode,
  UniqueConstraintViolationException,
} from '@mikro-orm/core';
import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';

import { Payment } from '../entities/payment.entity';
import { WebhookEvent } from '../entities/webhook-event.entity';
import { PaymentStatus } from '../enums/payment-status.enum';
import { WebhookEventStatus } from '../enums/webhook-event-status.enum';
import { PaymentConfirmationService } from './payment-confirmation.service';
import { PaymentProviderService } from './payment-provider.service';

export interface WebhookHandlingResult {
  status: 'processed' | 'ignored' | 'duplicate';
  reason?: string;
  paymentNumber?: string;
}

@Injectable()
export class PaymentWebhookService {
  private readonly logger = new Logger(PaymentWebhookService.name);

  constructor(
    private readonly em: EntityManager,
    private readonly paymentProviderService: PaymentProviderService,
    private readonly paymentConfirmationService: PaymentConfirmationService,
  ) {}

  async handle(
    providerName: string,
    rawBody: Buffer | string | undefined,
    headers: Record<string, string | string[] | undefined>,
    body: any,
  ): Promise<WebhookHandlingResult> {
    const provider =
      this.paymentProviderService.getProviderByName(providerName);

    if (!provider.verifyWebhookSignature(rawBody, headers)) {
      this.logger.warn(`Rejected ${providerName} webhook: bad signature`);
      throw new UnauthorizedException('Invalid webhook signature');
    }

    const event = provider.parseWebhookEvent(body);

    if (!event) {
      return { status: 'ignored', reason: 'Unhandled event type' };
    }

    const record = await this.recordEvent(providerName, event, body);

    if (!record) {
      return { status: 'duplicate' };
    }

    try {
      const result = await this.em.transactional(async (em) => {
        const payment = await em.findOne(
          Payment,
          { provider: providerName, externalReference: event.reference },
          { lockMode: LockMode.PESSIMISTIC_WRITE },
        );

        if (!payment) {
          return {
            status: 'ignored' as const,
            reason: `No payment with reference ${event.reference}`,
          };
        }

        if (event.isSuccessful) {
          const { applied } =
            await this.paymentConfirmationService.confirmFromProvider(
              payment,
              {
                amount: event.amount,
                transactionId: event.transactionId,
                paidAt: event.paidAt,
                raw: body,
              },
              em,
            );

          return {
            status: applied ? ('processed' as const) : ('ignored' as const),
            reason: applied ? undefined : `Payment already ${payment.status}`,
            paymentNumber: payment.paymentNumber,
          };
        }

        await this.paymentConfirmationService.markFailed(
          payment,
          PaymentStatus.FAILED,
          `Provider reported ${event.eventType}`,
          em,
        );
        return {
          status: 'processed' as const,
          paymentNumber: payment.paymentNumber,
        };
      });

      await this.finishEvent(
        record.id,
        result.status === 'processed'
          ? WebhookEventStatus.PROCESSED
          : WebhookEventStatus.IGNORED,
        result.reason,
      );
      return result;
    } catch (error) {
      await this.finishEvent(
        record.id,
        WebhookEventStatus.FAILED,
        error.message,
      );
      throw error; // non-2xx makes the provider retry
    }
  }

  /**
   * Insert the event once. Returns null when it was already handled.
   * Failed or half-processed events are handed back for another attempt.
   */
  private async recordEvent(
    provider: string,
    event: { eventId: string; eventType: string; reference: string },
    payload: any,
  ): Promise<WebhookEvent | null> {
    const em = this.em.fork();

    try {
      const record = em.create(WebhookEvent, {
        provider,
        eventId: event.eventId,
        eventType: event.eventType,
        reference: event.reference,
        payload,
        status: WebhookEventStatus.RECEIVED,
      });

      await em.flush();
      return record;
    } catch (error) {
      if (!(error instanceof UniqueConstraintViolationException)) throw error;

      const existing = await this.em
        .fork()
        .findOne(WebhookEvent, { provider, eventId: event.eventId });

      if (
        existing &&
        [WebhookEventStatus.FAILED, WebhookEventStatus.RECEIVED].includes(
          existing.status,
        )
      ) {
        return existing;
      }
      return null;
    }
  }

  private async finishEvent(
    id: number,
    status: WebhookEventStatus,
    error?: string,
  ): Promise<void> {
    await this.em
      .fork()
      .nativeUpdate(
        WebhookEvent,
        { id },
        { status, error: error || null, processedAt: new Date() },
      );
  }
}
