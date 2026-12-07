import { Entity, Enum, Index, Property, Unique } from '@mikro-orm/core';

import { BaseEntity } from '../../common/entities/base.entity';
import { WebhookEventStatus } from '../enums/webhook-event-status.enum';

/**
 * Every payment webhook we accept, kept for idempotency and auditing.
 * Not tenant-scoped: the tenant is only known after matching the reference.
 */
@Entity({ tableName: 'webhook_events' })
@Unique({ properties: ['provider', 'eventId'] })
@Index({ properties: ['reference'] })
export class WebhookEvent extends BaseEntity {
  @Property({ type: 'varchar', length: 30 })
  provider!: string;

  @Property({ type: 'varchar', length: 255 })
  eventId!: string;

  @Property({ type: 'varchar', length: 100 })
  eventType!: string;

  @Property({ type: 'varchar', length: 100, nullable: true })
  reference?: string;

  @Enum({
    items: () => WebhookEventStatus,
    default: WebhookEventStatus.RECEIVED,
  })
  status: WebhookEventStatus = WebhookEventStatus.RECEIVED;

  @Property({ type: 'json' })
  payload!: Record<string, any>;

  @Property({ type: 'text', nullable: true })
  error?: string;

  @Property({ type: 'timestamptz', nullable: true })
  processedAt?: Date;
}
