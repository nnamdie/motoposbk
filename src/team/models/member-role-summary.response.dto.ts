import { ApiProperty } from '@nestjs/swagger';

export class MemberRoleSummaryDto {
  @ApiProperty() id: number;
  @ApiProperty() name: string;
}
