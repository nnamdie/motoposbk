import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class RemoveItemImageRequestDto {
  @ApiProperty({
    example: 'https://cdn.example.com/ABC123/items/photo.jpg',
    description: 'One of the URLs in the item "images" list',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(2048)
  url!: string;
}
