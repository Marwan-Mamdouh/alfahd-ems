import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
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
import { Role, type LiveTechnicianLocationDto, type TicketRoutePointDto } from '@alfahd/types';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { routes } from '../common/constants/routes.constants.js';
import { LiveTechnicianLocationResponseDto, TicketRoutePointResponseDto } from './dto/index.js';
import { TrackingService } from './tracking.service.js';

@ApiTags('tracking')
@ApiBearerAuth()
@ApiExtraModels(LiveTechnicianLocationResponseDto, TicketRoutePointResponseDto)
@Controller(routes.tracking.root)
export class TrackingController {
  constructor(private readonly trackingService: TrackingService) {}

  @Get(routes.tracking.live)
  @Roles(Role.ADMIN, Role.CS)
  @ApiOperation({
    summary: 'Get live technician locations snapshot',
    description:
      'Returns the latest recorded location for each technician along with server-computed isCheckedIn (via AttendanceService.isCheckedIn) and isOnline (isCheckedIn && age <= GPS_OFFLINE_THRESHOLD_SEC, default 180s).',
  })
  @ApiOkResponse({
    description: 'Snapshot of live technician locations',
    schema: {
      type: 'object',
      required: ['data'],
      properties: {
        data: {
          type: 'array',
          items: { $ref: getSchemaPath(LiveTechnicianLocationResponseDto) },
        },
      },
    },
  })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'ADMIN or CS role required' })
  getLiveTechnicians(): Promise<LiveTechnicianLocationDto[]> {
    return this.trackingService.getLiveTechnicians();
  }

  @Get(routes.tracking.ticketRoute)
  @Roles(Role.ADMIN, Role.CS)
  @ApiOperation({
    summary: 'Get ordered GPS route history for a ticket',
    description:
      'Validates ticket existence (404 if missing) and returns recorded ticket_routes points ordered ascending by recordedAt.',
  })
  @ApiParam({
    name: 'ticketId',
    description: 'Ticket UUID',
    schema: { type: 'string', format: 'uuid' },
  })
  @ApiOkResponse({
    description: 'Ordered GPS route points for the ticket',
    schema: {
      type: 'object',
      required: ['data'],
      properties: {
        data: {
          type: 'array',
          items: { $ref: getSchemaPath(TicketRoutePointResponseDto) },
        },
      },
    },
  })
  @ApiBadRequestResponse({ description: 'Invalid ticketId UUID' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
  @ApiForbiddenResponse({ description: 'ADMIN or CS role required' })
  @ApiNotFoundResponse({ description: 'Ticket not found' })
  getTicketRoute(
    @Param('ticketId', ParseUUIDPipe) ticketId: string,
  ): Promise<TicketRoutePointDto[]> {
    return this.trackingService.getTicketRoute(ticketId);
  }
}
