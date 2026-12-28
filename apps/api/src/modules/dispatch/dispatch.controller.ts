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
  ApiConflictResponse,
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
  AssignmentSuggestionResponseDto,
  TechnicianBatchSnapshotResponseDto,
} from './dto/assignment-batch-response.dto.js';
import { ConfirmAssignmentBatchRequestDto } from './dto/confirm-assignment-batch.dto.js';
import { DecideAssignmentSuggestionRequestDto } from './dto/decide-assignment-suggestion.dto.js';
import { RedistributionPreviewResponseDto } from './dto/redistribution-preview-response.dto.js';

@ApiTags('dispatch')
@ApiBearerAuth()
@ApiExtraModels(
  MorningBatchSettingsResponseDto,
  TechnicianBatchSnapshotResponseDto,
  AssignmentSuggestionResponseDto,
  AssignmentBatchResponseDto,
  AssignmentBatchListResponseDto,
  RedistributionPreviewResponseDto,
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

  @Post(routes.dispatch.confirmBatch)
  @Roles(Role.ADMIN, Role.CS)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Confirm, override, or reject suggestions in an assignment batch',
    description:
      'Applies per-suggestion decisions atomically inside a DB transaction and enqueues BullMQ push notifications strictly after commit.',
  })
  @ApiParam({ name: 'id', description: 'Batch UUID', format: 'uuid' })
  @ApiOkResponse({
    description: 'Updated batch with resolved suggestion decisions',
    schema: {
      type: 'object',
      required: ['data'],
      properties: { data: { $ref: getSchemaPath(AssignmentBatchResponseDto) } },
    },
  })
  @ApiBadRequestResponse({
    description: 'Invalid payload, duplicate suggestionId, or missing overrideReason',
  })
  @ApiNotFoundResponse({ description: 'Batch or suggestion not found' })
  @ApiConflictResponse({ description: 'Suggestion already decided or technician ineligible' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'Requires Admin or CS role' })
  async confirmBatch(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ConfirmAssignmentBatchRequestDto,
    @CurrentUser() user: JwtUser,
  ) {
    return this.dispatchService.confirmBatch(id, dto, user);
  }

  @Post(routes.dispatch.decideSuggestion)
  @Roles(Role.ADMIN, Role.CS)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Confirm, override, or reject a single assignment suggestion',
    description:
      'Applies a decision to one PROPOSED suggestion (morning, intraday, or redistribution) and enqueues push notifications strictly after commit.',
  })
  @ApiParam({ name: 'id', description: 'Suggestion UUID', format: 'uuid' })
  @ApiOkResponse({
    description: 'Updated assignment suggestion',
    schema: {
      type: 'object',
      required: ['data'],
      properties: { data: { $ref: getSchemaPath(AssignmentSuggestionResponseDto) } },
    },
  })
  @ApiBadRequestResponse({ description: 'Invalid decision payload or missing overrideReason' })
  @ApiNotFoundResponse({ description: 'Suggestion not found' })
  @ApiConflictResponse({ description: 'Suggestion already decided or technician ineligible' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'Requires Admin or CS role' })
  async decideSuggestion(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DecideAssignmentSuggestionRequestDto,
    @CurrentUser() user: JwtUser,
  ) {
    return this.dispatchService.decideSuggestion(id, dto, user);
  }

  @Post(routes.dispatch.redistributePreview)
  @Roles(Role.ADMIN, Role.CS)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Preview bulk redistribution for a technician’s open tickets',
    description:
      'Creates a REDISTRIBUTION draft batch proposing checked-in eligible replacements for ASSIGNED/IN_PROGRESS tickets without mutating tickets or sending notifications.',
  })
  @ApiParam({ name: 'technicianId', description: 'Source technician UUID', format: 'uuid' })
  @ApiCreatedResponse({
    description: 'Draft redistribution batch preview',
    schema: {
      type: 'object',
      required: ['data'],
      properties: { data: { $ref: getSchemaPath(RedistributionPreviewResponseDto) } },
    },
  })
  @ApiBadRequestResponse({ description: 'Invalid technician UUID or user is not a technician' })
  @ApiNotFoundResponse({ description: 'Technician not found' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'Requires Admin or CS role' })
  async previewRedistribution(
    @Param('technicianId', ParseUUIDPipe) technicianId: string,
    @CurrentUser() user: JwtUser,
  ) {
    return this.dispatchService.previewRedistribution(technicianId, user);
  }
}
