import { Inject, Injectable } from '@nestjs/common';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { and, asc, count, desc, eq, gte, ilike, lte, or, type SQL } from 'drizzle-orm';
import type { TicketPriority, TicketStatus, TicketType } from '@alfahd/types';
import * as schema from '../../../database/schema/index.js';
import {
  tickets,
  type NewTicket,
  type NewTicketStatusHistory,
  type Ticket,
  type TicketPhoto,
  type TicketStatusHistory,
} from '../../../database/schema/index.js';
import { DRIZZLE } from '../../../database/database.module.js';
import { BaseRepository } from './base.repository.js';

export interface QueryTicketsParams {
  status?: TicketStatus;
  type?: TicketType;
  priority?: TicketPriority;
  assignedTechnicianId?: string;
  customerId?: string;
  from?: Date;
  to?: Date;
  search?: string;
  limit: number;
  offset: number;
}

export interface UpdateTicketData {
  priority?: TicketPriority;
  status?: TicketStatus;
  description?: string;
  assignedTechnicianId?: string | null;
  assignedRouterId?: string | null;
  assignedIpId?: string | null;
  assignedAt?: Date | null;
  startedAt?: Date | null;
  completedAt?: Date | null;
  cancelledAt?: Date | null;
  cancellationReason?: string | null;
  cancelledBy?: string | null;
}

@Injectable()
export class TicketsRepository extends BaseRepository<
  Ticket,
  NewTicket,
  typeof tickets,
  typeof schema
> {
  constructor(@Inject(DRIZZLE) protected override readonly db: NodePgDatabase<typeof schema>) {
    super(db, tickets);
  }

  /** Returns the caller-supplied transaction client when present, otherwise the default database handle. */
  private getClient(tx?: NodePgDatabase<typeof schema>): NodePgDatabase<typeof schema> {
    return tx ?? this.db;
  }

  /** Fetches a single ticket by ID, or `null` if not found. */
  override async findById(id: string, tx?: NodePgDatabase<typeof schema>): Promise<Ticket | null> {
    const client = this.getClient(tx);
    const [row] = await client
      .select()
      .from(schema.tickets)
      .where(eq(schema.tickets.id, id))
      .limit(1);

    return row ?? null;
  }

  /** Fetches a single ticket by ID with a `FOR UPDATE` row lock for safe status transitions. */
  async findByIdForUpdate(id: string, tx?: NodePgDatabase<typeof schema>): Promise<Ticket | null> {
    const client = this.getClient(tx);
    const [row] = await client
      .select()
      .from(schema.tickets)
      .where(eq(schema.tickets.id, id))
      .for('update')
      .limit(1);

    return row ?? null;
  }

  /** Inserts a new ticket row and returns the persisted record. */
  override async create(
    data: Omit<NewTicket, 'id'> & Partial<Pick<NewTicket, 'id'>>,
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<Ticket> {
    const client = this.getClient(tx);
    const [row] = await client.insert(schema.tickets).values(data).returning();
    return row;
  }

  /** Updates the specified fields on a ticket and refreshes `updatedAt`. */
  async updateTicket(
    id: string,
    data: UpdateTicketData,
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<Ticket | undefined> {
    const client = this.getClient(tx);
    const [updated] = await client
      .update(schema.tickets)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(schema.tickets.id, id))
      .returning();

    return updated;
  }

  /** Returns the next sequential number for tickets sharing the given `TCK-YYYYMMDD-` prefix. */
  async getNextTicketSequenceForDatePrefix(
    prefix: string,
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<number> {
    const client = this.getClient(tx);
    const [latest] = await client
      .select({ ticketNumber: schema.tickets.ticketNumber })
      .from(schema.tickets)
      .where(ilike(schema.tickets.ticketNumber, `${prefix}%`))
      .orderBy(desc(schema.tickets.ticketNumber))
      .limit(1);

    if (!latest) {
      return 1;
    }

    const suffix = latest.ticketNumber.slice(prefix.length);
    const parsed = Number.parseInt(suffix, 10);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed + 1 : 1;
  }

  /** Lists tickets matching composable filters with pagination, ordered newest-first. */
  async findManyWithPagination(
    params: QueryTicketsParams,
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<{ items: Ticket[]; total: number }> {
    const client = this.getClient(tx);
    const conditions: SQL[] = [];

    if (params.status) {
      conditions.push(eq(schema.tickets.status, params.status));
    }
    if (params.type) {
      conditions.push(eq(schema.tickets.type, params.type));
    }
    if (params.priority) {
      conditions.push(eq(schema.tickets.priority, params.priority));
    }
    if (params.assignedTechnicianId) {
      conditions.push(eq(schema.tickets.assignedTechnicianId, params.assignedTechnicianId));
    }
    if (params.customerId) {
      conditions.push(eq(schema.tickets.customerId, params.customerId));
    }
    if (params.from) {
      conditions.push(gte(schema.tickets.createdAt, params.from));
    }
    if (params.to) {
      conditions.push(lte(schema.tickets.createdAt, params.to));
    }
    if (params.search && params.search.trim().length > 0) {
      const pattern = `%${params.search.trim()}%`;
      conditions.push(
        or(
          ilike(schema.tickets.ticketNumber, pattern),
          ilike(schema.tickets.description, pattern),
        )!,
      );
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const [{ total }] = await client
      .select({ total: count() })
      .from(schema.tickets)
      .where(whereClause);

    const items = await client
      .select()
      .from(schema.tickets)
      .where(whereClause)
      .orderBy(desc(schema.tickets.createdAt))
      .limit(params.limit)
      .offset(params.offset);

    return { items, total: Number(total) };
  }

  /** Appends an audit entry to `ticket_status_history` for a lifecycle or assignment change. */
  async insertStatusHistory(
    data: Omit<NewTicketStatusHistory, 'id'>,
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<TicketStatusHistory> {
    const client = this.getClient(tx);
    const [row] = await client.insert(schema.ticketStatusHistory).values(data).returning();
    return row;
  }

  /** Lists status history entries for a ticket in chronological order. */
  async findStatusHistoryByTicketId(
    ticketId: string,
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<TicketStatusHistory[]> {
    const client = this.getClient(tx);
    return client
      .select()
      .from(schema.ticketStatusHistory)
      .where(eq(schema.ticketStatusHistory.ticketId, ticketId))
      .orderBy(asc(schema.ticketStatusHistory.createdAt));
  }

  /** Lists completion photo metadata rows for a ticket in chronological order. */
  async findPhotosByTicketId(
    ticketId: string,
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<TicketPhoto[]> {
    const client = this.getClient(tx);
    return client
      .select()
      .from(schema.ticketPhotos)
      .where(eq(schema.ticketPhotos.ticketId, ticketId))
      .orderBy(asc(schema.ticketPhotos.createdAt));
  }

  /** Marks any open `PROPOSED` assignment suggestions for the ticket as `SUPERSEDED`. */
  async supersedeOpenSuggestionsForTicket(
    ticketId: string,
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<void> {
    const client = this.getClient(tx);
    await client
      .update(schema.assignmentSuggestions)
      .set({ status: 'SUPERSEDED' })
      .where(
        and(
          eq(schema.assignmentSuggestions.ticketId, ticketId),
          eq(schema.assignmentSuggestions.status, 'PROPOSED'),
        ),
      );
  }
}
