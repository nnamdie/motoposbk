import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class VoidInvoiceRequestDto {
  @ApiProperty({ example: 'Customer cancelled before paying' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason!: string;
}
