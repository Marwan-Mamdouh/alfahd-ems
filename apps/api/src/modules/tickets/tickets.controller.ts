import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Role } from '@alfahd/types';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiConsumes,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { TicketsService, type UploadedPhotoFile } from './tickets.service.js';
import { routes } from '../../common/constants/routes.constants.js';
import {
  AssignTicketDto,
  CancelTicketDto,
  CompleteTicketDto,
  CreateTicketDto,
  QueryTicketsDto,
} from './dto/index.js';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard.js';
import { Roles } from '../../auth/decorators/roles.decorator.js';
import { CurrentUser } from '../../auth/decorators/current-user.decorator.js';
import type { JwtUser } from '../../auth/strategies/jwt.strategy.js';

@ApiTags('tickets')
@ApiBearerAuth()
@Controller(routes.tickets.root)
@UseGuards(JwtAuthGuard)
export class TicketsController {
  constructor(private readonly ticketsService: TicketsService) {}

  @Post()
  @Roles(Role.ADMIN, Role.CS)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a new service ticket' })
  @ApiCreatedResponse({ description: 'Ticket created in PENDING status' })
  @ApiBadRequestResponse({ description: 'Validation failed' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'Requires Admin or CS role' })
  @ApiNotFoundResponse({ description: 'Customer not found' })
  async create(@Body() dto: CreateTicketDto, @CurrentUser() user: JwtUser) {
    return this.ticketsService.createTicket(dto, user);
  }

  @Get()
  @Roles(Role.ADMIN, Role.CS, Role.TECHNICIAN)
  @ApiOperation({ summary: 'List tickets with composable filters and pagination' })
  @ApiOkResponse({ description: 'Paginated tickets list (auto-scoped for TECHNICIAN)' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'Requires Admin, CS, or Technician role' })
  async findAll(@Query() query: QueryTicketsDto, @CurrentUser() user: JwtUser) {
    return this.ticketsService.findAll(query, user);
  }

  @Get(routes.tickets.id)
  @Roles(Role.ADMIN, Role.CS, Role.TECHNICIAN)
  @ApiOperation({
    summary: 'Get ticket details, customer stub summary, history, and photo metadata',
  })
  @ApiParam({ name: 'id', description: 'Ticket UUID' })
  @ApiOkResponse({ description: 'Ticket details' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'Technicians can only view assigned tickets' })
  @ApiNotFoundResponse({ description: 'Ticket not found' })
  async findOne(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: JwtUser) {
    return this.ticketsService.findById(id, user);
  }

  @Post(routes.tickets.assign)
  @Roles(Role.ADMIN, Role.CS)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Manually assign or reassign a ticket (including from IN_PROGRESS)' })
  @ApiParam({ name: 'id', description: 'Ticket UUID' })
  @ApiOkResponse({ description: 'Ticket assigned' })
  @ApiBadRequestResponse({ description: 'Invalid transition or non-TECHNICIAN target' })
  @ApiConflictResponse({ description: 'Target technician is not ACTIVE' })
  @ApiForbiddenResponse({ description: 'Requires Admin or CS role' })
  @ApiNotFoundResponse({ description: 'Ticket or technician not found' })
  async assign(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AssignTicketDto,
    @CurrentUser() user: JwtUser,
  ) {
    return this.ticketsService.assign(id, dto, user);
  }

  @Post(routes.tickets.start)
  @Roles(Role.TECHNICIAN, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Start work on an assigned ticket (ASSIGNED -> IN_PROGRESS)' })
  @ApiParam({ name: 'id', description: 'Ticket UUID' })
  @ApiOkResponse({ description: 'Ticket started' })
  @ApiBadRequestResponse({ description: 'Invalid transition' })
  @ApiForbiddenResponse({ description: 'Only assigned technician can start ticket' })
  @ApiNotFoundResponse({ description: 'Ticket not found' })
  async start(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: JwtUser) {
    return this.ticketsService.start(id, user);
  }

  @Post(routes.tickets.unassign)
  @Roles(Role.ADMIN, Role.CS)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Unassign a ticket back to PENDING (ASSIGNED -> PENDING)' })
  @ApiParam({ name: 'id', description: 'Ticket UUID' })
  @ApiOkResponse({ description: 'Ticket unassigned' })
  @ApiBadRequestResponse({ description: 'Invalid transition' })
  @ApiForbiddenResponse({ description: 'Requires Admin or CS role' })
  @ApiNotFoundResponse({ description: 'Ticket not found' })
  async unassign(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: JwtUser) {
    return this.ticketsService.unassign(id, user);
  }

  @Post(routes.tickets.photos)
  @Roles(Role.TECHNICIAN, Role.ADMIN)
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload a completion proof photo for an IN_PROGRESS ticket' })
  @ApiParam({ name: 'id', description: 'Ticket UUID' })
  @ApiCreatedResponse({ description: 'Photo uploaded and recorded' })
  @ApiBadRequestResponse({
    description: 'Invalid status, missing file, >5 MB (FILE_TOO_LARGE), or invalid JPEG/PNG',
  })
  @ApiForbiddenResponse({ description: 'Only the assigned technician or Admin can upload photos' })
  @ApiNotFoundResponse({ description: 'Ticket not found' })
  async uploadPhoto(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: UploadedPhotoFile | undefined,
    @CurrentUser() user: JwtUser,
  ) {
    return this.ticketsService.uploadPhoto(id, file, user);
  }

  @Post(routes.tickets.complete)
  @Roles(Role.TECHNICIAN, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Complete an IN_PROGRESS ticket' })
  @ApiParam({ name: 'id', description: 'Ticket UUID' })
  @ApiOkResponse({ description: 'Ticket completed' })
  @ApiBadRequestResponse({ description: 'Invalid transition' })
  @ApiForbiddenResponse({ description: 'Only assigned technician can complete ticket' })
  @ApiNotFoundResponse({ description: 'Ticket not found' })
  async complete(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CompleteTicketDto,
    @CurrentUser() user: JwtUser,
  ) {
    return this.ticketsService.complete(id, dto, user);
  }

  @Post(routes.tickets.cancel)
  @Roles(Role.ADMIN, Role.CS)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel a non-terminal ticket with a mandatory reason' })
  @ApiParam({ name: 'id', description: 'Ticket UUID' })
  @ApiOkResponse({ description: 'Ticket cancelled' })
  @ApiBadRequestResponse({ description: 'Invalid transition or blank reason' })
  @ApiForbiddenResponse({ description: 'Requires Admin or CS role' })
  @ApiNotFoundResponse({ description: 'Ticket not found' })
  async cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelTicketDto,
    @CurrentUser() user: JwtUser,
  ) {
    return this.ticketsService.cancel(id, dto, user);
  }
}
