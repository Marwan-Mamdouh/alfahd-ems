import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  forwardRef,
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
  ne,
  notExists,
  type SQL,
} from 'drizzle-orm';
import {
  Role,
  type AssignmentBatchDto,
  type AssignmentBatchStatus,
  type AssignmentSuggestionDto,
  type MorningBatchSettingsDto,
  type RedistributionPreviewResponseDto,
  type SendPushJobPayload,
} from '@alfahd/types';
import { DRIZZLE, type Db, type DbOrTx } from '../../database/database.module.js';
import {
  assignmentBatches,
  assignmentSuggestions,
  customers,
  systemSettingHistory,
  systemSettings,
  technicianLocations,
  tickets,
  users,
  warehouses,
  type AssignmentBatch as AssignmentBatchRow,
  type AssignmentSuggestion as AssignmentSuggestionRow,
  type Ticket as TicketRow,
} from '../../database/schema/index.js';
import type { JwtUser } from '../../auth/strategies/jwt.strategy.js';
import type { UpdateMorningBatchSettingsDto } from './dto/update-morning-batch-settings.dto.js';
import type { ListAssignmentBatchesQueryDto } from './dto/list-assignment-batches-query.dto.js';
import type { ConfirmAssignmentBatchRequestDto } from './dto/confirm-assignment-batch.dto.js';
import type { DecideAssignmentSuggestionRequestDto } from './dto/decide-assignment-suggestion.dto.js';
import { isEligibleTechnician } from '../../users/user-eligibility.js';
import {
  ClockService,
  getLocalWorkDate,
  localMidnightToUtc,
} from '../../common/services/clock.service.js';
import { AttendanceService } from '../../attendance/attendance.service.js';
import { NotificationsService } from '../../notifications/notifications.service.js';
import { TicketsService } from '../tickets/tickets.service.js';
import { computeMorningBatch } from './morning-batch.engine.js';
import { computeRedistributionBatch } from './redistribution.engine.js';
import { computeIntradaySuggestion, isWithinWorkHours } from './intraday-suggestion.engine.js';
import type { CheckedInCandidateInput } from './candidate-origin.js';

type TicketsServiceRef = TicketsService;

export const MORNING_BATCH_SETTING_KEY = 'dispatch.morning_batch';
export const MORNING_BATCH_QUEUE_NAME = 'dispatch-morning-batch';
export const MORNING_BATCH_SCHEDULER_ID = 'morning-batch-scheduler';
export const MORNING_BATCH_JOB_NAME = 'run-morning-batch';
export const DISPATCH_TIMEZONE = 'Africa/Cairo';

/** Provisional defaults (OI-05) until Admin configures via `PATCH /dispatch/settings/morning-batch`. */
export const DEFAULT_MORNING_BATCH_SETTINGS: MorningBatchSettingsDto = {
  enabled: true,
  cronTime: '08:00',
  weekdays: [0, 1, 2, 3, 4], // Sun–Thu
  dailyCap: 8,
  loadPenaltyKm: 3,
};

function normalizeWeekdays(weekdays: number[]): number[] {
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

function toCountMap(
  rows: ReadonlyArray<{ technicianId: string | null; total: number }>,
): Map<string, number> {
  const map = new Map<string, number>();
  for (const row of rows) {
    if (row.technicianId) map.set(row.technicianId, Number(row.total));
  }
  return map;
}

function getLocalMonthWindowUtc(date: Date, timezone: string): { start: Date; end: Date } {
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
  private readonly logger = new Logger(DispatchService.name);
  private readonly timezone: string;
  private readonly gpsOfflineThresholdSec: number;

  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    @InjectQueue(MORNING_BATCH_QUEUE_NAME)
    private readonly morningBatchQueue: Queue,
    @Optional() private readonly configService?: ConfigService,
    @Optional() private readonly clockService?: ClockService,
    @Optional()
    @Inject(forwardRef(() => TicketsService))
    private readonly ticketsService?: TicketsServiceRef,
    @Optional() private readonly notificationsService?: NotificationsService,
    @Optional() private readonly attendanceService?: AttendanceService,
  ) {
    this.timezone = this.configService?.get<string>('APP_TIMEZONE') ?? DISPATCH_TIMEZONE;
    this.gpsOfflineThresholdSec =
      this.configService?.get<number>('GPS_OFFLINE_THRESHOLD_SEC') ?? 180;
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
      { name: MORNING_BATCH_JOB_NAME, data: { triggeredBy: null } },
    );
  }

  /** Runs the deterministic 4-rule morning batch engine and stores `PROPOSED` suggestions (zero ticket mutations, zero push notifications). */
  async runMorningBatch(triggeredBy: string | null): Promise<AssignmentBatchDto> {
    const settings = await this.getMorningBatchSettings();
    const now = this.clockService?.now() ?? new Date();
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

      const activeCounts = toCountMap(activeCountRows);
      const monthlyInstalls = toCountMap(monthlyInstallRows);

      const output = computeMorningBatch(
        pendingTickets,
        activeTechs
          .filter((tech) => isEligibleTechnician(tech, { requireWarehouse: true }))
          .map((tech) => ({
            id: tech.id,
            warehouseId: tech.assignedWarehouseId,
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
    const safePage = Math.max(1, Math.floor(query.page ?? 1));
    const safeLimit = Math.min(100, Math.max(1, Math.floor(query.limit ?? 20)));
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

  private async enqueuePushSafely(jobs: SendPushJobPayload[]): Promise<void> {
    if (jobs.length === 0 || !this.notificationsService) {
      return;
    }
    try {
      await this.notificationsService.enqueuePush(jobs);
    } catch (error) {
      this.logger.warn(
        `Failed to enqueue ${jobs.length} push notification(s): ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  private buildBatchConfirmedPushJobs(
    batchId: string,
    confirmedByTechnician: Map<string, TicketRow[]>,
  ): SendPushJobPayload[] {
    const jobs: SendPushJobPayload[] = [];
    for (const [technicianId, assignedTickets] of confirmedByTechnician.entries()) {
      const single = assignedTickets.length === 1;
      jobs.push({
        recipientUserId: technicianId,
        type: 'BATCH_CONFIRMED',
        title: 'تم تأكيد مهامك اليومية',
        body: single
          ? `تم تعيين التذكرة ${assignedTickets[0].ticketNumber} لك`
          : `تم تعيين ${assignedTickets.length} تذاكر لك`,
        data: {
          type: 'BATCH_CONFIRMED',
          batchId,
          ticketCount: String(assignedTickets.length),
          ...(single ? { firstTicketId: assignedTickets[0].id } : {}),
          deepLink: single ? `alfahd://tickets/${assignedTickets[0].id}` : 'alfahd://tickets',
        },
      });
    }
    return jobs;
  }

  private async recomputeBatchStatus(batchId: string, tx: DbOrTx): Promise<AssignmentBatchStatus> {
    const rows = await tx
      .select({ status: assignmentSuggestions.status })
      .from(assignmentSuggestions)
      .where(eq(assignmentSuggestions.batchId, batchId));

    const hasProposed = rows.some((r) => r.status === 'PROPOSED');
    const hasDecided = rows.some((r) => r.status !== 'PROPOSED');

    if (!hasProposed && rows.length > 0) {
      return 'COMPLETED';
    }
    if (hasProposed && hasDecided) {
      return 'PARTIAL';
    }
    return hasProposed ? 'DRAFT' : 'COMPLETED';
  }

  private resolveOverrideReason(
    overrideTechnicianId: string | undefined,
    overrideReason: string | undefined,
  ): string | null {
    const trimmed = overrideReason?.trim() ?? '';
    if (overrideTechnicianId && !trimmed) {
      throw new BadRequestException(
        'overrideReason is required and must be non-blank when overriding a suggestion',
      );
    }
    return trimmed.length > 0 ? trimmed : null;
  }

  private async applySuggestionDecisionInTransaction(
    batch: AssignmentBatchRow,
    suggestion: AssignmentSuggestionRow,
    decision: DecideAssignmentSuggestionRequestDto,
    currentUser: JwtUser,
    tx: DbOrTx,
    now: Date,
  ): Promise<{
    updatedSuggestion: AssignmentSuggestionRow;
    confirmedTicket: TicketRow | null;
    targetTechnicianId: string | null;
    pushJobs: SendPushJobPayload[];
  }> {
    if (suggestion.status !== 'PROPOSED') {
      throw new ConflictException(
        `Suggestion ${suggestion.id} is already ${suggestion.status} and cannot be decided again`,
      );
    }

    if (decision.decision === 'REJECTED') {
      if (decision.overrideTechnicianId) {
        throw new BadRequestException(
          'overrideTechnicianId is only allowed when decision is CONFIRMED',
        );
      }

      const [rejected] = await tx
        .update(assignmentSuggestions)
        .set({
          status: 'REJECTED',
          decidedBy: currentUser.userId,
          decidedAt: now,
        })
        .where(eq(assignmentSuggestions.id, suggestion.id))
        .returning();

      return {
        updatedSuggestion: rejected,
        confirmedTicket: null,
        targetTechnicianId: null,
        pushJobs: [],
      };
    }

    if (!this.ticketsService) {
      throw new Error('TicketsService is required to confirm assignment suggestions');
    }

    const overrideReason = this.resolveOverrideReason(
      decision.overrideTechnicianId,
      decision.overrideReason,
    );
    const targetTechnicianId = decision.overrideTechnicianId ?? suggestion.suggestedTechnicianId;

    const assignResult = await this.ticketsService.assignInTransaction(
      suggestion.ticketId,
      {
        technicianId: targetTechnicianId,
        reason: overrideReason ?? `Confirmed from ${batch.type} dispatch batch`,
      },
      currentUser,
      tx,
      { supersedeOpenSuggestions: false },
    );

    const [confirmed] = await tx
      .update(assignmentSuggestions)
      .set({
        status: 'CONFIRMED',
        confirmedTechnicianId: targetTechnicianId,
        overrideReason,
        decidedBy: currentUser.userId,
        decidedAt: now,
      })
      .where(eq(assignmentSuggestions.id, suggestion.id))
      .returning();

    const pushJobs: SendPushJobPayload[] = [];
    if (batch.type === 'REDISTRIBUTION') {
      // Redistribution always notifies BOTH the original technician and the replacement technician.
      pushJobs.push(...assignResult.pushJobs);
    } else if (assignResult.ticket.priority === 'URGENT') {
      pushJobs.push({
        recipientUserId: targetTechnicianId,
        type: 'URGENT_ASSIGNED',
        title: 'تذكرة عاجلة جديدة',
        body: `تم تعيين التذكرة العاجلة ${assignResult.ticket.ticketNumber} لك`,
        data: {
          type: 'URGENT_ASSIGNED',
          ticketId: assignResult.ticket.id,
          ticketNumber: assignResult.ticket.ticketNumber,
          priority: assignResult.ticket.priority,
          deepLink: `alfahd://tickets/${assignResult.ticket.id}`,
        },
      });
    }

    return {
      updatedSuggestion: confirmed,
      confirmedTicket: assignResult.ticket,
      targetTechnicianId,
      pushJobs,
    };
  }

  /**
   * Confirms, overrides (with mandatory non-blank `overrideReason`), or rejects decisions in an
   * assignment batch atomically. Enqueues BullMQ push notifications strictly AFTER commit.
   */
  async confirmBatch(
    batchId: string,
    dto: ConfirmAssignmentBatchRequestDto,
    currentUser: JwtUser,
  ): Promise<AssignmentBatchDto> {
    const seen = new Set<string>();
    for (const item of dto.decisions) {
      if (seen.has(item.suggestionId)) {
        throw new BadRequestException(`Duplicate decision for suggestionId ${item.suggestionId}`);
      }
      seen.add(item.suggestionId);
    }

    const now = this.clockService?.now() ?? new Date();
    const pushJobs: SendPushJobPayload[] = [];

    const result = await this.db.transaction(async (tx) => {
      const [batch] = await tx
        .select()
        .from(assignmentBatches)
        .where(eq(assignmentBatches.id, batchId))
        .for('update')
        .limit(1);
      if (!batch) {
        throw new NotFoundException('Assignment batch not found');
      }

      const targetIds = dto.decisions.map((d) => d.suggestionId);
      const lockedSuggestions = await tx
        .select()
        .from(assignmentSuggestions)
        .where(
          and(
            eq(assignmentSuggestions.batchId, batchId),
            inArray(assignmentSuggestions.id, targetIds),
          ),
        )
        .for('update');

      const suggestionMap = new Map(lockedSuggestions.map((row) => [row.id, row]));
      for (const decision of dto.decisions) {
        if (!suggestionMap.has(decision.suggestionId)) {
          throw new NotFoundException(
            `Suggestion ${decision.suggestionId} not found in batch ${batchId}`,
          );
        }
      }

      const confirmedByTech = new Map<string, TicketRow[]>();
      const urgentJobs: SendPushJobPayload[] = [];

      for (const decision of dto.decisions) {
        const suggestion = suggestionMap.get(decision.suggestionId)!;
        const outcome = await this.applySuggestionDecisionInTransaction(
          batch,
          suggestion,
          decision,
          currentUser,
          tx,
          now,
        );

        if (batch.type === 'REDISTRIBUTION') {
          urgentJobs.push(...outcome.pushJobs);
        } else {
          if (outcome.confirmedTicket && outcome.targetTechnicianId) {
            const list = confirmedByTech.get(outcome.targetTechnicianId) ?? [];
            list.push(outcome.confirmedTicket);
            confirmedByTech.set(outcome.targetTechnicianId, list);
          }
          urgentJobs.push(...outcome.pushJobs);
        }
      }

      if (batch.type !== 'REDISTRIBUTION') {
        pushJobs.push(...this.buildBatchConfirmedPushJobs(batch.id, confirmedByTech));
      }
      pushJobs.push(...urgentJobs);

      const nextStatus = await this.recomputeBatchStatus(batch.id, tx);
      const [updatedBatch] = await tx
        .update(assignmentBatches)
        .set({ status: nextStatus, updatedAt: now })
        .where(eq(assignmentBatches.id, batch.id))
        .returning();

      const allSuggestions = await tx
        .select()
        .from(assignmentSuggestions)
        .where(eq(assignmentSuggestions.batchId, batch.id));

      return toBatchDto(updatedBatch, allSuggestions);
    });

    await this.enqueuePushSafely(pushJobs);
    return result;
  }

  /**
   * Confirms, overrides (mandatory non-blank `overrideReason`), or rejects a single suggestion
   * atomically. Enqueues push notifications strictly AFTER commit.
   */
  async decideSuggestion(
    suggestionId: string,
    dto: DecideAssignmentSuggestionRequestDto,
    currentUser: JwtUser,
  ): Promise<AssignmentSuggestionDto> {
    const now = this.clockService?.now() ?? new Date();
    const pushJobs: SendPushJobPayload[] = [];

    const updated = await this.db.transaction(async (tx) => {
      const [suggestionRef] = await tx
        .select({ batchId: assignmentSuggestions.batchId })
        .from(assignmentSuggestions)
        .where(eq(assignmentSuggestions.id, suggestionId))
        .limit(1);
      if (!suggestionRef) {
        throw new NotFoundException('Assignment suggestion not found');
      }

      // Lock in canonical global order: assignment_batches -> assignment_suggestions -> tickets
      const [batch] = await tx
        .select()
        .from(assignmentBatches)
        .where(eq(assignmentBatches.id, suggestionRef.batchId))
        .for('update')
        .limit(1);
      if (!batch) {
        throw new NotFoundException('Assignment batch not found');
      }

      const [suggestion] = await tx
        .select()
        .from(assignmentSuggestions)
        .where(eq(assignmentSuggestions.id, suggestionId))
        .for('update')
        .limit(1);
      if (!suggestion) {
        throw new NotFoundException('Assignment suggestion not found');
      }

      const outcome = await this.applySuggestionDecisionInTransaction(
        batch,
        suggestion,
        dto,
        currentUser,
        tx,
        now,
      );

      if (batch.type === 'REDISTRIBUTION') {
        pushJobs.push(...outcome.pushJobs);
      } else {
        if (outcome.confirmedTicket && outcome.targetTechnicianId) {
          const confirmedByTech = new Map<string, TicketRow[]>([
            [outcome.targetTechnicianId, [outcome.confirmedTicket]],
          ]);
          pushJobs.push(...this.buildBatchConfirmedPushJobs(batch.id, confirmedByTech));
        }
        pushJobs.push(...outcome.pushJobs);
      }

      const nextStatus = await this.recomputeBatchStatus(batch.id, tx);
      await tx
        .update(assignmentBatches)
        .set({ status: nextStatus, updatedAt: now })
        .where(eq(assignmentBatches.id, batch.id));

      return outcome.updatedSuggestion;
    });

    await this.enqueuePushSafely(pushJobs);
    return toSuggestionDto(updated);
  }

  private async loadCheckedInCandidates(
    now: Date,
    attendanceService: AttendanceService,
    excludeTechnicianId?: string,
  ): Promise<CheckedInCandidateInput[]> {
    const { start: monthStart, end: monthEnd } = getLocalMonthWindowUtc(now, this.timezone);

    const [activeTechs, activeCountRows, monthlyInstallRows, locationRows] = await Promise.all([
      this.db
        .select({
          id: users.id,
          role: users.role,
          status: users.status,
          isActive: users.isActive,
          assignedWarehouseId: users.assignedWarehouseId,
          warehouseLat: warehouses.gpsLat,
          warehouseLng: warehouses.gpsLng,
        })
        .from(users)
        .innerJoin(warehouses, eq(users.assignedWarehouseId, warehouses.id))
        .where(
          and(
            excludeTechnicianId ? ne(users.id, excludeTechnicianId) : undefined,
            eq(users.role, Role.TECHNICIAN),
            eq(users.status, 'ACTIVE'),
            eq(users.isActive, true),
            eq(warehouses.isActive, true),
            isNotNull(warehouses.gpsLat),
            isNotNull(warehouses.gpsLng),
          ),
        ),
      this.db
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
      this.db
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
      this.db.select().from(technicianLocations),
    ]);

    const eligibleActiveTechs = activeTechs.filter((tech) =>
      isEligibleTechnician(tech, { requireWarehouse: true }),
    );
    const checkInStatuses = await Promise.all(
      eligibleActiveTechs.map((tech) => attendanceService.isCheckedIn(tech.id)),
    );
    const checkedInTechs = eligibleActiveTechs.filter((_, index) => checkInStatuses[index]);

    const activeCounts = toCountMap(activeCountRows);
    const monthlyInstalls = toCountMap(monthlyInstallRows);
    const locationsByTech = new Map(locationRows.map((row) => [row.technicianId, row]));

    return checkedInTechs.map((tech) => {
      const loc = locationsByTech.get(tech.id);
      return {
        id: tech.id,
        warehouseId: tech.assignedWarehouseId,
        warehouseLat: tech.warehouseLat,
        warehouseLng: tech.warehouseLng,
        activeTicketsCount: activeCounts.get(tech.id) ?? 0,
        monthlyCompletedInstalls: monthlyInstalls.get(tech.id) ?? 0,
        lastLocationLat: loc?.lat ?? null,
        lastLocationLng: loc?.lng ?? null,
        lastLocationUpdatedAt: loc?.updatedAt ?? null,
      };
    });
  }

  /**
   * Builds a `REDISTRIBUTION` batch preview for a technician's open `ASSIGNED` and `IN_PROGRESS`
   * tickets using checked-in eligible technicians. Mutates ZERO tickets and sends ZERO pushes.
   */
  async previewRedistribution(
    technicianId: string,
    currentUser: JwtUser,
  ): Promise<RedistributionPreviewResponseDto> {
    if (!this.attendanceService) {
      throw new Error('AttendanceService is required to preview redistribution');
    }
    const attendanceService = this.attendanceService;

    const [sourceTech] = await this.db
      .select({ id: users.id, role: users.role, status: users.status })
      .from(users)
      .where(eq(users.id, technicianId))
      .limit(1);

    if (!sourceTech) {
      throw new NotFoundException('Technician not found');
    }
    if (sourceTech.role !== Role.TECHNICIAN) {
      throw new BadRequestException('Target user is not a technician');
    }

    const settings = await this.getMorningBatchSettings();
    const now = this.clockService?.now() ?? new Date();
    const runDate = getLocalWorkDate(now, this.timezone);

    const [openTickets, checkedInCandidates] = await Promise.all([
      this.db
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
            eq(tickets.assignedTechnicianId, technicianId),
            inArray(tickets.status, ['ASSIGNED', 'IN_PROGRESS']),
          ),
        ),
      this.loadCheckedInCandidates(now, attendanceService, technicianId),
    ]);

    const output = computeRedistributionBatch(
      openTickets,
      checkedInCandidates,
      {
        dailyCap: settings.dailyCap,
        loadPenaltyKm: settings.loadPenaltyKm,
      },
      now,
      this.gpsOfflineThresholdSec,
    );

    const openTicketIds = openTickets.map((t) => t.id);

    const batchDto = await this.db.transaction(async (tx) => {
      if (openTicketIds.length > 0) {
        const superseded = await tx
          .update(assignmentSuggestions)
          .set({ status: 'SUPERSEDED' })
          .where(
            and(
              inArray(assignmentSuggestions.ticketId, openTicketIds),
              eq(assignmentSuggestions.status, 'PROPOSED'),
            ),
          )
          .returning({ batchId: assignmentSuggestions.batchId });

        const affectedBatchIds = [...new Set(superseded.map((row) => row.batchId))];
        for (const affectedBatchId of affectedBatchIds) {
          const nextStatus = await this.recomputeBatchStatus(affectedBatchId, tx);
          await tx
            .update(assignmentBatches)
            .set({ status: nextStatus, updatedAt: now })
            .where(eq(assignmentBatches.id, affectedBatchId));
        }
      }

      const [batch] = await tx
        .insert(assignmentBatches)
        .values({
          type: 'REDISTRIBUTION',
          status: 'DRAFT',
          runDate,
          triggeredBy: currentUser.userId,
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

    return {
      sourceTechnicianId: technicianId,
      batch: batchDto,
    };
  }

  /**
   * Feature-flagged mid-day `INTRADAY` suggestion hook invoked after a `PENDING` ticket is created.
   * Evaluates checked-in eligible technicians under `dailyCap` using `distanceKm + activeLoad * loadPenaltyKm`.
   * Leaves `ticket.status = 'PENDING'` and sends ZERO push notifications (ADR 0001).
   */
  async suggestForIntradayTicket(
    ticketId: string,
    customerGps: { gpsLat: number | null; gpsLng: number | null },
    triggeredBy: string | null,
  ): Promise<AssignmentSuggestionDto | null> {
    const enabled = this.configService?.get<boolean>('ENABLE_INTRADAY_SUGGESTIONS') ?? false;
    if (!enabled) {
      return null;
    }

    if (customerGps.gpsLat === null || customerGps.gpsLng === null) {
      return null;
    }

    const now = this.clockService?.now() ?? new Date();
    const workHoursStart = this.configService?.get<string>('WORK_HOURS_START') ?? '09:00';
    const workHoursEnd = this.configService?.get<string>('WORK_HOURS_END') ?? '17:00';
    if (!isWithinWorkHours(now, workHoursStart, workHoursEnd, this.timezone)) {
      return null;
    }

    if (!this.attendanceService) {
      throw new Error('AttendanceService is required for intraday suggestions');
    }
    const attendanceService = this.attendanceService;

    const settings = await this.getMorningBatchSettings();
    const gpsOfflineThresholdSec =
      this.configService?.get<number>('GPS_OFFLINE_THRESHOLD_SEC') ?? this.gpsOfflineThresholdSec;
    const runDate = getLocalWorkDate(now, this.timezone);

    const checkedInCandidates = await this.loadCheckedInCandidates(now, attendanceService);
    if (checkedInCandidates.length === 0) {
      return null;
    }

    const output = computeIntradaySuggestion(
      {
        id: ticketId,
        gpsLat: customerGps.gpsLat,
        gpsLng: customerGps.gpsLng,
      },
      checkedInCandidates,
      {
        dailyCap: settings.dailyCap,
        loadPenaltyKm: settings.loadPenaltyKm,
      },
      now,
      gpsOfflineThresholdSec,
    );

    if (!output) {
      return null;
    }

    return this.db.transaction(async (tx) => {
      const [batch] = await tx
        .insert(assignmentBatches)
        .values({
          type: 'INTRADAY',
          status: 'DRAFT',
          runDate,
          triggeredBy,
          technicianSnapshots: output.technicianSnapshots,
          unplacedTicketIds: [],
        })
        .returning();

      const [suggestion] = await tx
        .insert(assignmentSuggestions)
        .values({
          batchId: batch.id,
          ticketId,
          suggestedTechnicianId: output.suggestedTechnicianId,
          scoreDetails: output.scoreDetails,
        })
        .returning();

      return toSuggestionDto(suggestion);
    });
  }
}
