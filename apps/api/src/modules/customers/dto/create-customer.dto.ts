import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsNumber, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import type { CreateCustomerDto as SharedCreateCustomerDto } from '@alfahd/types';

export class CreateCustomerDto implements SharedCreateCustomerDto {
  @ApiProperty({ example: 'Ahmed Hassan', maxLength: 255 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name!: string;

  @ApiProperty({ example: '+201001234567', maxLength: 50 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  phone!: string;

  @ApiProperty({ example: '15 Tahrir St, Cairo', maxLength: 255 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  address!: string;

  @ApiPropertyOptional({ example: 30.0444, minimum: -90, maximum: 90, nullable: true })
  @IsOptional()
  @IsNumber()
  @Min(-90)
  @Max(90)
  gpsLat?: number | null;

  @ApiPropertyOptional({ example: 31.2357, minimum: -180, maximum: 180, nullable: true })
  @IsOptional()
  @IsNumber()
  @Min(-180)
  @Max(180)
  gpsLng?: number | null;
}
