import { Entity, Index, ManyToOne, Property } from '@mikro-orm/core';

import { User } from '../../auth/entities/user.entity';
import { Business } from '../../business/entities/business.entity';
import { BaseEntity } from '../../common/entities/base.entity';

/**
 * One row per successful or failed state-changing request made inside a
 * business (POST/PUT/PATCH/DELETE under /business/:ggId). Written by the
 * global AuditInterceptor, read by owners and anyone holding audit.view.
 */
@Entity({ tableName: 'audit_logs' })
@Index({ properties: ['business', 'createdAt'] })
export class AuditLog extends BaseEntity {
  @ManyToOne(() => Business)
  business!: Business;

  @ManyToOne(() => User, { nullable: true })
  actor?: User;

  @Property({ nullable: true })
  actorName?: string;

  @Property({ nullable: true })
  memberId?: number;

  @Property({ length: 10 })
  method!: string;

  @Property({ length: 500 })
  path!: string;

  /** Human friendly summary, e.g. "orders.cancel" */
  @Property({ length: 150 })
  action!: string;

  @Property({ length: 50, nullable: true })
  resourceType?: string;

  @Property({ length: 50, nullable: true })
  resourceId?: string;

  @Property()
  statusCode!: number;

  @Property()
  success!: boolean;

  @Property({ type: 'json', nullable: true })
  payload?: Record<string, any>;

  @Property({ length: 1000, nullable: true })
  errorMessage?: string;

  @Property({ length: 64, nullable: true })
  ipAddress?: string;

  @Property({ length: 500, nullable: true })
  userAgent?: string;

  @Property({ nullable: true })
  durationMs?: number;
}
