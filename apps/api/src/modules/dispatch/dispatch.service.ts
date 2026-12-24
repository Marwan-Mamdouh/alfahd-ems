import { BadRequestException, Inject, Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectQueue } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import { eq } from 'drizzle-orm';
import type { MorningBatchSettingsDto } from '@alfahd/types';
import { DRIZZLE, type Db, type DbOrTx } from '../../database/database.module.js';
import { systemSettingHistory, systemSettings } from '../../database/schema/index.js';
import type { JwtUser } from '../../auth/strategies/jwt.strategy.js';
import type { UpdateMorningBatchSettingsDto } from './dto/update-morning-batch-settings.dto.js';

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
}
