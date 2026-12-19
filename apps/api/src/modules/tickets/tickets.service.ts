import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  Role,
  type SendPushJobPayload,
  type TicketDto,
  type TicketPhotoDto,
  type TicketPriority,
  type TicketStatusHistoryDto,
  type TicketType,
} from '@alfahd/types';
import type {
  Customer,
  Ticket,
  TicketPhoto,
  TicketStatusHistory,
} from '../../database/schema/index.js';
import type { JwtUser } from '../../auth/strategies/jwt.strategy.js';
import { NotificationsService } from '../../notifications/notifications.service.js';
import { StorageService } from '../../storage/storage.interface.js';
import { getImageMimeTypeFromBuffer } from '../../common/utils/file.utils.js';
import { RepositoryService } from '../repository/repository.service.js';

const MAX_PHOTO_SIZE_BYTES = 5 * 1024 * 1024;
const ALLOWED_PHOTO_MIMES = new Set(['image/jpeg', 'image/png']);

export interface UploadedPhotoFile {
  buffer: Buffer;
  mimetype: string;
  size: number;
}
import type {
  AssignTicketDto,
  CancelTicketDto,
  CompleteTicketDto,
  CreateTicketDto,
  QueryTicketsDto,
} from './dto/index.js';

/** Resolves the default priority when omitted on creation (`HIGH` for outages/maintenance, `MEDIUM` otherwise). */
export function resolveDefaultPriority(type: TicketType): TicketPriority {
  if (type === 'TECHNICAL_ISSUE' || type === 'MAINTENANCE') {
    return 'HIGH';
  }
  return 'MEDIUM';
}

/** Formats the `TCK-YYYYMMDD-` ticket number prefix using the `Africa/Cairo` calendar date. */
export function formatCairoTicketDatePrefix(date: Date = new Date()): string {
  const formatted = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
  return `TCK-${formatted.replaceAll('-', '')}-`;
}

/** Maps a `ticket_status_history` database row to its API DTO. */
function toStatusHistoryDto(row: TicketStatusHistory): TicketStatusHistoryDto {
  return {
    id: row.id,
    ticketId: row.ticketId,
    fromStatus: row.fromStatus,
    toStatus: row.toStatus,
    changedBy: row.changedBy,
    reason: row.reason,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Maps a `ticket_photos` database row to its API DTO. */
function toPhotoDto(row: TicketPhoto): TicketPhotoDto {
  return {
    id: row.id,
    ticketId: row.ticketId,
    photoUrl: row.photoUrl,
    storageKey: row.storageKey,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    uploadedBy: row.uploadedBy,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Maps a `tickets` database row (plus optional customer, history, and photo extras) to its API DTO. */
function toTicketDto(
  row: Ticket,
  extras?: {
    customer?: Customer | null;
    statusHistory?: TicketStatusHistory[];
    photos?: TicketPhoto[];
  },
): TicketDto {
  return {
    id: row.id,
    ticketNumber: row.ticketNumber,
    customerId: row.customerId,
    ...(extras?.customer !== undefined
      ? {
          customer: extras.customer
            ? {
                id: extras.customer.id,
                name: extras.customer.name,
                phone: extras.customer.phone,
                address: extras.customer.address,
                gpsLat: extras.customer.gpsLat,
                gpsLng: extras.customer.gpsLng,
              }
            : null,
        }
      : {}),
    type: row.type,
    priority: row.priority,
    status: row.status,
    description: row.description,
    assignedTechnicianId: row.assignedTechnicianId,
    assignedRouterId: row.assignedRouterId,
    assignedIpId: row.assignedIpId,
    assignedAt: row.assignedAt ? row.assignedAt.toISOString() : null,
    startedAt: row.startedAt ? row.startedAt.toISOString() : null,
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
    cancellationReason: row.cancellationReason,
    cancelledBy: row.cancelledBy,
    customerRating: row.customerRating,
    ratingFeedback: row.ratingFeedback,
    ratedBy: row.ratedBy,
    ratedAt: row.ratedAt ? row.ratedAt.toISOString() : null,
    createdByUserId: row.createdByUserId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    ...(extras?.statusHistory !== undefined
      ? { statusHistory: extras.statusHistory.map(toStatusHistoryDto) }
      : {}),
    ...(extras?.photos !== undefined ? { photos: extras.photos.map(toPhotoDto) } : {}),
  };
}

@Injectable()
export class TicketsService {
  private readonly logger = new Logger(TicketsService.name);

  constructor(
    private readonly repository: RepositoryService,
    private readonly notifications: NotificationsService,
    private readonly storage: StorageService,
  ) {}

  /** Creates a `PENDING` ticket with a collision-free `TCK-YYYYMMDD-XXXX` number and initial audit entry. */
  async createTicket(dto: CreateTicketDto, currentUser: JwtUser): Promise<TicketDto> {
    const customer = await this.repository.customers.findById(dto.customerId);
    if (!customer) {
      throw new NotFoundException('Customer not found');
    }

    const priority = dto.priority ?? resolveDefaultPriority(dto.type);
    const prefix = formatCairoTicketDatePrefix(new Date());

    const created = await this.repository.transaction(async (tx) => {
      const seq = await this.repository.tickets.getNextTicketSequenceForDatePrefix(prefix, tx);
      const ticketNumber = `${prefix}${String(seq).padStart(4, '0')}`;

      const ticket = await this.repository.tickets.create(
        {
          ticketNumber,
          customerId: dto.customerId,
          type: dto.type,
          priority,
          status: 'PENDING',
          description: dto.description.trim(),
          createdByUserId: currentUser.userId,
        },
        tx,
      );

      await this.repository.tickets.insertStatusHistory(
        {
          ticketId: ticket.id,
          fromStatus: 'PENDING',
          toStatus: 'PENDING',
          changedBy: currentUser.userId,
          reason: 'Ticket created',
        },
        tx,
      );

      return ticket;
    });

    return toTicketDto(created, { customer });
  }

  /** Lists tickets with pagination and filters, automatically scoping `TECHNICIAN` callers to their own tickets. */
  async findAll(
    query: QueryTicketsDto,
    currentUser: JwtUser,
  ): Promise<{ items: TicketDto[]; total: number }> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const offset = (page - 1) * limit;

    const assignedTechnicianId =
      currentUser.role === Role.TECHNICIAN ? currentUser.userId : query.assignedTechnicianId;

    const { items, total } = await this.repository.tickets.findManyWithPagination({
      status: query.status,
      type: query.type,
      priority: query.priority,
      assignedTechnicianId,
      customerId: query.customerId,
      from: query.from ? new Date(query.from) : undefined,
      to: query.to ? new Date(query.to) : undefined,
      search: query.search,
      limit,
      offset,
    });

    return {
      items: items.map((row) => toTicketDto(row)),
      total,
    };
  }

  /** Returns full ticket details, customer stub summary, status history, and photo metadata (with tech ownership check). */
  async findById(id: string, currentUser: JwtUser): Promise<TicketDto> {
    const ticket = await this.repository.tickets.findById(id);
    if (!ticket) {
      throw new NotFoundException('Ticket not found');
    }

    if (
      currentUser.role === Role.TECHNICIAN &&
      ticket.assignedTechnicianId !== currentUser.userId
    ) {
      throw new ForbiddenException('Technicians can only view tickets assigned to them');
    }

    const [customer, statusHistory, photos] = await Promise.all([
      this.repository.customers.findById(ticket.customerId),
      this.repository.tickets.findStatusHistoryByTicketId(ticket.id),
      this.repository.tickets.findPhotosByTicketId(ticket.id),
    ]);

    return toTicketDto(ticket, { customer, statusHistory, photos });
  }

  /** Assigns or reassigns a ticket (including resetting `IN_PROGRESS` to `ASSIGNED`), supersedes open suggestions, and enqueues push notifications. */
  async assign(id: string, dto: AssignTicketDto, currentUser: JwtUser): Promise<TicketDto> {
    const targetUser = await this.repository.users.findById(dto.technicianId);
    if (!targetUser) {
      throw new NotFoundException('Technician not found');
    }
    if (targetUser.role !== Role.TECHNICIAN) {
      throw new BadRequestException('Assigned user must have TECHNICIAN role');
    }
    if (!targetUser.isActive || targetUser.status !== 'ACTIVE') {
      throw new ConflictException('Assigned technician must be ACTIVE');
    }

    const pushJobs: SendPushJobPayload[] = [];

    const updated = await this.repository.transaction(async (tx) => {
      const ticket = await this.repository.tickets.findByIdForUpdate(id, tx);
      if (!ticket) {
        throw new NotFoundException('Ticket not found');
      }

      if (ticket.status === 'COMPLETED' || ticket.status === 'CANCELLED') {
        throw new BadRequestException(`Cannot assign ticket in ${ticket.status} status`);
      }

      const previousTechnicianId = ticket.assignedTechnicianId;
      const isReassign = previousTechnicianId !== null && previousTechnicianId !== dto.technicianId;
      const wasInProgress = ticket.status === 'IN_PROGRESS';

      const result = await this.repository.tickets.updateTicket(
        ticket.id,
        {
          status: 'ASSIGNED',
          assignedTechnicianId: dto.technicianId,
          assignedAt: new Date(),
          ...(wasInProgress ? { startedAt: null } : {}),
        },
        tx,
      );

      if (!result) {
        throw new NotFoundException('Ticket not found');
      }

      await this.repository.tickets.insertStatusHistory(
        {
          ticketId: ticket.id,
          fromStatus: ticket.status,
          toStatus: 'ASSIGNED',
          changedBy: currentUser.userId,
          reason: dto.reason?.trim() || (isReassign ? 'Ticket reassigned' : 'Ticket assigned'),
        },
        tx,
      );

      await this.repository.tickets.supersedeOpenSuggestionsForTicket(ticket.id, tx);

      if (isReassign) {
        pushJobs.push(
          {
            recipientUserId: previousTechnicianId,
            type: 'TICKET_REASSIGNED_OUT',
            title: 'تم إعادة تعيين التذكرة',
            body: `تم نقل التذكرة ${ticket.ticketNumber} إلى فني آخر`,
            data: { ticketId: ticket.id, ticketNumber: ticket.ticketNumber },
          },
          {
            recipientUserId: dto.technicianId,
            type: 'TICKET_REASSIGNED_IN',
            title: 'تم تعيين تذكرة جديدة لك',
            body: `تم تحويل التذكرة ${ticket.ticketNumber} إليك`,
            data: { ticketId: ticket.id, ticketNumber: ticket.ticketNumber },
          },
        );
      } else if (ticket.status === 'PENDING' && ticket.priority === 'URGENT') {
        pushJobs.push({
          recipientUserId: dto.technicianId,
          type: 'URGENT_ASSIGNED',
          title: 'تذكرة عاجلة جديدة',
          body: `تم تعيين التذكرة العاجلة ${ticket.ticketNumber} لك`,
          data: { ticketId: ticket.id, ticketNumber: ticket.ticketNumber },
        });
      }

      return result;
    });

    if (pushJobs.length > 0) {
      await this.enqueuePushSafely(pushJobs);
    }

    return toTicketDto(updated);
  }

  /** Transitions an `ASSIGNED` ticket to `IN_PROGRESS`, sets `startedAt`, and enforces technician ownership. */
  async start(id: string, currentUser: JwtUser): Promise<TicketDto> {
    const updated = await this.repository.transaction(async (tx) => {
      const ticket = await this.repository.tickets.findByIdForUpdate(id, tx);
      if (!ticket) {
        throw new NotFoundException('Ticket not found');
      }

      if (ticket.status !== 'ASSIGNED') {
        throw new BadRequestException(`Cannot start ticket from ${ticket.status} status`);
      }

      if (
        currentUser.role === Role.TECHNICIAN &&
        ticket.assignedTechnicianId !== currentUser.userId
      ) {
        throw new ForbiddenException('Only the assigned technician can start this ticket');
      }

      const result = await this.repository.tickets.updateTicket(
        ticket.id,
        { status: 'IN_PROGRESS', startedAt: new Date() },
        tx,
      );

      if (!result) {
        throw new NotFoundException('Ticket not found');
      }

      await this.repository.tickets.insertStatusHistory(
        {
          ticketId: ticket.id,
          fromStatus: 'ASSIGNED',
          toStatus: 'IN_PROGRESS',
          changedBy: currentUser.userId,
          reason: 'Technician started work',
        },
        tx,
      );

      return result;
    });

    return toTicketDto(updated);
  }

  /** Unassigns an `ASSIGNED` ticket back to `PENDING` and supersedes any open `PROPOSED` suggestions. */
  async unassign(id: string, currentUser: JwtUser): Promise<TicketDto> {
    const updated = await this.repository.transaction(async (tx) => {
      const ticket = await this.repository.tickets.findByIdForUpdate(id, tx);
      if (!ticket) {
        throw new NotFoundException('Ticket not found');
      }

      if (ticket.status !== 'ASSIGNED') {
        throw new BadRequestException(`Cannot unassign ticket from ${ticket.status} status`);
      }

      const result = await this.repository.tickets.updateTicket(
        ticket.id,
        {
          status: 'PENDING',
          assignedTechnicianId: null,
          assignedAt: null,
        },
        tx,
      );

      if (!result) {
        throw new NotFoundException('Ticket not found');
      }

      await this.repository.tickets.insertStatusHistory(
        {
          ticketId: ticket.id,
          fromStatus: 'ASSIGNED',
          toStatus: 'PENDING',
          changedBy: currentUser.userId,
          reason: 'Ticket unassigned',
        },
        tx,
      );

      await this.repository.tickets.supersedeOpenSuggestionsForTicket(ticket.id, tx);

      return result;
    });

    return toTicketDto(updated);
  }

  /** Uploads a validated completion proof photo (JPEG/PNG, max 5 MB) for an `IN_PROGRESS` ticket. */
  async uploadPhoto(
    ticketId: string,
    file: UploadedPhotoFile | undefined,
    currentUser: JwtUser,
  ): Promise<TicketPhotoDto> {
    const ticket = await this.repository.tickets.findById(ticketId);
    if (!ticket) {
      throw new NotFoundException('Ticket not found');
    }

    if (
      currentUser.role === Role.TECHNICIAN &&
      ticket.assignedTechnicianId !== currentUser.userId
    ) {
      throw new ForbiddenException('Only the assigned technician can upload photos');
    }

    if (ticket.status !== 'IN_PROGRESS') {
      throw new BadRequestException('Photos can only be uploaded while ticket is IN_PROGRESS');
    }

    if (!file || !file.buffer || file.buffer.length === 0) {
      throw new BadRequestException('Photo file is required');
    }

    if (file.size > MAX_PHOTO_SIZE_BYTES || file.buffer.length > MAX_PHOTO_SIZE_BYTES) {
      throw new BadRequestException({
        code: 'FILE_TOO_LARGE',
        message: 'Photo exceeds maximum allowed size of 5 MB',
      });
    }

    if (!ALLOWED_PHOTO_MIMES.has(file.mimetype)) {
      throw new BadRequestException('Only JPEG and PNG images are allowed');
    }

    const detectedMime = getImageMimeTypeFromBuffer(file.buffer);
    if (!detectedMime || detectedMime !== file.mimetype) {
      throw new BadRequestException('Invalid image content or mismatched MIME type');
    }

    const upload = await this.storage.uploadFile(
      file.buffer,
      `tickets/${ticketId}/photos`,
      detectedMime,
    );

    try {
      const saved = await this.repository.ticketPhotos.create({
        ticketId: ticket.id,
        photoUrl: upload.url,
        storageKey: upload.publicId,
        mimeType: detectedMime,
        sizeBytes: file.size,
        uploadedBy: currentUser.userId,
      });

      return toPhotoDto(saved);
    } catch (error) {
      await this.storage.deleteFile(upload.publicId).catch((cleanupError: unknown) => {
        this.logger.warn(
          `Failed to clean up orphaned photo ${upload.publicId}: ${
            cleanupError instanceof Error ? cleanupError.message : String(cleanupError)
          }`,
        );
      });
      throw error;
    }
  }

  /** Transitions an `IN_PROGRESS` ticket to `COMPLETED` (shared entry point extended by A3 photo guard and A5 install close). */
  async complete(id: string, dto: CompleteTicketDto, currentUser: JwtUser): Promise<TicketDto> {
    const updated = await this.repository.transaction(async (tx) => {
      const ticket = await this.repository.tickets.findByIdForUpdate(id, tx);
      if (!ticket) {
        throw new NotFoundException('Ticket not found');
      }

      if (ticket.status !== 'IN_PROGRESS') {
        throw new BadRequestException(`Cannot complete ticket from ${ticket.status} status`);
      }

      if (
        currentUser.role === Role.TECHNICIAN &&
        ticket.assignedTechnicianId !== currentUser.userId
      ) {
        throw new ForbiddenException('Only the assigned technician can complete this ticket');
      }

      if (ticket.type === 'INSTALLATION') {
        const photoCount = await this.repository.ticketPhotos.countByTicketId(ticket.id, tx);
        if (photoCount === 0) {
          throw new BadRequestException({
            code: 'PHOTO_REQUIRED_FOR_INSTALLATION',
            message:
              'At least one completion photo is required before completing an INSTALLATION ticket',
          });
        }
      }

      const result = await this.repository.tickets.updateTicket(
        ticket.id,
        {
          status: 'COMPLETED',
          completedAt: new Date(),
        },
        tx,
      );

      if (!result) {
        throw new NotFoundException('Ticket not found');
      }

      await this.repository.tickets.insertStatusHistory(
        {
          ticketId: ticket.id,
          fromStatus: 'IN_PROGRESS',
          toStatus: 'COMPLETED',
          changedBy: currentUser.userId,
          reason: dto.notes?.trim() || 'Ticket completed',
        },
        tx,
      );

      return result;
    });

    return toTicketDto(updated);
  }

  /** Cancels a non-terminal ticket with a mandatory non-blank reason and supersedes any open `PROPOSED` suggestions. */
  async cancel(id: string, dto: CancelTicketDto, currentUser: JwtUser): Promise<TicketDto> {
    const reason = dto.reason.trim();
    if (!reason) {
      throw new BadRequestException('Cancellation reason is required');
    }

    const updated = await this.repository.transaction(async (tx) => {
      const ticket = await this.repository.tickets.findByIdForUpdate(id, tx);
      if (!ticket) {
        throw new NotFoundException('Ticket not found');
      }

      if (ticket.status === 'COMPLETED' || ticket.status === 'CANCELLED') {
        throw new BadRequestException(`Cannot cancel ticket in ${ticket.status} status`);
      }

      const result = await this.repository.tickets.updateTicket(
        ticket.id,
        {
          status: 'CANCELLED',
          cancelledAt: new Date(),
          cancellationReason: reason,
          cancelledBy: currentUser.userId,
        },
        tx,
      );

      if (!result) {
        throw new NotFoundException('Ticket not found');
      }

      await this.repository.tickets.insertStatusHistory(
        {
          ticketId: ticket.id,
          fromStatus: ticket.status,
          toStatus: 'CANCELLED',
          changedBy: currentUser.userId,
          reason,
        },
        tx,
      );

      await this.repository.tickets.supersedeOpenSuggestionsForTicket(ticket.id, tx);

      return result;
    });

    return toTicketDto(updated);
  }

  private async enqueuePushSafely(jobs: SendPushJobPayload[]): Promise<void> {
    try {
      await this.notifications.enqueuePush(jobs);
    } catch (error) {
      this.logger.warn(
        `Failed to enqueue ${jobs.length} push notification(s): ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}
