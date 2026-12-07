import { EntityManager } from '@mikro-orm/core';
import {
  CallHandler,
  ExecutionContext,
  HttpException,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import { Observable, tap } from 'rxjs';

import { AuditLog } from '../entities/audit-log.entity';

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const REDACT = /pass(word)?|otp|token|secret|pin|cvv|card/i;
const MAX_PAYLOAD_CHARS = 4000;

@Injectable()
export class AuditInterceptor implements NestInterceptor {
  private readonly logger = new Logger(AuditInterceptor.name);

  constructor(private readonly em: EntityManager) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    if (context.getType() !== 'http') return next.handle();

    const req = context.switchToHttp().getRequest();
    const business = req.tenantContext?.business;

    // Only audit authenticated, state-changing calls inside a business
    if (!MUTATING.has(req.method) || !business || !req.user) {
      return next.handle();
    }

    const started = Date.now();

    return next.handle().pipe(
      tap({
        next: () => {
          const res = context.switchToHttp().getResponse();

          this.record(req, business, res.statusCode ?? 200, started);
        },
        error: (err) => {
          const status = err instanceof HttpException ? err.getStatus() : 500;

          this.record(req, business, status, started, err?.message);
        },
      }),
    );
  }

  private record(
    req: any,
    business: any,
    statusCode: number,
    started: number,
    errorMessage?: string,
  ) {
    // Fire and forget on a forked EM so we never touch the request's unit of work
    const em = this.em.fork();
    const { resourceType, resourceId, action } = this.describe(req);

    const log = em.create(AuditLog, {
      business: em.getReference('Business', business.id) as any,
      actor: req.user.user?.id
        ? (em.getReference('User', req.user.user.id) as any)
        : undefined,
      actorName: req.user.user
        ? `${req.user.user.firstName ?? ''} ${req.user.user.lastName ?? ''}`.trim()
        : undefined,
      memberId: req.user.memberId,
      method: req.method,
      path: (req.originalUrl ?? req.url ?? '').split('?')[0].slice(0, 500),
      action,
      resourceType,
      resourceId,
      statusCode,
      success: statusCode < 400,
      payload: this.sanitize(req.body),
      errorMessage: errorMessage?.slice(0, 1000),
      ipAddress: (req.ip ?? '').slice(0, 64) || undefined,
      userAgent: (req.headers?.['user-agent'] ?? '').slice(0, 500) || undefined,
      durationMs: Date.now() - started,
    });

    em.persistAndFlush(log).catch((e) =>
      this.logger.warn(`Could not write audit log: ${e.message}`),
    );
  }

  /** "/api/business/X/orders/12/cancel" -> orders, 12, orders.cancel */
  private describe(req: any) {
    const path: string = (req.route?.path ?? req.path ?? '').replace(
      /^.*\/business\/:businessGgId\/?/,
      '',
    );
    const segments = path.split('/').filter(Boolean);
    const resourceType = segments[0];
    const idParam = segments.find((s) => s.startsWith(':'));
    const resourceId = idParam ? req.params?.[idParam.slice(1)] : undefined;
    const verbs = segments.filter((s) => !s.startsWith(':')).slice(1);
    const defaultVerb =
      { POST: 'create', PUT: 'update', PATCH: 'update', DELETE: 'delete' }[
        req.method as string
      ] ?? req.method.toLowerCase();

    return {
      resourceType: resourceType?.slice(0, 50),
      resourceId: resourceId ? String(resourceId).slice(0, 50) : undefined,
      action: [
        resourceType ?? 'business',
        ...(verbs.length ? verbs : [defaultVerb]),
      ]
        .join('.')
        .slice(0, 150),
    };
  }

  private sanitize(body: any): Record<string, any> | undefined {
    if (!body || typeof body !== 'object' || !Object.keys(body).length) {
      return undefined;
    }

    const walk = (value: any, depth: number): any => {
      if (depth > 5 || value === null || typeof value !== 'object')
        return value;
      if (Array.isArray(value))
        return value.slice(0, 50).map((v) => walk(v, depth + 1));

      return Object.fromEntries(
        Object.entries(value).map(([k, v]) => [
          k,
          REDACT.test(k) ? '[redacted]' : walk(v, depth + 1),
        ]),
      );
    };

    const clean = walk(body, 0);
    const text = JSON.stringify(clean);

    return text.length > MAX_PAYLOAD_CHARS
      ? { truncated: true, preview: text.slice(0, MAX_PAYLOAD_CHARS) }
      : clean;
  }
}
