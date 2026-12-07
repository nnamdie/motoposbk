import { ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';

import { ItemStatus } from '../enums/item-status.enum';
import { CreateItemRequestDto } from './create-item.request.dto';

/**
 * Everything on an item except its SKU, attributes and stock level can be
 * edited. Stock changes go through stock entries so they stay auditable.
 */
export class UpdateItemRequestDto extends PartialType(
  OmitType(CreateItemRequestDto, ['attributes'] as const),
) {
  @ApiPropertyOptional({ enum: ItemStatus })
  @IsOptional()
  @IsEnum(ItemStatus)
  status?: ItemStatus;
}
