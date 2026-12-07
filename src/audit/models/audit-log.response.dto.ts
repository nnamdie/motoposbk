import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class AuditLogResponseDto {
  @ApiProperty() id: number;
  @ApiPropertyOptional() actorId?: number;
  @ApiPropertyOptional() actorName?: string;
  @ApiProperty() action: string;
  @ApiProperty() method: string;
  @ApiProperty() path: string;
  @ApiPropertyOptional() resourceType?: string;
  @ApiPropertyOptional() resourceId?: string;
  @ApiProperty() statusCode: number;
  @ApiProperty() success: boolean;
  @ApiPropertyOptional() payload?: Record<string, any>;
  @ApiPropertyOptional() errorMessage?: string;
  @ApiPropertyOptional() ipAddress?: string;
  @ApiPropertyOptional() durationMs?: number;
  @ApiProperty() createdAt: string;
}
