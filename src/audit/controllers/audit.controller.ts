import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import {
  PERMISSIONS,
  RequirePermissions,
} from '../../auth/decorators/permissions.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../auth/guards/permissions.guard';
import { TenantResolveGuard } from '../../auth/guards/tenant-resolve.guard';
import { ApiPaginatedResponse } from '../../common/decorators/api-paginated-response.decorator';
import { PaginatedResponseDto } from '../../common/models/base-response.dto';
import { paginated } from '../../common/utils/response';
import { AuditLogResponseDto } from '../models/audit-log.response.dto';
import { ListAuditLogsRequestDto } from '../models/list-audit-logs.request.dto';
import { AuditService } from '../services/audit.service';

@ApiTags('Audit')
@ApiBearerAuth()
@Controller('business/:businessGgId/audit-logs')
@UseGuards(TenantResolveGuard, JwtAuthGuard, PermissionsGuard)
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.AUDIT.VIEW)
  @ApiOperation({ summary: 'Who changed what, newest first' })
  @ApiPaginatedResponse({ status: 200, type: AuditLogResponseDto })
  async list(
    @Param('businessGgId') businessGgId: string,
    @Query() query: ListAuditLogsRequestDto,
  ): Promise<PaginatedResponseDto<AuditLogResponseDto>> {
    const { logs, total } = await this.auditService.list(businessGgId, query);

    return paginated(logs, total, query);
  }
}
