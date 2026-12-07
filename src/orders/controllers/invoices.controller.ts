import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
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
import { ok, paginated } from '../../common/utils/response';
import { CreatePaymentRequestDto } from '../models/create-payment.request.dto';
import { InvoiceResponseDto } from '../models/invoice.response.dto';
import { InvoiceDetailResponseDto } from '../models/invoice-detail.response.dto';
import { ListInvoicesRequestDto } from '../models/list-invoices.request.dto';
import { PaymentResponseDto } from '../models/payment.response.dto';
import { VoidInvoiceRequestDto } from '../models/void-invoice.request.dto';
import { InvoiceService } from '../services/invoice.service';
import { OrdersService } from '../services/orders.service';

@ApiTags('Invoices')
@ApiBearerAuth()
@Controller('business/:businessGgId/invoices')
@UseGuards(TenantResolveGuard, JwtAuthGuard, PermissionsGuard)
export class InvoicesController {
  constructor(
    private readonly invoiceService: InvoiceService,
    private readonly ordersService: OrdersService,
  ) {}

  @Get()
  @RequirePermissions(PERMISSIONS.INVOICES.VIEW)
  @ApiOperation({ summary: 'List invoices' })
  @ApiPaginatedResponse({ status: 200, type: InvoiceResponseDto })
  async list(
    @Param('businessGgId') businessGgId: string,
    @Query() query: ListInvoicesRequestDto,
  ): Promise<PaginatedResponseDto<InvoiceResponseDto>> {
    const { invoices, total } = await this.invoiceService.listInvoices(
      businessGgId,
      query,
    );

    return paginated(invoices, total, query);
  }

  @Get(':invoiceId')
  @RequirePermissions(PERMISSIONS.INVOICES.VIEW)
  @ApiOperation({ summary: 'Invoice with payments and installment schedule' })
  @ApiBaseResponse({ status: 200, type: InvoiceDetailResponseDto })
  async get(
    @Param('businessGgId') businessGgId: string,
    @Param('invoiceId', ParseIntPipe) invoiceId: number,
  ): Promise<BaseResponseDto<InvoiceDetailResponseDto>> {
    return ok(await this.invoiceService.getInvoice(businessGgId, invoiceId));
  }

  @Post(':invoiceId/send')
  @RequirePermissions(PERMISSIONS.INVOICES.SEND)
  @ApiOperation({
    summary: 'Issue the invoice to the customer',
    description:
      'Marks the invoice as sent and returns `shareText` to forward to the customer.',
  })
  @ApiBaseResponse({ status: 201, type: InvoiceDetailResponseDto })
  async send(
    @Param('businessGgId') businessGgId: string,
    @Param('invoiceId', ParseIntPipe) invoiceId: number,
  ): Promise<BaseResponseDto<InvoiceDetailResponseDto>> {
    return ok(
      await this.invoiceService.sendInvoice(businessGgId, invoiceId),
      'Invoice sent',
    );
  }

  @Post(':invoiceId/void')
  @RequirePermissions(PERMISSIONS.INVOICES.VOID)
  @ApiOperation({ summary: 'Void an unpaid invoice' })
  @ApiBaseResponse({ status: 201, type: InvoiceDetailResponseDto })
  async void(
    @Param('businessGgId') businessGgId: string,
    @Param('invoiceId', ParseIntPipe) invoiceId: number,
    @CurrentUser() currentUser: AuthenticatedUser,
    @Body() dto: VoidInvoiceRequestDto,
  ): Promise<BaseResponseDto<InvoiceDetailResponseDto>> {
    return ok(
      await this.invoiceService.voidInvoice(
        businessGgId,
        invoiceId,
        dto.reason,
        currentUser.user,
      ),
      'Invoice voided',
    );
  }

  @Post(':invoiceId/payments')
  @RequirePermissions(PERMISSIONS.PAYMENTS.CREATE)
  @ApiOperation({
    summary: 'Record a payment against an invoice',
    description:
      'Cash is applied immediately. Bank transfer returns account details and is confirmed by the provider webhook.',
  })
  @ApiBaseResponse({ status: 201, type: PaymentResponseDto })
  async pay(
    @Param('businessGgId') businessGgId: string,
    @Param('invoiceId', ParseIntPipe) invoiceId: number,
    @CurrentUser() currentUser: AuthenticatedUser,
    @Body() dto: CreatePaymentRequestDto,
  ): Promise<BaseResponseDto<PaymentResponseDto>> {
    return ok(
      await this.ordersService.createPayment(
        businessGgId,
        invoiceId,
        dto,
        currentUser.user,
      ),
      'Payment recorded',
    );
  }
}
