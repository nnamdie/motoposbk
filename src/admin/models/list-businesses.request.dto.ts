import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';

import { BusinessStatus } from '../../business/enums/business-status.enum';
import { PaginatedQueryDto } from '../../common/models/paginated-query.dto';

export class ListBusinessesRequestDto extends PaginatedQueryDto {
  @ApiPropertyOptional({ enum: BusinessStatus })
  @IsOptional()
  @IsEnum(BusinessStatus)
  declare status?: BusinessStatus;
}
