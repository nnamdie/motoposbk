import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { timingSafeEqual } from 'crypto';

/**
 * Protects platform-operator endpoints (approving tenants etc.).
 * Callers send the shared secret in the `x-admin-key` header.
 */
@Injectable()
export class PlatformAdminGuard implements CanActivate {
  constructor(private readonly configService: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const expected = this.configService.get<string>('PLATFORM_ADMIN_API_KEY');

    if (!expected) {
      throw new ServiceUnavailableException(
        'Platform admin API is disabled (PLATFORM_ADMIN_API_KEY not set)',
      );
    }

    const request = context.switchToHttp().getRequest();
    const provided = String(request.headers['x-admin-key'] || '');
    const a = Buffer.from(provided);
    const b = Buffer.from(expected);

    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new ForbiddenException('Invalid admin key');
    }

    return true;
  }
}
