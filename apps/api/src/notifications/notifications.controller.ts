import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Injectable,
  Param,
  type PipeTransform,
  Post,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiExtraModels,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
  getSchemaPath,
} from '@nestjs/swagger';
import { Role, type DeviceTokenDto } from '@alfahd/types';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import type { JwtUser } from '../auth/strategies/jwt.strategy.js';
import { routes } from '../common/constants/routes.constants.js';
import {
  DeviceTokenResponseDto,
  MAX_DEVICE_ID_LENGTH,
  RegisterDeviceTokenRequestDto,
  parseDeviceId,
} from './dto/index.js';
import { NotificationsService } from './notifications.service.js';

@Injectable()
class ParseDeviceIdPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    const parsed = parseDeviceId(value);
    if (!parsed) {
      throw new BadRequestException(
        `deviceId must be between 1 and ${MAX_DEVICE_ID_LENGTH} non-whitespace characters`,
      );
    }
    return parsed;
  }
}

@ApiTags('notifications')
@ApiBearerAuth()
@ApiExtraModels(DeviceTokenResponseDto)
@Controller(routes.notifications.root)
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Post(routes.notifications.deviceTokens)
  @Roles(Role.ADMIN, Role.WAREHOUSE_STAFF, Role.CS, Role.TECHNICIAN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Register or refresh an FCM device token',
    description:
      'Idempotently upserts the FCM registration token for (currentUser.userId, deviceId), setting isActive=true and refreshing lastSeenAt.',
  })
  @ApiOkResponse({
    description: 'Device token registered or refreshed successfully',
    schema: {
      type: 'object',
      required: ['data'],
      properties: { data: { $ref: getSchemaPath(DeviceTokenResponseDto) } },
    },
  })
  @ApiBadRequestResponse({ description: 'Invalid device token registration payload' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'Insufficient role' })
  @ApiNotFoundResponse({ description: 'Authenticated user not found' })
  registerDeviceToken(
    @CurrentUser() currentUser: JwtUser,
    @Body() dto: RegisterDeviceTokenRequestDto,
  ): Promise<DeviceTokenDto> {
    return this.notificationsService.registerDeviceToken(currentUser.userId, dto);
  }

  @Delete(routes.notifications.deviceTokenById)
  @Roles(Role.ADMIN, Role.WAREHOUSE_STAFF, Role.CS, Role.TECHNICIAN)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Soft-deactivate an FCM device token',
    description:
      'Marks the device token for (currentUser.userId, deviceId) as isActive=false without deleting the row. Returns 404 when no matching device token exists for the current user.',
  })
  @ApiParam({
    name: 'deviceId',
    description: 'Client device identifier (1-128 characters)',
    example: 'android-pixel-8-001',
  })
  @ApiNoContentResponse({ description: 'Device token deactivated (or already inactive)' })
  @ApiBadRequestResponse({ description: 'Invalid deviceId parameter' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'Insufficient role' })
  @ApiNotFoundResponse({ description: 'Device token not found for current user' })
  deactivateDeviceToken(
    @CurrentUser() currentUser: JwtUser,
    @Param('deviceId', ParseDeviceIdPipe) deviceId: string,
  ): Promise<void> {
    return this.notificationsService.deactivateDeviceToken(currentUser.userId, deviceId);
  }
}
