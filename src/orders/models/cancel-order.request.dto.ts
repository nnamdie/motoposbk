import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class CancelOrderRequestDto {
  @ApiProperty({ example: 'Customer changed their mind' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  reason!: string;
}
