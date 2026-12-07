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
import { ListPaymentsRequestDto } from '../models/list-payments.request.dto';
import { PaymentResponseDto } from '../models/payment.response.dto';
import { RefundPaymentRequestDto } from '../models/refund-payment.request.dto';
import { InvoiceService } from '../services/invoice.service';
import { OrdersService } from '../services/orders.service';
import { PaymentConfirmationService } from '../services/payment-confirmation.service';

@ApiTags('Payments')
@ApiBearerAuth()
@Controller('business/:businessGgId/payments')
@UseGuards(TenantResolveGuard, JwtAuthGuard, PermissionsGuard)
export class PaymentsController {
  constructor(
    private readonly invoiceService: InvoiceService,
    private readonly ordersService: OrdersService,
    private readonly confirmationService: PaymentConfirmationService,
  ) {}

  @Get()
  @RequirePermissions(PERMISSIONS.PAYMENTS.VIEW)
  @ApiOperation({ summary: 'List payments (filter by status / method)' })
  @ApiPaginatedResponse({ status: 200, type: PaymentResponseDto })
  async list(
    @Param('businessGgId') businessGgId: string,
    @Query() query: ListPaymentsRequestDto,
  ): Promise<PaginatedResponseDto<PaymentResponseDto>> {
    const { payments, total } = await this.invoiceService.listPayments(
      businessGgId,
      query,
    );

    return paginated(payments, total, query);
  }

  @Get(':paymentId')
  @RequirePermissions(PERMISSIONS.PAYMENTS.VIEW)
  @ApiOperation({ summary: 'Get a payment' })
  @ApiBaseResponse({ status: 200, type: PaymentResponseDto })
  async get(
    @Param('businessGgId') businessGgId: string,
    @Param('paymentId', ParseIntPipe) paymentId: number,
  ): Promise<BaseResponseDto<PaymentResponseDto>> {
    return ok(await this.invoiceService.getPayment(businessGgId, paymentId));
  }

  @Post(':paymentId/verify')
  @RequirePermissions(PERMISSIONS.PAYMENTS.CREATE)
  @ApiOperation({
    summary: 'Check a pending transfer with the provider now',
    description:
      'Useful when a customer says they have paid. Confirms and applies the payment if the provider has received it.',
  })
  @ApiBaseResponse({ status: 201, type: PaymentResponseDto })
  async verify(
    @Param('businessGgId') businessGgId: string,
    @Param('paymentId', ParseIntPipe) paymentId: number,
  ): Promise<BaseResponseDto<PaymentResponseDto>> {
    const { payment, verification } = await this.confirmationService.verifyNow(
      businessGgId,
      paymentId,
    );

    return ok(
      this.ordersService.mapToPaymentResponse(payment),
      verification
        ? verification.isSuccessful
          ? 'Payment confirmed'
          : verification.failureReason || 'Payment not yet received'
        : `Payment is ${payment.status}`,
    );
  }

  @Post(':paymentId/refund')
  @RequirePermissions(PERMISSIONS.PAYMENTS.REFUND)
  @ApiOperation({
    summary: 'Record a refund',
    description:
      'Records money returned to the customer outside the system (cash or bank transfer) and re-balances the invoice.',
  })
  @ApiBaseResponse({ status: 201, type: PaymentResponseDto })
  async refund(
    @Param('businessGgId') businessGgId: string,
    @Param('paymentId', ParseIntPipe) paymentId: number,
    @CurrentUser() currentUser: AuthenticatedUser,
    @Body() dto: RefundPaymentRequestDto,
  ): Promise<BaseResponseDto<PaymentResponseDto>> {
    const payment = await this.confirmationService.refund(
      businessGgId,
      paymentId,
      dto.amount,
      dto.reason,
      currentUser.user,
    );

    return ok(
      this.ordersService.mapToPaymentResponse(payment),
      'Refund recorded',
    );
  }
}
