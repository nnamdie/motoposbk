import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional } from 'class-validator';

import { PaginatedQueryDto } from '../../common/models/paginated-query.dto';
import { InvoiceStatus } from '../enums/invoice-status.enum';

export class ListInvoicesRequestDto extends PaginatedQueryDto {
  @ApiPropertyOptional({ enum: InvoiceStatus })
  @IsOptional()
  @IsEnum(InvoiceStatus)
  declare status?: InvoiceStatus;

  @ApiPropertyOptional({ example: 12 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  customerId?: number;
}
