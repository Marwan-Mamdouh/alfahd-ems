import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsNotEmpty, IsString, MaxLength, ValidateIf } from 'class-validator';
import { DEVICE_PLATFORMS, type DevicePlatform, type RegisterDeviceTokenDto } from '@alfahd/types';

export const MAX_DEVICE_ID_LENGTH = 128;
export const MAX_FCM_TOKEN_LENGTH = 4096;

export const trimString = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export function parseDeviceId(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_DEVICE_ID_LENGTH) {
    return null;
  }
  return trimmed;
}

export class RegisterDeviceTokenRequestDto implements RegisterDeviceTokenDto {
  @ApiProperty({ example: 'android-pixel-8-001', maxLength: MAX_DEVICE_ID_LENGTH })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_DEVICE_ID_LENGTH)
  deviceId!: string;

  @ApiProperty({ example: 'fcm-registration-token-example', maxLength: MAX_FCM_TOKEN_LENGTH })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_FCM_TOKEN_LENGTH)
  token!: string;

  @ApiPropertyOptional({ enum: DEVICE_PLATFORMS, default: 'ANDROID', example: 'ANDROID' })
  @ValidateIf((_, value) => value !== undefined)
  @IsIn(DEVICE_PLATFORMS)
  platform?: DevicePlatform;
}
