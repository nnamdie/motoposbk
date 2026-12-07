import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class PermissionResponseDto {
  @ApiProperty({ example: 'orders.create' }) key: string;
  @ApiProperty({ example: 'Create orders' }) name: string;
  @ApiProperty({ example: 'orders' }) category: string;
  @ApiPropertyOptional() description?: string;
}
