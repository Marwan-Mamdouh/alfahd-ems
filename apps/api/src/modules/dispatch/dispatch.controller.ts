import { Body, Controller, Get, Patch } from '@nestjs/common';
import { Role } from '@alfahd/types';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiExtraModels,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
  getSchemaPath,
} from '@nestjs/swagger';
import { routes } from '../../common/constants/routes.constants.js';
import { Roles } from '../../auth/decorators/roles.decorator.js';
import { CurrentUser } from '../../auth/decorators/current-user.decorator.js';
import type { JwtUser } from '../../auth/strategies/jwt.strategy.js';
import { DispatchService } from './dispatch.service.js';
import { UpdateMorningBatchSettingsDto } from './dto/update-morning-batch-settings.dto.js';
import { MorningBatchSettingsResponseDto } from './dto/morning-batch-settings-response.dto.js';

@ApiTags('dispatch')
@ApiBearerAuth()
@ApiExtraModels(MorningBatchSettingsResponseDto)
@Controller(routes.dispatch.root)
export class DispatchController {
  constructor(private readonly dispatchService: DispatchService) {}

  @Get(routes.dispatch.morningBatchSettings)
  @Roles(Role.ADMIN, Role.CS)
  @ApiOperation({
    summary: 'Get current morning batch dispatch settings',
    description:
      'Returns the persisted dispatch.morning_batch configuration, falling back to provisional defaults.',
  })
  @ApiOkResponse({
    description: 'Current morning batch settings',
    schema: {
      type: 'object',
      required: ['data'],
      properties: { data: { $ref: getSchemaPath(MorningBatchSettingsResponseDto) } },
    },
  })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'Requires Admin or CS role' })
  async getMorningBatchSettings() {
    return this.dispatchService.getMorningBatchSettings();
  }

  @Patch(routes.dispatch.morningBatchSettings)
  @Roles(Role.ADMIN)
  @ApiOperation({
    summary: 'Update morning batch schedule/settings and sync BullMQ scheduler',
    description:
      'Persists updated dispatch.morning_batch settings with an audit entry and idempotently syncs the BullMQ job scheduler.',
  })
  @ApiOkResponse({
    description: 'Updated morning batch settings',
    schema: {
      type: 'object',
      required: ['data'],
      properties: { data: { $ref: getSchemaPath(MorningBatchSettingsResponseDto) } },
    },
  })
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
