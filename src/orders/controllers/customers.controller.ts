import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import {
  PERMISSIONS,
  RequirePermissions,
} from '../../auth/decorators/permissions.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../auth/guards/permissions.guard';
import { TenantResolveGuard } from '../../auth/guards/tenant-resolve.guard';
import { ApiPaginatedResponse } from '../../common/decorators/api-paginated-response.decorator';
import { ApiBaseResponse } from '../../common/decorators/base-response.decorator';
import {
  AuthenticatedUser,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import {
  BaseResponseDto,
  PaginatedResponseDto,
} from '../../common/models/base-response.dto';
import { PaginatedQueryDto } from '../../common/models/paginated-query.dto';
import { ok, paginated } from '../../common/utils/response';
import { CustomerDetailResponseDto } from '../models/customer-detail.response.dto';
import { UpdateCustomerRequestDto } from '../models/update-customer.request.dto';
import { CustomerService } from '../services/customer.service';

@ApiTags('Customers')
@ApiBearerAuth()
@Controller('business/:businessGgId/customers')
@UseGuards(TenantResolveGuard, JwtAuthGuard, PermissionsGuard)
export class CustomersController {
  constructor(private readonly customerService: CustomerService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.CUSTOMERS.VIEW)
  @ApiOperation({ summary: 'List / search customers (name or phone)' })
  @ApiPaginatedResponse({ status: 200, type: CustomerDetailResponseDto })
  async list(
    @Param('businessGgId') businessGgId: string,
    @Query() query: PaginatedQueryDto,
  ): Promise<PaginatedResponseDto<CustomerDetailResponseDto>> {
    const { customers, total } = await this.customerService.list(
      businessGgId,
      query,
    );

    return paginated(customers, total, query);
  }

  @Get(':customerId')
  @RequirePermissions(PERMISSIONS.CUSTOMERS.VIEW)
  @ApiOperation({ summary: 'Customer profile with spend and balance' })
  @ApiBaseResponse({ status: 200, type: CustomerDetailResponseDto })
  async get(
    @Param('businessGgId') businessGgId: string,
    @Param('customerId', ParseIntPipe) customerId: number,
  ): Promise<BaseResponseDto<CustomerDetailResponseDto>> {
    return ok(await this.customerService.get(businessGgId, customerId));
  }

  @Put(':customerId')
  @RequirePermissions(PERMISSIONS.CUSTOMERS.UPDATE)
  @ApiOperation({ summary: 'Update customer details' })
  @ApiBaseResponse({ status: 200, type: CustomerDetailResponseDto })
  async update(
    @Param('businessGgId') businessGgId: string,
    @Param('customerId', ParseIntPipe) customerId: number,
    @CurrentUser() currentUser: AuthenticatedUser,
    @Body() dto: UpdateCustomerRequestDto,
  ): Promise<BaseResponseDto<CustomerDetailResponseDto>> {
    return ok(
      await this.customerService.update(
        businessGgId,
        customerId,
        dto,
        currentUser.user,
      ),
      'Customer updated',
    );
  }
}
