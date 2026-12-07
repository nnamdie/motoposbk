import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

import { MemberStatus } from '../../auth/enums/member-status.enum';

export class UpdateMemberRequestDto {
  @ApiPropertyOptional({ example: 'Branch Manager' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  position?: string;

  @ApiPropertyOptional({ enum: MemberStatus })
  @IsOptional()
  @IsEnum(MemberStatus)
  status?: MemberStatus;

  @ApiPropertyOptional({
    type: [Number],
    description: 'Replaces the member roles',
  })
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  roleIds?: number[];

  @ApiPropertyOptional({
    type: [String],
    description: 'Replaces the member direct (extra) permissions',
    example: ['reports.view'],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  directPermissions?: string[];
}
