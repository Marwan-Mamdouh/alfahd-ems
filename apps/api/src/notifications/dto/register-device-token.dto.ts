import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsNotEmpty, IsString, MaxLength, ValidateIf } from 'class-validator';
import { DEVICE_PLATFORMS, type DevicePlatform, type RegisterDeviceTokenDto } from '@alfahd/types';

const trimString = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class RegisterDeviceTokenRequestDto implements RegisterDeviceTokenDto {
  @ApiProperty({ example: 'android-pixel-8-001', maxLength: 128 })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  deviceId!: string;

  @ApiProperty({ example: 'fcm-registration-token-example' })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(4096)
  token!: string;

  @ApiPropertyOptional({ enum: DEVICE_PLATFORMS, default: 'ANDROID', example: 'ANDROID' })
  @ValidateIf((_, value) => value !== undefined)
  @IsIn(DEVICE_PLATFORMS)
  platform?: DevicePlatform;
}
