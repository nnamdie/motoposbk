import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class ChangeBusinessStatusRequestDto {
  @ApiPropertyOptional({ example: 'KYC documents verified' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
