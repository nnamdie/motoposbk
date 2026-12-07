import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { Gender } from '../enums/gender.enum';
import { CustomerResponseDto } from './customer.response.dto';

export class CustomerDetailResponseDto extends CustomerResponseDto {
  @ApiPropertyOptional() address?: string;
  @ApiPropertyOptional() city?: string;
  @ApiPropertyOptional() state?: string;
  @ApiPropertyOptional() dateOfBirth?: string;
  @ApiPropertyOptional({ enum: Gender }) gender?: Gender;
  @ApiPropertyOptional() notes?: string;
  @ApiProperty() isActive: boolean;
  @ApiProperty({ description: 'Orders that were not cancelled' })
  orderCount: number;
  @ApiProperty({
    description: 'Money received from this customer, net of refunds',
  })
  totalPaid: number;
  @ApiProperty({ description: 'Unpaid balance across open invoices' })
  outstandingBalance: number;
  @ApiPropertyOptional() lastOrderAt?: string;
  @ApiProperty() createdAt: string;
}
