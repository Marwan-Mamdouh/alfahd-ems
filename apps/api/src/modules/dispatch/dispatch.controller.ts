import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { Role } from '@alfahd/types';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { routes } from '../../common/constants/routes.constants.js';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard.js';
import { Roles } from '../../auth/decorators/roles.decorator.js';
import { CurrentUser } from '../../auth/decorators/current-user.decorator.js';
import type { JwtUser } from '../../auth/strategies/jwt.strategy.js';
import { DispatchService } from './dispatch.service.js';
import { UpdateMorningBatchSettingsDto } from './dto/update-morning-batch-settings.dto.js';

@ApiTags('dispatch')
@ApiBearerAuth()
@Controller(routes.dispatch.root)
@UseGuards(JwtAuthGuard)
export class DispatchController {
  constructor(private readonly dispatchService: DispatchService) {}

  @Get(routes.dispatch.morningBatchSettings)
  @Roles(Role.ADMIN, Role.CS)
  @ApiOperation({ summary: 'Get current morning batch dispatch settings' })
  @ApiOkResponse({ description: 'Current morning batch settings' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'Requires Admin or CS role' })
  async getMorningBatchSettings() {
    return this.dispatchService.getMorningBatchSettings();
  }

  @Patch(routes.dispatch.morningBatchSettings)
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Update morning batch schedule/settings and sync BullMQ scheduler' })
  @ApiOkResponse({ description: 'Updated morning batch settings' })
  @ApiBadRequestResponse({ description: 'Invalid cronTime, weekdays, caps, or missing reason' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'Requires Admin role' })
  async updateMorningBatchSettings(
    @Body() dto: UpdateMorningBatchSettingsDto,
    @CurrentUser() user: JwtUser,
  ) {
    return this.dispatchService.updateMorningBatchSettings(dto, user);
  }
}
