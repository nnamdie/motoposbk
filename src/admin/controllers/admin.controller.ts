import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';

import { ApiBaseResponse } from '../../common/decorators/base-response.decorator';
import {
  BaseResponseDto,
  PaginatedResponseDto,
} from '../../common/models/base-response.dto';
import { calculatePaginationMeta } from '../../common/utils/helpers';
import { PlatformAdminGuard } from '../guards/platform-admin.guard';
import { AdminBusinessResponseDto } from '../models/admin-business.response.dto';
import { ChangeBusinessStatusRequestDto } from '../models/change-business-status.request.dto';
import { ListBusinessesRequestDto } from '../models/list-businesses.request.dto';
import { AdminService } from '../services/admin.service';

@ApiTags('Platform Admin')
@ApiHeader({ name: 'x-admin-key', required: true })
@Controller('admin')
@UseGuards(PlatformAdminGuard)
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('businesses')
  @ApiOperation({ summary: 'List tenant businesses (filter by status)' })
  async list(
    @Query() query: ListBusinessesRequestDto,
  ): Promise<PaginatedResponseDto<AdminBusinessResponseDto>> {
    const { businesses, total } = await this.adminService.listBusinesses(query);

    return {
      success: true,
      data: businesses,
      meta: calculatePaginationMeta(total, query.page, query.limit),
      timestamp: new Date().toISOString(),
    };
  }

  @Post('businesses/:ggId/approve')
  @ApiOperation({
    summary: 'Approve (activate) a business',
    description:
      'Activates the tenant and creates its default roles (Manager, Cashier, Storekeeper, Accountant).',
  })
  @ApiBaseResponse({ status: 200, type: AdminBusinessResponseDto })
  async approve(
    @Param('ggId') ggId: string,
    @Body() dto: ChangeBusinessStatusRequestDto,
  ): Promise<BaseResponseDto<AdminBusinessResponseDto>> {
    return {
      success: true,
      message: 'Business approved',
      data: await this.adminService.approve(ggId, dto.reason),
      timestamp: new Date().toISOString(),
    };
  }

  @Post('businesses/:ggId/suspend')
  @ApiOperation({ summary: 'Suspend a business (blocks all tenant access)' })
  @ApiBaseResponse({ status: 200, type: AdminBusinessResponseDto })
  async suspend(
    @Param('ggId') ggId: string,
    @Body() dto: ChangeBusinessStatusRequestDto,
  ): Promise<BaseResponseDto<AdminBusinessResponseDto>> {
    return {
      success: true,
      message: 'Business suspended',
      data: await this.adminService.suspend(ggId, dto.reason),
      timestamp: new Date().toISOString(),
    };
  }
}
