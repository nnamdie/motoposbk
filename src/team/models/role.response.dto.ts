import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class RoleResponseDto {
  @ApiProperty() id: number;
  @ApiProperty() name: string;
  @ApiPropertyOptional() description?: string;
  @ApiProperty() isActive: boolean;
  @ApiProperty({ description: 'System roles are created automatically' })
  isSystem: boolean;
  @ApiProperty({ type: [String] }) permissions: string[];
  @ApiProperty() memberCount: number;
}
