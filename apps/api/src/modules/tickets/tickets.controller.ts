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
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Role } from '@alfahd/types';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConflictResponse,
  ApiConsumes,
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
import { MAX_PHOTO_SIZE_BYTES, TicketsService } from './tickets.service.js';
import { routes } from '../../common/constants/routes.constants.js';
import {
  AllocateTicketIpResponseSwaggerDto,
  AssignTicketDto,
  CancelTicketDto,
  CompleteTicketDto,
  CreateTicketDto,
  QueryTicketsDto,
  SubmitTicketRatingDto,
  TicketListResponseDto,
  TicketPhotoResponseDto,
  TicketResponseDto,
} from './dto/index.js';
import { Roles } from '../../auth/decorators/roles.decorator.js';
import { CurrentUser } from '../../auth/decorators/current-user.decorator.js';
import type { JwtUser } from '../../auth/strategies/jwt.strategy.js';

@ApiTags('tickets')
@ApiBearerAuth()
@ApiExtraModels(TicketResponseDto, TicketListResponseDto, TicketPhotoResponseDto)
@Controller(routes.tickets.root)
export class TicketsController {
  constructor(private readonly ticketsService: TicketsService) {}

  @Post()
  @Roles(Role.ADMIN, Role.CS)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Create a new service ticket',
    description:
      'Creates a PENDING ticket with a collision-free Cairo-dated ticket number and initial status history entry.',
  })
  @ApiCreatedResponse({
    description: 'Ticket created in PENDING status',
    schema: {
      type: 'object',
      required: ['data'],
      properties: { data: { $ref: getSchemaPath(TicketResponseDto) } },
    },
  })
  @ApiBadRequestResponse({ description: 'Validation failed' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'Requires Admin or CS role' })
  @ApiNotFoundResponse({ description: 'Customer not found' })
  async create(
    @Body() dto: CreateTicketDto,
    @CurrentUser() user: JwtUser,
  ): Promise<TicketResponseDto> {
    return this.ticketsService.createTicket(dto, user);
  }

  @Get()
  @Roles(Role.ADMIN, Role.CS, Role.TECHNICIAN)
  @ApiOperation({
    summary: 'List tickets with composable filters and pagination',
    description:
      'Returns paginated tickets filtered by status, type, priority, date range, and search. Automatically scoped to assigned tickets for TECHNICIAN.',
  })
  @ApiOkResponse({
    description: 'Paginated tickets list (auto-scoped for TECHNICIAN)',
    schema: {
      type: 'object',
      required: ['data'],
      properties: { data: { $ref: getSchemaPath(TicketListResponseDto) } },
    },
  })
  @ApiBadRequestResponse({ description: 'Invalid query parameters' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'Requires Admin, CS, or Technician role' })
  async findAll(
    @Query() query: QueryTicketsDto,
    @CurrentUser() user: JwtUser,
  ): Promise<TicketListResponseDto> {
    return this.ticketsService.findAll(query, user);
  }

  @Get(routes.tickets.id)
  @Roles(Role.ADMIN, Role.CS, Role.TECHNICIAN)
  @ApiOperation({
    summary: 'Get ticket details, customer stub summary, history, and photo metadata',
    description:
      'Returns full ticket details including customer stub, status history, and photo metadata. Technicians can only access assigned tickets.',
  })
  @ApiParam({ name: 'id', description: 'Ticket UUID' })
  @ApiOkResponse({
    description: 'Ticket details',
    schema: {
      type: 'object',
      required: ['data'],
      properties: { data: { $ref: getSchemaPath(TicketResponseDto) } },
    },
  })
  @ApiBadRequestResponse({ description: 'Invalid ticket UUID' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'Technicians can only view assigned tickets' })
  @ApiNotFoundResponse({ description: 'Ticket not found' })
  async findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: JwtUser,
  ): Promise<TicketResponseDto> {
    return this.ticketsService.findById(id, user);
  }

  @Post(routes.tickets.assign)
  @Roles(Role.ADMIN, Role.CS)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Manually assign or reassign a ticket (including from IN_PROGRESS)',
    description:
      'Assigns or reassigns a ticket to an eligible ACTIVE technician with an assigned warehouse. Rejects assigning to the already-assigned technician.',
  })
  @ApiParam({ name: 'id', description: 'Ticket UUID' })
  @ApiOkResponse({
    description: 'Ticket assigned',
    schema: {
      type: 'object',
      required: ['data'],
      properties: { data: { $ref: getSchemaPath(TicketResponseDto) } },
    },
  })
  @ApiBadRequestResponse({ description: 'Invalid transition or non-TECHNICIAN target' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiConflictResponse({
    description:
      'Target technician is not ACTIVE, is missing assignedWarehouseId, or ticket is already assigned to that technician',
  })
  @ApiForbiddenResponse({ description: 'Requires Admin or CS role' })
  @ApiNotFoundResponse({ description: 'Ticket or technician not found' })
  async assign(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AssignTicketDto,
    @CurrentUser() user: JwtUser,
  ): Promise<TicketResponseDto> {
    return this.ticketsService.assign(id, dto, user);
  }

  @Post(routes.tickets.start)
  @Roles(Role.TECHNICIAN, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Start work on an assigned ticket (ASSIGNED -> IN_PROGRESS)',
    description: 'Transitions an ASSIGNED ticket to IN_PROGRESS and records startedAt.',
  })
  @ApiParam({ name: 'id', description: 'Ticket UUID' })
  @ApiOkResponse({
    description: 'Ticket started',
    schema: {
      type: 'object',
      required: ['data'],
      properties: { data: { $ref: getSchemaPath(TicketResponseDto) } },
    },
  })
  @ApiBadRequestResponse({ description: 'Invalid transition' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'Only assigned technician can start ticket' })
  @ApiNotFoundResponse({ description: 'Ticket not found' })
  async start(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: JwtUser,
  ): Promise<TicketResponseDto> {
    return this.ticketsService.start(id, user);
  }

  @Post(routes.tickets.unassign)
  @Roles(Role.ADMIN, Role.CS)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Unassign a ticket back to PENDING (ASSIGNED -> PENDING)',
    description:
      'Clears the assigned technician, returns the ticket to PENDING, and supersedes open PROPOSED suggestions.',
  })
  @ApiParam({ name: 'id', description: 'Ticket UUID' })
  @ApiOkResponse({
    description: 'Ticket unassigned',
    schema: {
      type: 'object',
      required: ['data'],
      properties: { data: { $ref: getSchemaPath(TicketResponseDto) } },
    },
  })
  @ApiBadRequestResponse({ description: 'Invalid transition' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'Requires Admin or CS role' })
  @ApiNotFoundResponse({ description: 'Ticket not found' })
  async unassign(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: JwtUser,
  ): Promise<TicketResponseDto> {
    return this.ticketsService.unassign(id, user);
  }

  @Post(routes.tickets.photos)
  @Roles(Role.TECHNICIAN, Role.ADMIN)
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_PHOTO_SIZE_BYTES } }))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: 'JPEG or PNG completion photo (max 5 MB)',
        },
      },
    },
  })
  @ApiOperation({
    summary: 'Upload a completion proof photo for an IN_PROGRESS ticket',
    description:
      'Accepts multipart JPEG/PNG up to 5 MB while the ticket is IN_PROGRESS; assigned technician or Admin only.',
  })
  @ApiParam({ name: 'id', description: 'Ticket UUID' })
  @ApiCreatedResponse({
    description: 'Photo uploaded and recorded',
    schema: {
      type: 'object',
      required: ['data'],
      properties: { data: { $ref: getSchemaPath(TicketPhotoResponseDto) } },
    },
  })
  @ApiBadRequestResponse({
    description: 'Invalid status, missing file, >5 MB (FILE_TOO_LARGE), or invalid JPEG/PNG',
  })
  @ApiUnauthorizedResponse({ description: 'Unauthorized' })
  @ApiForbiddenResponse({ description: 'Only the assigned technician or Admin can upload photos' })
  @ApiNotFoundResponse({ description: 'Ticket not found' })
  async uploadPhoto(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: JwtUser,
  ) {
    return this.ticketsService.uploadPhoto(id, file, user);
  }

  @Post(routes.tickets.allocateIp)
  @Roles(Role.TECHNICIAN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Allocate a FREE IPv4 address idempotently to an IN_PROGRESS INSTALLATION ticket',
  })
  @ApiParam({ name: 'id', description: 'Ticket UUID' })
  @ApiOkResponse({
    type: AllocateTicketIpResponseSwaggerDto,
    description: 'IP allocated (or already allocated idempotently)',
  })
  @ApiBadRequestResponse({
    description: 'Ticket is not INSTALLATION or not IN_PROGRESS',
  })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({
    description: 'Only the assigned technician can allocate an IP (FORBIDDEN_TICKET_ACCESS)',
  })
  @ApiConflictResponse({ description: 'No FREE non-archived IP available (IP_POOL_EXHAUSTED)' })
  @ApiNotFoundResponse({ description: 'Ticket not found' })
  async allocateIp(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: JwtUser) {
    return this.ticketsService.allocateIp(id, user);
  }

  @Post(routes.tickets.complete)
  @Roles(Role.TECHNICIAN, Role.ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Complete an IN_PROGRESS ticket',
    description:
      'Transitions an IN_PROGRESS ticket to COMPLETED. For INSTALLATION tickets, atomically requires >= 1 photo, routerId, and an allocated RESERVED IP, transitions the router to INSTALLED_AT_CUSTOMER, and binds the customer to the IP in one transaction.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'Ticket UUID' })
  @ApiOkResponse({
    description: 'Ticket completed',
    schema: {
      type: 'object',
      required: ['data'],
      properties: { data: { $ref: getSchemaPath(TicketResponseDto) } },
    },
  })
  @ApiBadRequestResponse({
    description:
      'Invalid transition, missing completion photo (PHOTO_REQUIRED_FOR_INSTALLATION), missing routerId (ROUTER_REQUIRED_FOR_INSTALLATION), or missing allocated IP (IP_REQUIRED_FOR_INSTALLATION)',
  })
  @ApiConflictResponse({
    description:
      'Router not SERVICEABLE, custody mismatch (ROUTER_CUSTODY_MISMATCH), or IP not RESERVED (IP_NOT_RESERVED)',
  })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'Only assigned technician can complete ticket' })
  @ApiNotFoundResponse({ description: 'Ticket, router, customer, or IP not found' })
  async complete(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CompleteTicketDto,
    @CurrentUser() user: JwtUser,
  ): Promise<TicketResponseDto> {
    return this.ticketsService.complete(id, dto, user);
  }

  @Post(routes.tickets.rating)
  @Roles(Role.ADMIN, Role.CS)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Submit a customer satisfaction rating for a COMPLETED ticket',
    description:
      'Records an integer rating from 1 to 5 and optional feedback on a COMPLETED ticket. Technicians are forbidden.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'Ticket UUID' })
  @ApiOkResponse({
    description: 'Rating recorded',
    schema: {
      type: 'object',
      required: ['data'],
      properties: { data: { $ref: getSchemaPath(TicketResponseDto) } },
    },
  })
  @ApiBadRequestResponse({
    description: 'Invalid rating value or ticket is not COMPLETED (TICKET_NOT_COMPLETED)',
  })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'Requires Admin or CS role' })
  @ApiNotFoundResponse({ description: 'Ticket not found' })
  async rate(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SubmitTicketRatingDto,
    @CurrentUser() user: JwtUser,
  ): Promise<TicketResponseDto> {
    return this.ticketsService.rate(id, dto, user);
  }

  @Post(routes.tickets.cancel)
  @Roles(Role.ADMIN, Role.CS)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Cancel a non-terminal ticket with a mandatory reason',
    description:
      'Cancels a PENDING, ASSIGNED, or IN_PROGRESS ticket with a non-blank reason and supersedes open PROPOSED suggestions.',
  })
  @ApiParam({ name: 'id', description: 'Ticket UUID' })
  @ApiOkResponse({
    description: 'Ticket cancelled',
    schema: {
      type: 'object',
      required: ['data'],
      properties: { data: { $ref: getSchemaPath(TicketResponseDto) } },
    },
  })
  @ApiBadRequestResponse({ description: 'Invalid transition or blank reason' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'Requires Admin or CS role' })
  @ApiNotFoundResponse({ description: 'Ticket not found' })
  async cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelTicketDto,
    @CurrentUser() user: JwtUser,
  ): Promise<TicketResponseDto> {
    return this.ticketsService.cancel(id, dto, user);
  }
}
