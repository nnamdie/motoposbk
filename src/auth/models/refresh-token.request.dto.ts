import { ApiProperty } from '@nestjs/swagger';
import { IsJWT, IsNotEmpty } from 'class-validator';

export class RefreshTokenRequestDto {
  @ApiProperty({ description: 'Refresh token issued at login' })
  @IsNotEmpty()
  @IsJWT()
  refreshToken!: string;
}
