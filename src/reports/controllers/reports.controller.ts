import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import {
  PERMISSIONS,
  RequirePermissions,
} from '../../auth/decorators/permissions.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../auth/guards/permissions.guard';
import { TenantResolveGuard } from '../../auth/guards/tenant-resolve.guard';
import { ApiBaseResponse } from '../../common/decorators/base-response.decorator';
import { BaseResponseDto } from '../../common/models/base-response.dto';
import { ok } from '../../common/utils/response';
import {
  BusinessSummaryReportDto,
  ExpensesReportDto,
  InventoryReportDto,
  PaymentsReportDto,
  ReceivablesReportDto,
  SalesReportDto,
  TopItemDto,
} from '../models/report.response.dto';
import {
  ReportRangeQueryDto,
  SalesReportQueryDto,
  TopItemsQueryDto,
} from '../models/report-query.request.dto';
import { ReportsService } from '../services/reports.service';

@ApiTags('Reports')
@ApiBearerAuth()
@Controller('business/:businessGgId/reports')
@UseGuards(TenantResolveGuard, JwtAuthGuard, PermissionsGuard)
@RequirePermissions(PERMISSIONS.REPORTS.VIEW)
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('summary')
  @ApiOperation({
    summary: 'Headline numbers: sales, cash in, expenses, profit',
  })
  @ApiBaseResponse({ status: 200, type: BusinessSummaryReportDto })
  async summary(
    @Param('businessGgId') ggId: string,
    @Query() q: ReportRangeQueryDto,
  ): Promise<BaseResponseDto<BusinessSummaryReportDto>> {
    return ok(await this.reports.summary(ggId, q));
  }

  @Get('sales')
  @ApiOperation({ summary: 'Sales and payments over time (for charts)' })
  @ApiBaseResponse({ status: 200, type: SalesReportDto })
  async sales(
    @Param('businessGgId') ggId: string,
    @Query() q: SalesReportQueryDto,
  ): Promise<BaseResponseDto<SalesReportDto>> {
    return ok(await this.reports.sales(ggId, q));
  }

  @Get('payments')
  @ApiOperation({ summary: 'Payments by method, plus transfers still pending' })
  @ApiBaseResponse({ status: 200, type: PaymentsReportDto })
  async payments(
    @Param('businessGgId') ggId: string,
    @Query() q: ReportRangeQueryDto,
  ): Promise<BaseResponseDto<PaymentsReportDto>> {
    return ok(await this.reports.payments(ggId, q));
  }

  @Get('receivables')
  @ApiOperation({ summary: 'Who owes what, with aging buckets' })
  @ApiBaseResponse({ status: 200, type: ReceivablesReportDto })
  async receivables(
    @Param('businessGgId') ggId: string,
  ): Promise<BaseResponseDto<ReceivablesReportDto>> {
    return ok(await this.reports.receivables(ggId));
  }

  @Get('top-items')
  @ApiOperation({ summary: 'Best selling items by revenue' })
  @ApiBaseResponse({
    status: 200,
    type: TopItemDto,
    description: 'Array of items',
  })
  async topItems(
    @Param('businessGgId') ggId: string,
    @Query() q: TopItemsQueryDto,
  ): Promise<BaseResponseDto<TopItemDto[]>> {
    return ok(await this.reports.topItems(ggId, q));
  }

  @Get('inventory')
  @ApiOperation({ summary: 'Stock valuation at cost and retail' })
  @ApiBaseResponse({ status: 200, type: InventoryReportDto })
  async inventory(
    @Param('businessGgId') ggId: string,
  ): Promise<BaseResponseDto<InventoryReportDto>> {
    return ok(await this.reports.inventory(ggId));
  }

  @Get('expenses')
  @ApiOperation({ summary: 'Approved expenses by category' })
  @ApiBaseResponse({ status: 200, type: ExpensesReportDto })
  async expenses(
    @Param('businessGgId') ggId: string,
    @Query() q: ReportRangeQueryDto,
  ): Promise<BaseResponseDto<ExpensesReportDto>> {
    return ok(await this.reports.expenses(ggId, q));
  }
}
