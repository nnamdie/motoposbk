import { EntityManager } from '@mikro-orm/core';
import { NotFoundException } from '@nestjs/common';

import { Business } from '../../business/entities/business.entity';

/**
 * Load the tenant's Business entity by its public ggId.
 *
 * Use this whenever a tenant-scoped entity is created. Passing
 * `{ ggId }` straight into `em.create()` makes MikroORM treat it as a
 * brand new Business and try to insert it.
 */
export async function getTenantBusiness(
  em: EntityManager,
  ggId: string,
): Promise<Business> {
  const business = await em.findOne(Business, { ggId });

  if (!business) {
    throw new NotFoundException(`Business '${ggId}' not found`);
  }
  return business;
}
