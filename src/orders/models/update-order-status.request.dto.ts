import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

import { OrderStatus } from '../enums/order-status.enum';

const ALLOWED = [
  OrderStatus.CONFIRMED,
  OrderStatus.PROCESSING,
  OrderStatus.SHIPPED,
  OrderStatus.DELIVERED,
];

export class UpdateOrderStatusRequestDto {
  @ApiProperty({
    enum: ALLOWED,
    description: 'Use the cancel endpoint to cancel an order',
  })
  @IsIn(ALLOWED)
  status!: OrderStatus;

  @ApiPropertyOptional({ example: 'Picked up by customer' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}
