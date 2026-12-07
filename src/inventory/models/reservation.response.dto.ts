import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { ReservationStatus } from '../enums/reservation-status.enum';
import { ReservationType } from '../enums/reservation-type.enum';

export class ReservationResponseDto {
  @ApiProperty() id: number;
  @ApiProperty() itemId: number;
  @ApiProperty() itemName: string;
  @ApiProperty() itemSku: string;
  @ApiProperty() quantity: number;
  @ApiProperty({ description: 'Units already set aside' })
  fulfilledQuantity: number;
  @ApiProperty({ description: 'Units still waiting for stock' })
  remainingQuantity: number;
  @ApiProperty({ enum: ReservationType }) type: ReservationType;
  @ApiProperty({ enum: ReservationStatus }) status: ReservationStatus;
  @ApiPropertyOptional() customerName?: string;
  @ApiPropertyOptional() customerPhone?: string;
  @ApiPropertyOptional() reference?: string;
  @ApiPropertyOptional() orderItemId?: number;
  @ApiPropertyOptional() expectedDate?: string;
  @ApiPropertyOptional() expiryDate?: string;
  @ApiPropertyOptional() fulfilledAt?: string;
  @ApiProperty() createdAt: string;
}
