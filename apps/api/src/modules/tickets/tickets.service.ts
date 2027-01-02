import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  forwardRef,
} from '@nestjs/common';
import { and, asc, count, desc, eq, gte, ilike, like, lte, or, sql, type SQL } from 'drizzle-orm';
import {
  Role,
  type AllocateTicketIpResponseDto,
  type SendPushJobPayload,
  type TicketDto,
  type TicketPhotoDto,
  type TicketPriority,
  type TicketStatusHistoryDto,
  type TicketType,
} from '@alfahd/types';
import { DRIZZLE, type Db, type DbOrTx } from '../../database/database.module.js';
import {
  assignmentBatches,
  assignmentSuggestions,
  ipAddresses,
  routers,
  ticketPhotos,
  tickets,
  ticketStatusHistory,
  type Ticket,
  type TicketPhoto,
  type TicketStatusHistory,
} from '../../database/schema/index.js';
import type { JwtUser } from '../../auth/strategies/jwt.strategy.js';
import { getLocalWorkDate } from '../../common/services/clock.service.js';
import { CustomersService } from '../customers/customers.service.js';
import { DispatchService } from '../dispatch/dispatch.service.js';
import { NotificationsService } from '../../notifications/notifications.service.js';
import { StorageService } from '../../storage/storage.interface.js';
import { IpService } from '../ip-management/ip.service.js';
import { RoutersService } from '../routers/routers.service.js';
import { getImageMimeTypeFromBuffer } from '../../common/utils/file.utils.js';
import { isEligibleTechnician } from '../../users/user-eligibility.js';
import { UsersService } from '../../users/users.service.js';
import type {
  AssignTicketDto,
  CancelTicketDto,
  CompleteTicketDto,
  CreateTicketDto,
  QueryTicketsDto,
  SubmitTicketRatingDto,
  TicketListResponseDto,
  TicketResponseDto,
} from './dto/index.js';

type DispatchServiceRef = DispatchService;

export const MAX_PHOTO_SIZE_BYTES = 5 * 1024 * 1024;
const ALLOWED_PHOTO_MIMES = new Set(['image/jpeg', 'image/png']);

/** Resolves the default priority when omitted on creation (`HIGH` for outages/maintenance, `MEDIUM` otherwise). */
export function resolveDefaultPriority(type: TicketType): TicketPriority {
  if (type === 'TECHNICAL_ISSUE' || type === 'MAINTENANCE') {
    return 'HIGH';
  }
  return 'MEDIUM';
}

/** Formats the `TCK-YYYYMMDD-` ticket number prefix using the `Africa/Cairo` calendar date. */
export function formatCairoTicketDatePrefix(date: Date = new Date()): string {
  return `TCK-${getLocalWorkDate(date, 'Africa/Cairo').replaceAll('-', '')}-`;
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
    customer?: TicketDto['customer'];
    statusHistory?: TicketStatusHistory[];
    photos?: TicketPhoto[];
    assignedRouterSerial?: string | null;
    assignedIpAddress?: string | null;
  },
): TicketResponseDto {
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
    assignedRouterSerial: extras?.assignedRouterSerial ?? null,
    assignedIpId: row.assignedIpId,
    assignedIpAddress: extras?.assignedIpAddress ?? null,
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
    @Inject(DRIZZLE) private readonly db: Db,
    private readonly notifications: NotificationsService,
    private readonly storage: StorageService,
    private readonly customersService: CustomersService,
    private readonly usersService: UsersService,
    private readonly ipService: IpService,
    private readonly routersService: RoutersService,
    @Optional()
    @Inject(forwardRef(() => DispatchService))
    private readonly dispatchService?: DispatchServiceRef,
  ) {}

  /** Builds a ticket select query with read-only display joins for assigned router serial and IP address. */
  private selectTicketWithAssets(client: DbOrTx = this.db) {
    return client
      .select({
        ticket: tickets,
        assignedRouterSerial: routers.serialNumber,
        assignedIpAddress: ipAddresses.address,
      })
      .from(tickets)
      .leftJoin(routers, eq(tickets.assignedRouterId, routers.id))
      .leftJoin(ipAddresses, eq(tickets.assignedIpId, ipAddresses.id));
  }

  /** Maps a ticket row to `TicketDto`, resolving `assignedRouterSerial` and `assignedIpAddress` when non-null. */
  private async toEnrichedTicketDto(
    row: Ticket,
    extras?: {
      customer?: TicketDto['customer'];
      statusHistory?: TicketStatusHistory[];
      photos?: TicketPhoto[];
    },
  ): Promise<TicketResponseDto> {
    if (row.assignedRouterId === null && row.assignedIpId === null) {
      return toTicketDto(row, extras);
    }

    const [joined] = await this.selectTicketWithAssets().where(eq(tickets.id, row.id)).limit(1);

    return toTicketDto(row, {
      ...extras,
      assignedRouterSerial: joined?.assignedRouterSerial ?? null,
      assignedIpAddress: joined?.assignedIpAddress ?? null,
    });
  }

  /** Returns the next sequential number for tickets sharing the given `TCK-YYYYMMDD-` prefix. */
  private async getNextTicketSequenceForDatePrefix(prefix: string, tx: DbOrTx): Promise<number> {
    const [latest] = await tx
      .select({ ticketNumber: tickets.ticketNumber })
      .from(tickets)
      .where(like(tickets.ticketNumber, `${prefix}%`))
      .orderBy(sql`length(${tickets.ticketNumber}) DESC`, desc(tickets.ticketNumber))
      .limit(1);

    if (!latest) return 1;

    const suffix = latest.ticketNumber.slice(prefix.length);
    const parsed = Number.parseInt(suffix, 10);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed + 1 : 1;
  }

  /** Fetches a ticket by ID with a `FOR UPDATE` row lock or throws `NotFoundException`. */
  private async requireTicketForUpdate(id: string, tx: DbOrTx): Promise<Ticket> {
    const [row] = await tx.select().from(tickets).where(eq(tickets.id, id)).for('update').limit(1);
    if (!row) {
      throw new NotFoundException('Ticket not found');
    }
    return row;
  }

  /** Ensures a `TECHNICIAN` caller only accesses or mutates tickets assigned to them. */
  private assertTechnicianOwnership(ticket: Ticket, currentUser: JwtUser, message: string): void {
    if (
      currentUser.role === Role.TECHNICIAN &&
      ticket.assignedTechnicianId !== currentUser.userId
    ) {
      throw new ForbiddenException(message);
    }
  }

  /** Marks any open `PROPOSED` assignment suggestions for the ticket as `SUPERSEDED` and syncs affected batch statuses. */
  private async supersedeOpenSuggestionsForTicket(ticketId: string, tx: DbOrTx): Promise<void> {
    const superseded = await tx
      .update(assignmentSuggestions)
      .set({ status: 'SUPERSEDED' })
      .where(
        and(
          eq(assignmentSuggestions.ticketId, ticketId),
          eq(assignmentSuggestions.status, 'PROPOSED'),
        ),
      )
      .returning({ batchId: assignmentSuggestions.batchId });

    const affectedBatchIds = [...new Set(superseded.map((row) => row.batchId))];
    for (const batchId of affectedBatchIds) {
      const rows = await tx
        .select({ status: assignmentSuggestions.status })
        .from(assignmentSuggestions)
        .where(eq(assignmentSuggestions.batchId, batchId));

      const hasProposed = rows.some((r) => r.status === 'PROPOSED');
      const hasDecided = rows.some((r) => r.status !== 'PROPOSED');
      const nextStatus =
        !hasProposed && rows.length > 0
          ? 'COMPLETED'
          : hasProposed && hasDecided
            ? 'PARTIAL'
            : hasProposed
              ? 'DRAFT'
              : 'COMPLETED';

      await tx
        .update(assignmentBatches)
        .set({ status: nextStatus, updatedAt: new Date() })
        .where(eq(assignmentBatches.id, batchId));
    }
  }

  /** Creates a `PENDING` ticket with a collision-free `TCK-YYYYMMDD-XXXX` number and initial audit entry. */
  async createTicket(dto: CreateTicketDto, currentUser: JwtUser): Promise<TicketResponseDto> {
    const customer = await this.customersService.findById(dto.customerId);

    const priority = dto.priority ?? resolveDefaultPriority(dto.type);
    const prefix = formatCairoTicketDatePrefix(new Date());

    const created = await this.db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${prefix}, 0))`);
      const seq = await this.getNextTicketSequenceForDatePrefix(prefix, tx);
      const ticketNumber = `${prefix}${String(seq).padStart(4, '0')}`;

      const [ticket] = await tx
        .insert(tickets)
        .values({
          ticketNumber,
          customerId: dto.customerId,
          type: dto.type,
          priority,
          status: 'PENDING',
          description: dto.description,
          createdByUserId: currentUser.userId,
        })
        .returning();

      await tx.insert(ticketStatusHistory).values({
        ticketId: ticket.id,
        fromStatus: 'PENDING',
        toStatus: 'PENDING',
        changedBy: currentUser.userId,
        reason: 'Ticket created',
      });

      return ticket;
    });

    if (this.dispatchService) {
      try {
        await this.dispatchService.suggestForIntradayTicket(
          created.id,
          { gpsLat: customer.gpsLat, gpsLng: customer.gpsLng },
          currentUser.userId,
        );
      } catch (error) {
        this.logger.warn(
          `Failed to generate intraday suggestion for ticket ${created.id}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }

    return toTicketDto(created, { customer });
  }

  /** Lists tickets with pagination and filters, automatically scoping `TECHNICIAN` callers to their own tickets. */
  async findAll(query: QueryTicketsDto, currentUser: JwtUser): Promise<TicketListResponseDto> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const offset = (page - 1) * limit;

    const assignedTechnicianId =
      currentUser.role === Role.TECHNICIAN ? currentUser.userId : query.assignedTechnicianId;

    const conditions: SQL[] = [];
    if (query.status) conditions.push(eq(tickets.status, query.status));
    if (query.type) conditions.push(eq(tickets.type, query.type));
    if (query.priority) conditions.push(eq(tickets.priority, query.priority));
    if (assignedTechnicianId) {
      conditions.push(eq(tickets.assignedTechnicianId, assignedTechnicianId));
    }
    if (query.customerId) conditions.push(eq(tickets.customerId, query.customerId));
    const fromDate = query.from ? new Date(query.from) : undefined;
    const toDate = query.to
      ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(query.to) ? `${query.to}T23:59:59.999Z` : query.to)
      : undefined;
    if (fromDate && toDate && fromDate > toDate) {
      throw new BadRequestException('"from" date must not be later than "to" date');
    }
    if (fromDate) conditions.push(gte(tickets.createdAt, fromDate));
    if (toDate) conditions.push(lte(tickets.createdAt, toDate));
    if (query.search && query.search.trim().length > 0) {
      const escaped = query.search.trim().replace(/[\\%_]/g, '\\$&');
      const pattern = `%${escaped}%`;
      conditions.push(
        or(ilike(tickets.ticketNumber, pattern), ilike(tickets.description, pattern))!,
      );
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const [{ total }] = await this.db.select({ total: count() }).from(tickets).where(whereClause);
    const rows = await this.selectTicketWithAssets()
      .where(whereClause)
      .orderBy(desc(tickets.createdAt))
      .limit(limit)
      .offset(offset);

    return {
      items: rows.map((row) =>
        toTicketDto(row.ticket, {
          assignedRouterSerial: row.assignedRouterSerial,
          assignedIpAddress: row.assignedIpAddress,
        }),
      ),
      total: Number(total),
    };
  }

  /** Returns full ticket details, customer stub summary, status history, and photo metadata (with tech ownership check). */
  async findById(id: string, currentUser: JwtUser): Promise<TicketResponseDto> {
    const [row] = await this.selectTicketWithAssets().where(eq(tickets.id, id)).limit(1);
    if (!row) {
      throw new NotFoundException('Ticket not found');
    }
    const { ticket, assignedRouterSerial, assignedIpAddress } = row;

    this.assertTechnicianOwnership(
      ticket,
      currentUser,
      'Technicians can only view tickets assigned to them',
    );

    const [customer, statusHistory, photos] = await Promise.all([
      this.customersService.findById(ticket.customerId).catch((err: unknown) => {
        if (err instanceof NotFoundException) return null;
        throw err;
      }),
      this.db
        .select()
        .from(ticketStatusHistory)
        .where(eq(ticketStatusHistory.ticketId, ticket.id))
        .orderBy(asc(ticketStatusHistory.createdAt)),
      this.db
        .select()
        .from(ticketPhotos)
        .where(eq(ticketPhotos.ticketId, ticket.id))
        .orderBy(asc(ticketPhotos.createdAt)),
    ]);

    return toTicketDto(ticket, {
      customer,
      statusHistory,
      photos,
      assignedRouterSerial,
      assignedIpAddress,
    });
  }

  /**
   * Executes ticket assignment/reassignment inside an existing transaction without enqueueing pushes.
   * Returns collected push payloads so callers (`TicketsService.assign`, `DispatchService.confirmBatch`, etc.)
   * enqueue BullMQ jobs strictly after the transaction commits.
   */
  async assignInTransaction(
    id: string,
    dto: AssignTicketDto,
    currentUser: JwtUser,
    tx: DbOrTx,
    options?: { supersedeOpenSuggestions?: boolean },
  ): Promise<{
    ticket: Ticket;
    isReassign: boolean;
    previousTechnicianId: string | null;
    pushJobs: SendPushJobPayload[];
  }> {
    const pushJobs: SendPushJobPayload[] = [];
    const ticket = await this.requireTicketForUpdate(id, tx);

    if (ticket.status === 'COMPLETED' || ticket.status === 'CANCELLED') {
      throw new BadRequestException(`Cannot assign ticket in ${ticket.status} status`);
    }

    const targetUser = await this.usersService.ensureActiveTechnician(
      dto.technicianId,
      tx,
      'assign tickets',
    );
    if (!isEligibleTechnician(targetUser, { requireWarehouse: true })) {
      throw new ConflictException(
        `Cannot assign tickets to technician "${targetUser.name}" because no warehouse is assigned`,
      );
    }

    if (ticket.assignedTechnicianId === dto.technicianId) {
      throw new ConflictException('Ticket is already assigned to this technician');
    }

    const previousTechnicianId = ticket.assignedTechnicianId;
    const isReassign = previousTechnicianId !== null && previousTechnicianId !== dto.technicianId;
    const wasInProgress = ticket.status === 'IN_PROGRESS';

    const [result] = await tx
      .update(tickets)
      .set({
        status: 'ASSIGNED',
        assignedTechnicianId: dto.technicianId,
        assignedAt: new Date(),
        ...(wasInProgress ? { startedAt: null } : {}),
        updatedAt: new Date(),
      })
      .where(eq(tickets.id, ticket.id))
      .returning();

    if (!result) {
      throw new NotFoundException('Ticket not found');
    }

    const customReason = dto.reason?.trim();
    const historyReason = isReassign
      ? `Reassigned from ${previousTechnicianId} to ${dto.technicianId}${customReason ? `: ${customReason}` : ''}`
      : customReason || 'Ticket assigned';

    await tx.insert(ticketStatusHistory).values({
      ticketId: ticket.id,
      fromStatus: ticket.status,
      toStatus: 'ASSIGNED',
      changedBy: currentUser.userId,
      reason: historyReason,
    });

    if (options?.supersedeOpenSuggestions !== false) {
      await this.supersedeOpenSuggestionsForTicket(ticket.id, tx);
    }

    if (isReassign) {
      pushJobs.push(
        {
          recipientUserId: previousTechnicianId,
          type: 'TICKET_REASSIGNED_OUT',
          title: 'تم إعادة تعيين التذكرة',
          body: `تم نقل التذكرة ${ticket.ticketNumber} إلى فني آخر`,
          data: {
            type: 'TICKET_REASSIGNED_OUT',
            ticketId: ticket.id,
            ticketNumber: ticket.ticketNumber,
            deepLink: 'alfahd://tickets',
          },
        },
        {
          recipientUserId: dto.technicianId,
          type: 'TICKET_REASSIGNED_IN',
          title: 'تم تعيين تذكرة جديدة لك',
          body: `تم تحويل التذكرة ${ticket.ticketNumber} إليك`,
          data: {
            type: 'TICKET_REASSIGNED_IN',
            ticketId: ticket.id,
            ticketNumber: ticket.ticketNumber,
            deepLink: `alfahd://tickets/${ticket.id}`,
          },
        },
      );
    } else if (ticket.status === 'PENDING' && ticket.priority === 'URGENT') {
      pushJobs.push({
        recipientUserId: dto.technicianId,
        type: 'URGENT_ASSIGNED',
        title: 'تذكرة عاجلة جديدة',
        body: `تم تعيين التذكرة العاجلة ${ticket.ticketNumber} لك`,
        data: {
          type: 'URGENT_ASSIGNED',
          ticketId: ticket.id,
          ticketNumber: ticket.ticketNumber,
          priority: ticket.priority,
          deepLink: `alfahd://tickets/${ticket.id}`,
        },
      });
    }

    return { ticket: result, isReassign, previousTechnicianId, pushJobs };
  }

  /** Assigns or reassigns a ticket (including resetting `IN_PROGRESS` to `ASSIGNED`), supersedes open suggestions, and enqueues push notifications. */
  async assign(id: string, dto: AssignTicketDto, currentUser: JwtUser): Promise<TicketResponseDto> {
    const { ticket: updated, pushJobs } = await this.db.transaction(async (tx) => {
      return this.assignInTransaction(id, dto, currentUser, tx, {
        supersedeOpenSuggestions: true,
      });
    });

    if (pushJobs.length > 0) {
      await this.enqueuePushSafely(pushJobs);
    }

    return this.toEnrichedTicketDto(updated);
  }

  /** Transitions an `ASSIGNED` ticket to `IN_PROGRESS`, sets `startedAt`, and enforces technician ownership. */
  async start(id: string, currentUser: JwtUser): Promise<TicketResponseDto> {
    const updated = await this.db.transaction(async (tx) => {
      const ticket = await this.requireTicketForUpdate(id, tx);

      this.assertTechnicianOwnership(
        ticket,
        currentUser,
        'Only the assigned technician can start this ticket',
      );

      if (ticket.status !== 'ASSIGNED') {
        throw new BadRequestException(`Cannot start ticket from ${ticket.status} status`);
      }

      const [result] = await tx
        .update(tickets)
        .set({ status: 'IN_PROGRESS', startedAt: new Date(), updatedAt: new Date() })
        .where(eq(tickets.id, ticket.id))
        .returning();

      if (!result) {
        throw new NotFoundException('Ticket not found');
      }

      await tx.insert(ticketStatusHistory).values({
        ticketId: ticket.id,
        fromStatus: 'ASSIGNED',
        toStatus: 'IN_PROGRESS',
        changedBy: currentUser.userId,
        reason: 'Technician started work',
      });

      await this.supersedeOpenSuggestionsForTicket(ticket.id, tx);

      return result;
    });

    return this.toEnrichedTicketDto(updated);
  }

  /** Unassigns an `ASSIGNED` ticket back to `PENDING` and supersedes any open `PROPOSED` suggestions. */
  async unassign(id: string, currentUser: JwtUser): Promise<TicketResponseDto> {
    const updated = await this.db.transaction(async (tx) => {
      const ticket = await this.requireTicketForUpdate(id, tx);

      if (ticket.status !== 'ASSIGNED') {
        throw new BadRequestException(`Cannot unassign ticket from ${ticket.status} status`);
      }

      const [result] = await tx
        .update(tickets)
        .set({
          status: 'PENDING',
          assignedTechnicianId: null,
          assignedAt: null,
          updatedAt: new Date(),
        })
        .where(eq(tickets.id, ticket.id))
        .returning();

      if (!result) {
        throw new NotFoundException('Ticket not found');
      }

      await tx.insert(ticketStatusHistory).values({
        ticketId: ticket.id,
        fromStatus: 'ASSIGNED',
        toStatus: 'PENDING',
        changedBy: currentUser.userId,
        reason: 'Ticket unassigned',
      });

      await this.supersedeOpenSuggestionsForTicket(ticket.id, tx);

      return result;
    });

    return this.toEnrichedTicketDto(updated);
  }

  /** Uploads a validated completion proof photo (JPEG/PNG, max 5 MB) for an `IN_PROGRESS` ticket. */
  async uploadPhoto(
    ticketId: string,
    file: Express.Multer.File | undefined,
    currentUser: JwtUser,
  ): Promise<TicketPhotoDto> {
    const [ticket] = await this.db.select().from(tickets).where(eq(tickets.id, ticketId)).limit(1);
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
      const [saved] = await this.db
        .insert(ticketPhotos)
        .values({
          ticketId: ticket.id,
          photoUrl: upload.url,
          storageKey: upload.publicId,
          mimeType: detectedMime,
          sizeBytes: file.buffer.length,
          uploadedBy: currentUser.userId,
        })
        .returning();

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

  /** Counts completion photos attached to a ticket inside the optional transaction. */
  async countByTicketId(ticketId: string, tx: DbOrTx = this.db): Promise<number> {
    const [{ total }] = await tx
      .select({ total: count() })
      .from(ticketPhotos)
      .where(eq(ticketPhotos.ticketId, ticketId));
    return Number(total);
  }

  /** Transitions an `IN_PROGRESS` ticket to `COMPLETED` (shared entry point extended by A3 photo guard and A5 install close). */
  async complete(
    id: string,
    dto: CompleteTicketDto,
    currentUser: JwtUser,
  ): Promise<TicketResponseDto> {
    const updated = await this.db.transaction(async (tx) => {
      const ticket = await this.requireTicketForUpdate(id, tx);

      this.assertTechnicianOwnership(
        ticket,
        currentUser,
        'Only the assigned technician can complete this ticket',
      );

      if (ticket.status !== 'IN_PROGRESS') {
        throw new BadRequestException(`Cannot complete ticket from ${ticket.status} status`);
      }

      if (ticket.type === 'INSTALLATION') {
        const photoCount = await this.countByTicketId(ticket.id, tx);
        if (photoCount === 0) {
          throw new BadRequestException({
            code: 'PHOTO_REQUIRED_FOR_INSTALLATION',
            message:
              'At least one completion photo is required before completing an INSTALLATION ticket',
          });
        }

        if (!dto.routerId) {
          throw new BadRequestException({
            code: 'ROUTER_REQUIRED_FOR_INSTALLATION',
            message: 'routerId is required before completing an INSTALLATION ticket',
          });
        }

        if (!ticket.assignedIpId) {
          throw new BadRequestException({
            code: 'IP_REQUIRED_FOR_INSTALLATION',
            message: 'An allocated IP address is required before completing an INSTALLATION ticket',
          });
        }

        if (!ticket.assignedTechnicianId) {
          throw new BadRequestException({
            code: 'TICKET_NOT_ASSIGNED',
            message: 'Ticket must be assigned to a technician before completing an INSTALLATION',
          });
        }

        await this.routersService.transition(
          dto.routerId,
          {
            status: 'INSTALLED_AT_CUSTOMER',
            reason: `Installed for ticket ${ticket.ticketNumber}`,
            customerId: ticket.customerId,
            expectedTechnicianId: ticket.assignedTechnicianId,
            notes: dto.notes?.trim() || `Ticket ${ticket.ticketNumber}`,
          },
          currentUser.userId,
          tx,
        );

        await this.ipService.bindCustomer(
          ticket.assignedIpId,
          ticket.customerId,
          ticket.ticketNumber,
          currentUser.userId,
          tx,
        );
      }

      const [result] = await tx
        .update(tickets)
        .set({
          status: 'COMPLETED',
          completedAt: new Date(),
          ...(ticket.type === 'INSTALLATION' && dto.routerId
            ? { assignedRouterId: dto.routerId }
            : {}),
          updatedAt: new Date(),
        })
        .where(eq(tickets.id, ticket.id))
        .returning();

      if (!result) {
        throw new NotFoundException('Ticket not found');
      }

      await tx.insert(ticketStatusHistory).values({
        ticketId: ticket.id,
        fromStatus: 'IN_PROGRESS',
        toStatus: 'COMPLETED',
        changedBy: currentUser.userId,
        reason: dto.notes?.trim() || 'Ticket completed',
      });

      await this.supersedeOpenSuggestionsForTicket(ticket.id, tx);

      return result;
    });

    return this.toEnrichedTicketDto(updated);
  }

  /** Allocates a FREE IPv4 address idempotently to an `IN_PROGRESS` `INSTALLATION` ticket for its assigned technician. */
  async allocateIp(id: string, currentUser: JwtUser): Promise<AllocateTicketIpResponseDto> {
    return this.db.transaction(async (tx) => {
      const ticket = await this.requireTicketForUpdate(id, tx);

      if (ticket.type !== 'INSTALLATION') {
        throw new BadRequestException({
          code: 'TICKET_TYPE_NOT_ELIGIBLE',
          message: 'IP allocation is only allowed for INSTALLATION tickets',
        });
      }

      if (ticket.status !== 'IN_PROGRESS') {
        throw new BadRequestException({
          code: 'TICKET_NOT_IN_PROGRESS',
          message: 'IP allocation is only allowed while ticket is IN_PROGRESS',
        });
      }

      if (ticket.assignedTechnicianId !== currentUser.userId) {
        throw new ForbiddenException({
          code: 'FORBIDDEN_TICKET_ACCESS',
          message: 'Only the assigned technician can allocate an IP',
        });
      }

      if (ticket.assignedIpId) {
        const existingIp = await this.ipService.findById(ticket.assignedIpId, tx);
        return {
          ticketId: ticket.id,
          ipAddress: existingIp,
          alreadyAllocated: true,
        };
      }

      const allocation = await this.ipService.allocateForTicket(
        ticket.id,
        ticket.ticketNumber,
        currentUser.userId,
        tx,
      );

      await tx
        .update(tickets)
        .set({ assignedIpId: allocation.ipAddress.id, updatedAt: new Date() })
        .where(eq(tickets.id, ticket.id));

      return allocation;
    });
  }

  /** Cancels a non-terminal ticket with a mandatory non-blank reason, auto-releases any reserved IP, and supersedes any open `PROPOSED` suggestions. */
  async cancel(id: string, dto: CancelTicketDto, currentUser: JwtUser): Promise<TicketResponseDto> {
    const reason = dto.reason.trim();
    if (!reason) {
      throw new BadRequestException('Cancellation reason is required');
    }

    const updated = await this.db.transaction(async (tx) => {
      const ticket = await this.requireTicketForUpdate(id, tx);

      if (ticket.status === 'COMPLETED' || ticket.status === 'CANCELLED') {
        throw new BadRequestException(`Cannot cancel ticket in ${ticket.status} status`);
      }

      let releasedIpAddress: string | null = null;
      if (ticket.assignedIpId) {
        const releasedIp = await this.ipService.release(
          ticket.assignedIpId,
          `Auto-released on cancellation of ${ticket.ticketNumber}: ${reason}`,
          currentUser.userId,
          tx,
        );
        releasedIpAddress = releasedIp.address;
      }

      const [result] = await tx
        .update(tickets)
        .set({
          status: 'CANCELLED',
          cancelledAt: new Date(),
          cancellationReason: reason,
          cancelledBy: currentUser.userId,
          ...(ticket.assignedIpId ? { assignedIpId: null } : {}),
          updatedAt: new Date(),
        })
        .where(eq(tickets.id, ticket.id))
        .returning();

      if (!result) {
        throw new NotFoundException('Ticket not found');
      }

      await tx.insert(ticketStatusHistory).values({
        ticketId: ticket.id,
        fromStatus: ticket.status,
        toStatus: 'CANCELLED',
        changedBy: currentUser.userId,
        reason: releasedIpAddress ? `${reason} (released IP ${releasedIpAddress})` : reason,
      });

      await this.supersedeOpenSuggestionsForTicket(ticket.id, tx);

      return result;
    });

    return this.toEnrichedTicketDto(updated);
  }

  /** Records a CS/Admin customer satisfaction rating (1..5) and optional feedback on a `COMPLETED` ticket. */
  async rate(
    id: string,
    dto: SubmitTicketRatingDto,
    currentUser: JwtUser,
  ): Promise<TicketResponseDto> {
    const updated = await this.db.transaction(async (tx) => {
      const ticket = await this.requireTicketForUpdate(id, tx);

      if (ticket.status !== 'COMPLETED') {
        throw new BadRequestException({
          code: 'TICKET_NOT_COMPLETED',
          message: 'Only COMPLETED tickets can be rated',
        });
      }

      const [result] = await tx
        .update(tickets)
        .set({
          customerRating: dto.rating,
          ratingFeedback: dto.feedback?.trim() || null,
          ratedBy: currentUser.userId,
          ratedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(tickets.id, ticket.id))
        .returning();

      if (!result) {
        throw new NotFoundException('Ticket not found');
      }

      return result;
    });

    return this.toEnrichedTicketDto(updated);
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
