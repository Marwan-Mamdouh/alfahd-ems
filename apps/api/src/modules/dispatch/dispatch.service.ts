import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectQueue } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import {
  and,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  lt,
  notExists,
  type SQL,
} from 'drizzle-orm';
import {
  Role,
  type AssignmentBatchDto,
  type AssignmentSuggestionDto,
  type MorningBatchSettingsDto,
} from '@alfahd/types';
import { DRIZZLE, type Db, type DbOrTx } from '../../database/database.module.js';
import {
  assignmentBatches,
  assignmentSuggestions,
  customers,
  systemSettingHistory,
  systemSettings,
  tickets,
  users,
  warehouses,
  type AssignmentBatch as AssignmentBatchRow,
  type AssignmentSuggestion as AssignmentSuggestionRow,
} from '../../database/schema/index.js';
import type { JwtUser } from '../../auth/strategies/jwt.strategy.js';
import type { UpdateMorningBatchSettingsDto } from './dto/update-morning-batch-settings.dto.js';
import type { ListAssignmentBatchesQueryDto } from './dto/list-assignment-batches-query.dto.js';
import { isEligibleTechnician } from '../../users/user-eligibility.js';
import { getLocalWorkDate, getTimezoneOffsetMs } from '../../common/services/clock.service.js';
import { computeMorningBatch } from './morning-batch.engine.js';

export const MORNING_BATCH_SETTING_KEY = 'dispatch.morning_batch';
export const MORNING_BATCH_QUEUE_NAME = 'dispatch-morning-batch';
export const MORNING_BATCH_SCHEDULER_ID = 'morning-batch-scheduler';
export const DISPATCH_TIMEZONE = 'Africa/Cairo';

/** Provisional defaults (OI-05) until Admin configures via `PATCH /dispatch/settings/morning-batch`. */
export const DEFAULT_MORNING_BATCH_SETTINGS: MorningBatchSettingsDto = {
  enabled: true,
  cronTime: '08:00',
  weekdays: [0, 1, 2, 3, 4], // Sun–Thu
  dailyCap: 8,
  loadPenaltyKm: 3,
};

export function normalizeWeekdays(weekdays: number[]): number[] {
  return [...new Set(weekdays)].sort((a, b) => a - b);
}

/** Normalizes a persisted partial settings JSON object onto `DEFAULT_MORNING_BATCH_SETTINGS`. */
export function normalizeMorningBatchSettings(
  raw?: Partial<MorningBatchSettingsDto> | null,
): MorningBatchSettingsDto {
  if (!raw) {
    return { ...DEFAULT_MORNING_BATCH_SETTINGS };
  }
  return {
    enabled: raw.enabled ?? DEFAULT_MORNING_BATCH_SETTINGS.enabled,
    cronTime: raw.cronTime ?? DEFAULT_MORNING_BATCH_SETTINGS.cronTime,
    weekdays: Array.isArray(raw.weekdays)
      ? normalizeWeekdays(raw.weekdays)
      : [...DEFAULT_MORNING_BATCH_SETTINGS.weekdays],
    dailyCap: raw.dailyCap ?? DEFAULT_MORNING_BATCH_SETTINGS.dailyCap,
    loadPenaltyKm: raw.loadPenaltyKm ?? DEFAULT_MORNING_BATCH_SETTINGS.loadPenaltyKm,
  };
}

/** Converts `{ cronTime: "08:30", weekdays: [0,1,2,3,4] }` into a standard 5-field cron pattern. */
export function buildMorningBatchCronPattern(settings: MorningBatchSettingsDto): string {
  const [hourStr, minuteStr] = settings.cronTime.split(':');
  const hour = Number.parseInt(hourStr, 10);
  const minute = Number.parseInt(minuteStr, 10);
  const uniqueDays = normalizeWeekdays(settings.weekdays);
  return `${minute} ${hour} * * ${uniqueDays.join(',')}`;
}

function localMidnightToUtc(
  year: number,
  monthIndex: number,
  day: number,
  timezone: string = DISPATCH_TIMEZONE,
): Date {
  const naiveUtcMs = Date.UTC(year, monthIndex, day, 0, 0, 0);
  const firstGuessUtcMs = naiveUtcMs - getTimezoneOffsetMs(naiveUtcMs, timezone);
  const exactUtcMs = naiveUtcMs - getTimezoneOffsetMs(firstGuessUtcMs, timezone);
  return new Date(exactUtcMs);
}

function getLocalMonthWindowUtc(
  date: Date = new Date(),
  timezone: string = DISPATCH_TIMEZONE,
): { start: Date; end: Date } {
  const [yearStr, monthStr] = getLocalWorkDate(date, timezone).split('-');
  const year = Number.parseInt(yearStr, 10);
  const month = Number.parseInt(monthStr, 10);
  const start = localMidnightToUtc(year, month - 1, 1, timezone);
  const end = localMidnightToUtc(year, month, 1, timezone);
  return { start, end };
}

function toSuggestionDto(row: AssignmentSuggestionRow): AssignmentSuggestionDto {
  return {
    id: row.id,
    batchId: row.batchId,
    ticketId: row.ticketId,
    suggestedTechnicianId: row.suggestedTechnicianId,
    confirmedTechnicianId: row.confirmedTechnicianId,
    status: row.status,
    scoreDetails: row.scoreDetails,
    overrideReason: row.overrideReason,
    decidedBy: row.decidedBy,
    decidedAt: row.decidedAt ? row.decidedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

function toBatchDto(
  row: AssignmentBatchRow,
  suggestions?: AssignmentSuggestionRow[],
): AssignmentBatchDto {
  return {
    id: row.id,
    type: row.type,
    status: row.status,
    runDate: row.runDate,
    triggeredBy: row.triggeredBy,
    technicianSnapshots: row.technicianSnapshots,
    unplacedTicketIds: row.unplacedTicketIds,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    ...(suggestions !== undefined ? { suggestions: suggestions.map(toSuggestionDto) } : {}),
  };
}

@Injectable()
export class DispatchService {
  private readonly timezone: string;

  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    @InjectQueue(MORNING_BATCH_QUEUE_NAME)
    private readonly morningBatchQueue: Queue,
    @Optional() private readonly configService?: ConfigService,
  ) {
    this.timezone = this.configService?.get<string>('APP_TIMEZONE') ?? DISPATCH_TIMEZONE;
  }

  private async findSettingByKey(key: string, dbOrTx: DbOrTx = this.db) {
    const [row] = await dbOrTx
      .select()
      .from(systemSettings)
      .where(eq(systemSettings.key, key))
      .limit(1);
    return row ?? null;
  }

  /** Returns the persisted `dispatch.morning_batch` settings, falling back to provisional OI-05 defaults. */
  async getMorningBatchSettings(): Promise<MorningBatchSettingsDto> {
    const row = await this.findSettingByKey(MORNING_BATCH_SETTING_KEY);
    return normalizeMorningBatchSettings(row?.value as Partial<MorningBatchSettingsDto> | null);
  }

  /** Updates `dispatch.morning_batch` settings, records audit history, and idempotently syncs the BullMQ v6 job scheduler. */
  async updateMorningBatchSettings(
    dto: UpdateMorningBatchSettingsDto,
    currentUser: JwtUser,
  ): Promise<MorningBatchSettingsDto> {
    const reason = dto.reason.trim();
    if (!reason) {
      throw new BadRequestException('Reason is required when updating morning batch settings');
    }

    const { nextSettings } = await this.db.transaction(async (tx) => {
      const existing = await this.findSettingByKey(MORNING_BATCH_SETTING_KEY, tx);
      const previousValue = normalizeMorningBatchSettings(
        existing?.value as Partial<MorningBatchSettingsDto> | null,
      );

      const next: MorningBatchSettingsDto = {
        enabled: dto.enabled ?? previousValue.enabled,
        cronTime: dto.cronTime ?? previousValue.cronTime,
        weekdays: dto.weekdays ? normalizeWeekdays(dto.weekdays) : previousValue.weekdays,
        dailyCap: dto.dailyCap ?? previousValue.dailyCap,
        loadPenaltyKm: dto.loadPenaltyKm ?? previousValue.loadPenaltyKm,
      };

      const now = new Date();
      await tx
        .insert(systemSettings)
        .values({
          key: MORNING_BATCH_SETTING_KEY,
          value: next as unknown as Record<string, unknown>,
          updatedBy: currentUser.userId,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: systemSettings.key,
          set: {
            value: next as unknown as Record<string, unknown>,
            updatedBy: currentUser.userId,
            updatedAt: now,
          },
        });

      await tx.insert(systemSettingHistory).values({
        settingKey: MORNING_BATCH_SETTING_KEY,
        previousValue: existing ? (previousValue as unknown as Record<string, unknown>) : null,
        newValue: next as unknown as Record<string, unknown>,
        changedBy: currentUser.userId,
        reason,
      });

      return { nextSettings: next };
    });

    await this.syncMorningBatchScheduler(nextSettings);
    return nextSettings;
  }

  /** Idempotently upserts or removes the BullMQ v6 morning batch job scheduler in `Africa/Cairo` timezone. */
  async syncMorningBatchScheduler(settings: MorningBatchSettingsDto): Promise<void> {
    if (!settings.enabled) {
      await this.morningBatchQueue.removeJobScheduler(MORNING_BATCH_SCHEDULER_ID);
      return;
    }

    const pattern = buildMorningBatchCronPattern(settings);
    await this.morningBatchQueue.upsertJobScheduler(
      MORNING_BATCH_SCHEDULER_ID,
      { pattern, tz: this.timezone },
      { name: 'run-morning-batch', data: { triggeredBy: null } },
    );
  }

  /** Runs the deterministic 4-rule morning batch engine and stores `PROPOSED` suggestions (zero ticket mutations, zero push notifications). */
  async runMorningBatch(triggeredBy: string | null): Promise<AssignmentBatchDto> {
    const settings = await this.getMorningBatchSettings();
    const now = new Date();
    const runDate = getLocalWorkDate(now, this.timezone);
    const { start: monthStart, end: monthEnd } = getLocalMonthWindowUtc(now, this.timezone);

    return this.db.transaction(async (tx) => {
      const [pendingTickets, activeTechs, activeCountRows, monthlyInstallRows] = await Promise.all([
        tx
          .select({
            id: tickets.id,
            type: tickets.type,
            priority: tickets.priority,
            createdAt: tickets.createdAt,
            gpsLat: customers.gpsLat,
            gpsLng: customers.gpsLng,
          })
          .from(tickets)
          .leftJoin(customers, eq(tickets.customerId, customers.id))
          .where(
            and(
              eq(tickets.status, 'PENDING'),
              notExists(
                tx
                  .select({ id: assignmentSuggestions.id })
                  .from(assignmentSuggestions)
                  .where(
                    and(
                      eq(assignmentSuggestions.ticketId, tickets.id),
                      eq(assignmentSuggestions.status, 'PROPOSED'),
                    ),
                  ),
              ),
            ),
          ),
        tx
          .select({
            id: users.id,
            role: users.role,
            status: users.status,
            isActive: users.isActive,
            assignedWarehouseId: users.assignedWarehouseId,
            warehouseId: users.assignedWarehouseId,
            warehouseLat: warehouses.gpsLat,
            warehouseLng: warehouses.gpsLng,
          })
          .from(users)
          .innerJoin(warehouses, eq(users.assignedWarehouseId, warehouses.id))
          .where(
            and(
              eq(users.role, Role.TECHNICIAN),
              eq(users.status, 'ACTIVE'),
              eq(users.isActive, true),
              eq(warehouses.isActive, true),
              isNotNull(warehouses.gpsLat),
              isNotNull(warehouses.gpsLng),
            ),
          ),
        tx
          .select({
            technicianId: tickets.assignedTechnicianId,
            total: count(),
          })
          .from(tickets)
          .where(
            and(
              isNotNull(tickets.assignedTechnicianId),
              inArray(tickets.status, ['ASSIGNED', 'IN_PROGRESS']),
            ),
          )
          .groupBy(tickets.assignedTechnicianId),
        tx
          .select({
            technicianId: tickets.assignedTechnicianId,
            total: count(),
          })
          .from(tickets)
          .where(
            and(
              eq(tickets.type, 'INSTALLATION'),
              eq(tickets.status, 'COMPLETED'),
              isNotNull(tickets.assignedTechnicianId),
              gte(tickets.completedAt, monthStart),
              lt(tickets.completedAt, monthEnd),
            ),
          )
          .groupBy(tickets.assignedTechnicianId),
      ]);

      const activeCounts = new Map<string, number>();
      for (const row of activeCountRows) {
        if (row.technicianId) activeCounts.set(row.technicianId, Number(row.total));
      }
      const monthlyInstalls = new Map<string, number>();
      for (const row of monthlyInstallRows) {
        if (row.technicianId) monthlyInstalls.set(row.technicianId, Number(row.total));
      }

      const output = computeMorningBatch(
        pendingTickets,
        activeTechs
          .filter((tech) => isEligibleTechnician(tech, { requireWarehouse: true }))
          .map((tech) => ({
            id: tech.id,
            warehouseId: tech.warehouseId,
            warehouseLat: tech.warehouseLat,
            warehouseLng: tech.warehouseLng,
            activeTicketsCount: activeCounts.get(tech.id) ?? 0,
            monthlyCompletedInstalls: monthlyInstalls.get(tech.id) ?? 0,
          })),
        settings.dailyCap,
      );

      const [batch] = await tx
        .insert(assignmentBatches)
        .values({
          type: 'MORNING',
          status: 'DRAFT',
          runDate,
          triggeredBy,
          technicianSnapshots: output.technicianSnapshots,
          unplacedTicketIds: output.unplacedTicketIds,
        })
        .returning();

      const suggestions =
        output.suggestions.length > 0
          ? await tx
              .insert(assignmentSuggestions)
              .values(
                output.suggestions.map((s) => ({
                  batchId: batch.id,
                  ticketId: s.ticketId,
                  suggestedTechnicianId: s.suggestedTechnicianId,
                  scoreDetails: s.scoreDetails,
                })),
              )
              .returning()
          : [];

      return toBatchDto(batch, suggestions);
    });
  }

  /** Lists assignment batches newest-first with optional filters and pagination. */
  async listBatches(
    query: ListAssignmentBatchesQueryDto = {},
  ): Promise<{ items: AssignmentBatchDto[]; total: number }> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const safePage = Number.isFinite(page) && page >= 1 ? Math.floor(page) : 1;
    const safeLimit = Number.isFinite(limit) && limit >= 1 && limit <= 100 ? Math.floor(limit) : 20;
    const offset = (safePage - 1) * safeLimit;

    const conditions: SQL[] = [];
    if (query.type) {
      conditions.push(eq(assignmentBatches.type, query.type));
    }
    if (query.status) {
      conditions.push(eq(assignmentBatches.status, query.status));
    }
    if (query.runDate) {
      conditions.push(eq(assignmentBatches.runDate, query.runDate));
    }
    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const [items, [{ total }]] = await Promise.all([
      this.db
        .select()
        .from(assignmentBatches)
        .where(whereClause)
        .orderBy(desc(assignmentBatches.createdAt))
        .limit(safeLimit)
        .offset(offset),
      this.db.select({ total: count() }).from(assignmentBatches).where(whereClause),
    ]);

    return {
      items: items.map((row) => toBatchDto(row)),
      total: Number(total),
    };
  }

  /** Returns a single assignment batch with all of its suggestions, or throws `404`. */
  async getBatchById(id: string): Promise<AssignmentBatchDto> {
    const [batch] = await this.db
      .select()
      .from(assignmentBatches)
      .where(eq(assignmentBatches.id, id))
      .limit(1);
    if (!batch) {
      throw new NotFoundException('Assignment batch not found');
    }

    const suggestions = await this.db
      .select()
      .from(assignmentSuggestions)
      .where(eq(assignmentSuggestions.batchId, id));

    return toBatchDto(batch, suggestions);
  }
}
