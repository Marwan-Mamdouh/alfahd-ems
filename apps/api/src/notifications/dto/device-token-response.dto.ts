import { ApiProperty } from '@nestjs/swagger';
import { DEVICE_PLATFORMS, type DevicePlatform, type DeviceTokenDto } from '@alfahd/types';

export class DeviceTokenResponseDto implements DeviceTokenDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  userId!: string;

  @ApiProperty({ example: 'android-pixel-8-001', maxLength: 128 })
  deviceId!: string;

  @ApiProperty({ example: 'fcm-registration-token-example' })
  token!: string;

  @ApiProperty({ enum: DEVICE_PLATFORMS, example: 'ANDROID' })
  platform!: DevicePlatform;

  @ApiProperty({ example: true })
  isActive!: boolean;

  @ApiProperty({ format: 'date-time' })
  lastSeenAt!: string;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;
}
