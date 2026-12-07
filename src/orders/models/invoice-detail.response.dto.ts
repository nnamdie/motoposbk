import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { InvoiceResponseDto } from './invoice.response.dto';
import { PaymentResponseDto } from './payment.response.dto';
import { PaymentScheduleResponseDto } from './payment-schedule.response.dto';

export class InvoiceDetailResponseDto extends InvoiceResponseDto {
  @ApiProperty({ type: [PaymentResponseDto] })
  payments!: PaymentResponseDto[];

  @ApiProperty({ type: [PaymentScheduleResponseDto] })
  paymentSchedule!: PaymentScheduleResponseDto[];

  @ApiPropertyOptional({
    description:
      'Ready-to-share message (WhatsApp/SMS) with the amount due and transfer details',
  })
  shareText?: string;
}
