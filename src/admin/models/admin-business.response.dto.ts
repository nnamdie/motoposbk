import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { BusinessStatus } from '../../business/enums/business-status.enum';

export class AdminBusinessResponseDto {
  @ApiProperty() id: number;
  @ApiProperty({ example: 'AB12CD' }) ggId: string;
  @ApiProperty() name: string;
  @ApiProperty() phone: string;
  @ApiPropertyOptional() industry?: string;
  @ApiProperty({ enum: BusinessStatus }) status: BusinessStatus;
  @ApiPropertyOptional() ownerName?: string;
  @ApiPropertyOptional() ownerPhone?: string;
  @ApiPropertyOptional() approvedAt?: string;
  @ApiPropertyOptional() statusReason?: string;
  @ApiProperty() createdAt: string;
}
