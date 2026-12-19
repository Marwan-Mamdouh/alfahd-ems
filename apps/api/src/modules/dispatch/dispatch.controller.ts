import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Role } from '@alfahd/types';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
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

  @Post(routes.dispatch.runMorningBatch)
  @Roles(Role.ADMIN, Role.CS)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Manually trigger a morning batch suggestion run (no auto-confirm, no push)',
  })
  @ApiCreatedResponse({ description: 'Draft morning batch with PROPOSED suggestions' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'Requires Admin or CS role' })
  async runMorningBatch(@CurrentUser() user: JwtUser) {
    return this.dispatchService.runMorningBatch(user.userId);
  }

  @Get(routes.dispatch.batches)
  @Roles(Role.ADMIN, Role.CS)
  @ApiOperation({ summary: 'List assignment batches with pagination' })
  @ApiOkResponse({ description: 'Paginated assignment batches' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'Requires Admin or CS role' })
  async listBatches(@Query('page') page?: string, @Query('limit') limit?: string) {
    return this.dispatchService.listBatches(
      page ? Number.parseInt(page, 10) : 1,
      limit ? Number.parseInt(limit, 10) : 20,
    );
  }

  @Get(routes.dispatch.batchId)
  @Roles(Role.ADMIN, Role.CS)
  @ApiOperation({ summary: 'Get a single assignment batch with its suggestions' })
  @ApiParam({ name: 'id', description: 'Batch UUID' })
  @ApiOkResponse({ description: 'Batch details and suggestions' })
  @ApiNotFoundResponse({ description: 'Batch not found' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'Requires Admin or CS role' })
  async getBatchById(@Param('id', ParseUUIDPipe) id: string) {
    return this.dispatchService.getBatchById(id);
  }
}
