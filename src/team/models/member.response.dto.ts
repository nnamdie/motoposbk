import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { MemberStatus } from '../../auth/enums/member-status.enum';
import { MemberRoleSummaryDto } from './member-role-summary.response.dto';

export class MemberResponseDto {
  @ApiProperty() id: number;
  @ApiProperty() userId: number;
  @ApiProperty() firstName: string;
  @ApiProperty() lastName: string;
  @ApiProperty() phone: string;
  @ApiPropertyOptional() position?: string;
  @ApiProperty({ enum: MemberStatus }) status: MemberStatus;
  @ApiProperty() isOwner: boolean;
  @ApiProperty({ type: [MemberRoleSummaryDto] }) roles: MemberRoleSummaryDto[];
  @ApiProperty({ type: [String] }) directPermissions: string[];
  @ApiProperty({ type: [String] }) effectivePermissions: string[];
  @ApiPropertyOptional() joinedAt?: string;
  @ApiPropertyOptional() lastLoginAt?: string;
}
