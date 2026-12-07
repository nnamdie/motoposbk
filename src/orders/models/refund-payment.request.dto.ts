import { ApiProperty } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsNumber,
  IsPositive,
  IsString,
  MaxLength,
} from 'class-validator';

export class RefundPaymentRequestDto {
  @ApiProperty({ example: 50000, description: 'Amount refunded, in naira' })
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  amount!: number;

  @ApiProperty({ example: 'Order cancelled, cash returned' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason!: string;
}
