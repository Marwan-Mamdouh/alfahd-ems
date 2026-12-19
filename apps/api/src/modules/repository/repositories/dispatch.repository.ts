import { Inject, Injectable } from '@nestjs/common';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { and, count, desc, eq, gte, inArray, lt, notExists } from 'drizzle-orm';
import type {
  AssignmentSuggestionScoreDetailsDto,
  TechnicianBatchSnapshotDto,
  TicketPriority,
  TicketType,
} from '@alfahd/types';
import * as schema from '../../../database/schema/index.js';
import type {
  NewSystemSettingHistory,
  SystemSetting,
  SystemSettingHistory,
} from '../../../database/schema/index.js';
import { DRIZZLE } from '../../../database/database.module.js';

export type AssignmentBatchRow = typeof schema.assignmentBatches.$inferSelect;
export type AssignmentSuggestionRow = typeof schema.assignmentSuggestions.$inferSelect;

export interface PendingTicketForBatch {
  id: string;
  type: TicketType;
  priority: TicketPriority;
  createdAt: Date;
  gpsLat: number | null;
  gpsLng: number | null;
}

export interface ActiveTechForBatch {
  id: string;
  warehouseId: string | null;
  warehouseLat: number | null;
  warehouseLng: number | null;
}

@Injectable()
export class DispatchRepository {
  constructor(@Inject(DRIZZLE) private readonly db: NodePgDatabase<typeof schema>) {}

  /** Returns the caller-supplied transaction client when present, otherwise the default database handle. */
  private getClient(tx?: NodePgDatabase<typeof schema>): NodePgDatabase<typeof schema> {
    return tx ?? this.db;
  }

  /** Fetches a `system_settings` row by its unique key, or `null` if not yet persisted. */
  async findSettingByKey(
    key: string,
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<SystemSetting | null> {
    const client = this.getClient(tx);
    const [row] = await client
      .select()
      .from(schema.systemSettings)
      .where(eq(schema.systemSettings.key, key))
      .limit(1);

    return row ?? null;
  }

  /** Inserts or updates a `system_settings` row by key and returns the persisted record. */
  async upsertSetting(
    key: string,
    value: Record<string, unknown>,
    updatedBy: string,
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<SystemSetting> {
    const client = this.getClient(tx);
    const now = new Date();
    const [row] = await client
      .insert(schema.systemSettings)
      .values({ key, value, updatedBy, updatedAt: now })
      .onConflictDoUpdate({
        target: schema.systemSettings.key,
        set: { value, updatedBy, updatedAt: now },
      })
      .returning();

    return row;
  }

  /** Appends an audit entry to `system_setting_history`. */
  async insertSettingHistory(
    data: Omit<NewSystemSettingHistory, 'id'>,
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<SystemSettingHistory> {
    const client = this.getClient(tx);
    const [row] = await client.insert(schema.systemSettingHistory).values(data).returning();
    return row;
  }

  /** Fetches all `PENDING` tickets lacking an open `PROPOSED` suggestion, joined with customer GPS coordinates. */
  async findPendingTicketsWithoutProposedSuggestion(
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<PendingTicketForBatch[]> {
    const client = this.getClient(tx);
    const openSuggestion = client
      .select({ id: schema.assignmentSuggestions.id })
      .from(schema.assignmentSuggestions)
      .where(
        and(
          eq(schema.assignmentSuggestions.ticketId, schema.tickets.id),
          eq(schema.assignmentSuggestions.status, 'PROPOSED'),
        ),
      );

    return client
      .select({
        id: schema.tickets.id,
        type: schema.tickets.type,
        priority: schema.tickets.priority,
        createdAt: schema.tickets.createdAt,
        gpsLat: schema.customers.gpsLat,
        gpsLng: schema.customers.gpsLng,
      })
      .from(schema.tickets)
      .leftJoin(schema.customers, eq(schema.tickets.customerId, schema.customers.id))
      .where(and(eq(schema.tickets.status, 'PENDING'), notExists(openSuggestion)));
  }

  /** Fetches all `ACTIVE` technicians (`isActive = true`) with their assigned warehouse coordinates. */
  async findActiveTechniciansWithWarehouse(
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<ActiveTechForBatch[]> {
    const client = this.getClient(tx);
    return client
      .select({
        id: schema.users.id,
        warehouseId: schema.users.assignedWarehouseId,
        warehouseLat: schema.warehouses.gpsLat,
        warehouseLng: schema.warehouses.gpsLng,
      })
      .from(schema.users)
      .leftJoin(schema.warehouses, eq(schema.users.assignedWarehouseId, schema.warehouses.id))
      .where(
        and(
          eq(schema.users.role, 'TECHNICIAN'),
          eq(schema.users.status, 'ACTIVE'),
          eq(schema.users.isActive, true),
        ),
      );
  }

  /** Counts active (`ASSIGNED` + `IN_PROGRESS`) tickets grouped by technician ID. */
  async countActiveTicketsByTechnician(
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<Map<string, number>> {
    const client = this.getClient(tx);
    const rows = await client
      .select({
        technicianId: schema.tickets.assignedTechnicianId,
        total: count(),
      })
      .from(schema.tickets)
      .where(inArray(schema.tickets.status, ['ASSIGNED', 'IN_PROGRESS']))
      .groupBy(schema.tickets.assignedTechnicianId);

    const map = new Map<string, number>();
    for (const row of rows) {
      if (row.technicianId) {
        map.set(row.technicianId, Number(row.total));
      }
    }
    return map;
  }

  /** Counts `COMPLETED` `INSTALLATION` tickets in the given `[monthStartUtc, monthEndUtc)` window per technician. */
  async countMonthlyCompletedInstallsByTechnician(
    monthStartUtc: Date,
    monthEndUtc: Date,
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<Map<string, number>> {
    const client = this.getClient(tx);
    const rows = await client
      .select({
        technicianId: schema.tickets.assignedTechnicianId,
        total: count(),
      })
      .from(schema.tickets)
      .where(
        and(
          eq(schema.tickets.type, 'INSTALLATION'),
          eq(schema.tickets.status, 'COMPLETED'),
          gte(schema.tickets.completedAt, monthStartUtc),
          lt(schema.tickets.completedAt, monthEndUtc),
        ),
      )
      .groupBy(schema.tickets.assignedTechnicianId);

    const map = new Map<string, number>();
    for (const row of rows) {
      if (row.technicianId) {
        map.set(row.technicianId, Number(row.total));
      }
    }
    return map;
  }

  /** Inserts a new `assignment_batches` row and returns it. */
  async createBatch(
    data: {
      type: 'MORNING' | 'INTRADAY' | 'REDISTRIBUTION';
      status: 'DRAFT' | 'PARTIAL' | 'COMPLETED';
      runDate: string;
      triggeredBy: string | null;
      technicianSnapshots: Record<string, TechnicianBatchSnapshotDto>;
      unplacedTicketIds: string[];
    },
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<AssignmentBatchRow> {
    const client = this.getClient(tx);
    const [row] = await client.insert(schema.assignmentBatches).values(data).returning();
    return row;
  }

  /** Bulk-inserts `PROPOSED` suggestion rows for a batch. */
  async insertSuggestions(
    rows: Array<{
      batchId: string;
      ticketId: string;
      suggestedTechnicianId: string;
      scoreDetails: AssignmentSuggestionScoreDetailsDto;
    }>,
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<AssignmentSuggestionRow[]> {
    if (rows.length === 0) {
      return [];
    }
    const client = this.getClient(tx);
    return client
      .insert(schema.assignmentSuggestions)
      .values(rows.map((r) => ({ ...r, status: 'PROPOSED' as const })))
      .returning();
  }

  /** Lists assignment batches newest-first with pagination. */
  async findBatchesWithPagination(
    params: { limit: number; offset: number },
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<{ items: AssignmentBatchRow[]; total: number }> {
    const client = this.getClient(tx);
    const [{ total }] = await client.select({ total: count() }).from(schema.assignmentBatches);
    const items = await client
      .select()
      .from(schema.assignmentBatches)
      .orderBy(desc(schema.assignmentBatches.createdAt))
      .limit(params.limit)
      .offset(params.offset);

    return { items, total: Number(total) };
  }

  /** Fetches a single batch along with its `assignment_suggestions`, or `null` if missing. */
  async findBatchByIdWithSuggestions(
    id: string,
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<{ batch: AssignmentBatchRow; suggestions: AssignmentSuggestionRow[] } | null> {
    const client = this.getClient(tx);
    const [batch] = await client
      .select()
      .from(schema.assignmentBatches)
      .where(eq(schema.assignmentBatches.id, id))
      .limit(1);

    if (!batch) {
      return null;
    }

    const suggestions = await client
      .select()
      .from(schema.assignmentSuggestions)
      .where(eq(schema.assignmentSuggestions.batchId, id));

    return { batch, suggestions };
  }
}
