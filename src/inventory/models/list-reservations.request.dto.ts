import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional } from 'class-validator';

import { PaginatedQueryDto } from '../../common/models/paginated-query.dto';
import { ReservationStatus } from '../enums/reservation-status.enum';

export class ListReservationsRequestDto extends PaginatedQueryDto {
  @ApiPropertyOptional({ enum: ReservationStatus })
  @IsOptional()
  @IsEnum(ReservationStatus)
  declare status?: ReservationStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  itemId?: number;
}
