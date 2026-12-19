import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import type {
  AssignmentBatchDto,
  AssignmentSuggestionDto,
  MorningBatchSettingsDto,
} from '@alfahd/types';
import type { JwtUser } from '../../auth/strategies/jwt.strategy.js';
import type {
  AssignmentBatchRow,
  AssignmentSuggestionRow,
} from '../repository/repositories/dispatch.repository.js';
import { RepositoryService } from '../repository/repository.service.js';
import type { UpdateMorningBatchSettingsDto } from './dto/update-morning-batch-settings.dto.js';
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

/** Converts `{ cronTime: "08:30", weekdays: [0,1,2,3,4] }` into a standard 5-field cron pattern. */
export function buildMorningBatchCronPattern(settings: MorningBatchSettingsDto): string {
  const [hourStr, minuteStr] = settings.cronTime.split(':');
  const hour = Number.parseInt(hourStr, 10);
  const minute = Number.parseInt(minuteStr, 10);
  const uniqueDays = [...new Set(settings.weekdays)].sort((a, b) => a - b);
  return `${minute} ${hour} * * ${uniqueDays.join(',')}`;
}

function formatCairoRunDate(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: DISPATCH_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function getCairoMonthWindowUtc(date: Date = new Date()): { start: Date; end: Date } {
  const [yearStr, monthStr] = formatCairoRunDate(date).split('-');
  const year = Number.parseInt(yearStr, 10);
  const month = Number.parseInt(monthStr, 10);
  const start = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0));
  const end = new Date(Date.UTC(year, month, 1, 0, 0, 0));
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

  constructor(
    private readonly repository: RepositoryService,
    @Optional()
    @InjectQueue(MORNING_BATCH_QUEUE_NAME)
    private readonly morningBatchQueue?: Queue,
  ) {}

  /** Returns the persisted `dispatch.morning_batch` settings, falling back to provisional OI-05 defaults. */
  async getMorningBatchSettings(): Promise<MorningBatchSettingsDto> {
    const row = await this.repository.dispatch.findSettingByKey(MORNING_BATCH_SETTING_KEY);
    if (!row) {
      return { ...DEFAULT_MORNING_BATCH_SETTINGS };
    }

    const raw = row.value as Partial<MorningBatchSettingsDto>;
    return {
      enabled: raw.enabled ?? DEFAULT_MORNING_BATCH_SETTINGS.enabled,
      cronTime: raw.cronTime ?? DEFAULT_MORNING_BATCH_SETTINGS.cronTime,
      weekdays: Array.isArray(raw.weekdays)
        ? raw.weekdays
        : [...DEFAULT_MORNING_BATCH_SETTINGS.weekdays],
      dailyCap: raw.dailyCap ?? DEFAULT_MORNING_BATCH_SETTINGS.dailyCap,
      loadPenaltyKm: raw.loadPenaltyKm ?? DEFAULT_MORNING_BATCH_SETTINGS.loadPenaltyKm,
    };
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

    const { nextSettings } = await this.repository.transaction(async (tx) => {
      const existing = await this.repository.dispatch.findSettingByKey(
        MORNING_BATCH_SETTING_KEY,
        tx,
      );
      const previousValue: MorningBatchSettingsDto = existing
        ? {
            ...DEFAULT_MORNING_BATCH_SETTINGS,
            ...(existing.value as Partial<MorningBatchSettingsDto>),
          }
        : { ...DEFAULT_MORNING_BATCH_SETTINGS };

      const next: MorningBatchSettingsDto = {
        enabled: dto.enabled ?? previousValue.enabled,
        cronTime: dto.cronTime ?? previousValue.cronTime,
        weekdays: dto.weekdays
          ? [...new Set(dto.weekdays)].sort((a, b) => a - b)
          : previousValue.weekdays,
        dailyCap: dto.dailyCap ?? previousValue.dailyCap,
        loadPenaltyKm: dto.loadPenaltyKm ?? previousValue.loadPenaltyKm,
      };

      await this.repository.dispatch.upsertSetting(
        MORNING_BATCH_SETTING_KEY,
        next as unknown as Record<string, unknown>,
        currentUser.userId,
        tx,
      );

      await this.repository.dispatch.insertSettingHistory(
        {
          settingKey: MORNING_BATCH_SETTING_KEY,
          previousValue: existing ? (previousValue as unknown as Record<string, unknown>) : null,
          newValue: next as unknown as Record<string, unknown>,
          changedBy: currentUser.userId,
          reason,
        },
        tx,
      );

      return { nextSettings: next };
    });

    await this.syncMorningBatchScheduler(nextSettings);
    return nextSettings;
  }

  /** Idempotently upserts or removes the BullMQ v6 morning batch job scheduler in `Africa/Cairo` timezone. */
  async syncMorningBatchScheduler(settings: MorningBatchSettingsDto): Promise<void> {
    if (!this.morningBatchQueue) {
      this.logger.warn('Morning batch queue unavailable; skipping scheduler sync');
      return;
    }

    if (!settings.enabled) {
      await this.morningBatchQueue.removeJobScheduler(MORNING_BATCH_SCHEDULER_ID);
      return;
    }

    const pattern = buildMorningBatchCronPattern(settings);
    await this.morningBatchQueue.upsertJobScheduler(
      MORNING_BATCH_SCHEDULER_ID,
      { pattern, tz: DISPATCH_TIMEZONE },
      { name: 'run-morning-batch', data: { triggeredBy: null } },
    );
  }

  /** Runs the deterministic 4-rule morning batch engine and stores `PROPOSED` suggestions (zero ticket mutations, zero push notifications). */
  async runMorningBatch(triggeredBy: string | null): Promise<AssignmentBatchDto> {
    const settings = await this.getMorningBatchSettings();
    const now = new Date();
    const runDate = formatCairoRunDate(now);
    const { start: monthStart, end: monthEnd } = getCairoMonthWindowUtc(now);

    return this.repository.transaction(async (tx) => {
      const [pendingTickets, activeTechs, activeCounts, monthlyInstalls] = await Promise.all([
        this.repository.dispatch.findPendingTicketsWithoutProposedSuggestion(tx),
        this.repository.dispatch.findActiveTechniciansWithWarehouse(tx),
        this.repository.dispatch.countActiveTicketsByTechnician(tx),
        this.repository.dispatch.countMonthlyCompletedInstallsByTechnician(
          monthStart,
          monthEnd,
          tx,
        ),
      ]);

      const output = computeMorningBatch(
        pendingTickets,
        activeTechs.map((tech) => ({
          id: tech.id,
          warehouseId: tech.warehouseId,
          warehouseLat: tech.warehouseLat,
          warehouseLng: tech.warehouseLng,
          activeTicketsCount: activeCounts.get(tech.id) ?? 0,
          monthlyCompletedInstalls: monthlyInstalls.get(tech.id) ?? 0,
        })),
        settings.dailyCap,
      );

      const batch = await this.repository.dispatch.createBatch(
        {
          type: 'MORNING',
          status: 'DRAFT',
          runDate,
          triggeredBy,
          technicianSnapshots: output.technicianSnapshots,
          unplacedTicketIds: output.unplacedTicketIds,
        },
        tx,
      );

      const suggestions = await this.repository.dispatch.insertSuggestions(
        output.suggestions.map((s) => ({
          batchId: batch.id,
          ticketId: s.ticketId,
          suggestedTechnicianId: s.suggestedTechnicianId,
          scoreDetails: s.scoreDetails,
        })),
        tx,
      );

      return toBatchDto(batch, suggestions);
    });
  }

  /** Lists assignment batches newest-first with pagination. */
  async listBatches(page = 1, limit = 20): Promise<{ items: AssignmentBatchDto[]; total: number }> {
    const safePage = Number.isFinite(page) && page >= 1 ? Math.floor(page) : 1;
    const safeLimit = Number.isFinite(limit) && limit >= 1 && limit <= 100 ? Math.floor(limit) : 20;
    const offset = (safePage - 1) * safeLimit;

    const { items, total } = await this.repository.dispatch.findBatchesWithPagination({
      limit: safeLimit,
      offset,
    });

    return {
      items: items.map((row) => toBatchDto(row)),
      total,
    };
  }

  /** Returns a single assignment batch with all of its suggestions, or throws `404`. */
  async getBatchById(id: string): Promise<AssignmentBatchDto> {
    const result = await this.repository.dispatch.findBatchByIdWithSuggestions(id);
    if (!result) {
      throw new NotFoundException('Assignment batch not found');
    }

    return toBatchDto(result.batch, result.suggestions);
  }
}
