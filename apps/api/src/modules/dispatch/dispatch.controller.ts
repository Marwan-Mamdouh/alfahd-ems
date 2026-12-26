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
} from '@nestjs/common';
import { Role } from '@alfahd/types';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiExtraModels,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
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
import { ListAssignmentBatchesQueryDto } from './dto/list-assignment-batches-query.dto.js';
import {
  AssignmentBatchListResponseDto,
  AssignmentBatchResponseDto,
  TechnicianBatchSnapshotResponseDto,
} from './dto/assignment-batch-response.dto.js';

@ApiTags('dispatch')
@ApiBearerAuth()
@ApiExtraModels(
  MorningBatchSettingsResponseDto,
  TechnicianBatchSnapshotResponseDto,
  AssignmentBatchResponseDto,
  AssignmentBatchListResponseDto,
)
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

  @Post(routes.dispatch.runMorningBatch)
  @Roles(Role.ADMIN, Role.CS)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Manually trigger a morning batch suggestion run (no auto-confirm, no push)',
    description:
      'Runs the deterministic 4-rule morning batch engine and stores a DRAFT batch with PROPOSED suggestions without mutating tickets or sending push notifications.',
  })
  @ApiCreatedResponse({
    description: 'Draft morning batch with PROPOSED suggestions',
    schema: {
      type: 'object',
      required: ['data'],
      properties: { data: { $ref: getSchemaPath(AssignmentBatchResponseDto) } },
    },
  })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'Requires Admin or CS role' })
  async runMorningBatch(@CurrentUser() user: JwtUser) {
    return this.dispatchService.runMorningBatch(user.userId);
  }

  @Get(routes.dispatch.batches)
  @Roles(Role.ADMIN, Role.CS)
  @ApiOperation({
    summary: 'List assignment batches with filters and pagination',
    description:
      'Returns paginated assignment batches newest-first, optionally filtered by type, status, and runDate (YYYY-MM-DD).',
  })
  @ApiOkResponse({
    description: 'Paginated assignment batches',
    schema: {
      type: 'object',
      required: ['data'],
      properties: { data: { $ref: getSchemaPath(AssignmentBatchListResponseDto) } },
    },
  })
  @ApiBadRequestResponse({ description: 'Invalid query parameters' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'Requires Admin or CS role' })
  async listBatches(@Query() query: ListAssignmentBatchesQueryDto) {
    return this.dispatchService.listBatches(query);
  }

  @Get(routes.dispatch.batchId)
  @Roles(Role.ADMIN, Role.CS)
  @ApiOperation({
    summary: 'Get a single assignment batch with its suggestions',
    description: 'Returns full assignment batch details including all associated suggestions.',
  })
  @ApiParam({ name: 'id', description: 'Batch UUID', format: 'uuid' })
  @ApiOkResponse({
    description: 'Batch details and suggestions',
    schema: {
      type: 'object',
      required: ['data'],
      properties: { data: { $ref: getSchemaPath(AssignmentBatchResponseDto) } },
    },
  })
  @ApiBadRequestResponse({ description: 'Invalid batch UUID' })
  @ApiNotFoundResponse({ description: 'Batch not found' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'Requires Admin or CS role' })
  async getBatchById(@Param('id', ParseUUIDPipe) id: string) {
    return this.dispatchService.getBatchById(id);
  }
}
