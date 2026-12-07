import { EntityManager, FilterQuery } from '@mikro-orm/core';
import { Injectable } from '@nestjs/common';

import { AuditLog } from '../entities/audit-log.entity';
import { AuditLogResponseDto } from '../models/audit-log.response.dto';
import { ListAuditLogsRequestDto } from '../models/list-audit-logs.request.dto';

@Injectable()
export class AuditService {
  constructor(private readonly em: EntityManager) {}

  async list(businessId: string, q: ListAuditLogsRequestDto) {
    const where: FilterQuery<AuditLog> = { business: { ggId: businessId } };

    if (q.actorId) where.actor = q.actorId;
    if (q.resourceType) where.resourceType = q.resourceType;
    if (q.resourceId) where.resourceId = q.resourceId;
    if (q.method) where.method = q.method;
    if (q.success) where.success = q.success === 'true';
    if (q.search) where.action = { $ilike: `%${q.search}%` };
    if (q.from || q.to) {
      where.createdAt = {
        ...(q.from && { $gte: new Date(q.from) }),
        ...(q.to && { $lte: new Date(`${q.to.slice(0, 10)}T23:59:59.999Z`) }),
      };
    }

    const [logs, total] = await this.em.findAndCount(AuditLog, where, {
      limit: q.limit,
      offset: q.offset,
      orderBy: { createdAt: 'DESC', id: 'DESC' },
    });

    return { logs: logs.map((l) => this.toResponse(l)), total };
  }

  private toResponse(l: AuditLog): AuditLogResponseDto {
    return {
      id: l.id,
      actorId: l.actor?.id,
      actorName: l.actorName,
      action: l.action,
      method: l.method,
      path: l.path,
      resourceType: l.resourceType,
      resourceId: l.resourceId,
      statusCode: l.statusCode,
      success: l.success,
      payload: l.payload,
      errorMessage: l.errorMessage,
      ipAddress: l.ipAddress,
      durationMs: l.durationMs,
      createdAt: l.createdAt.toISOString(),
    };
  }
}
