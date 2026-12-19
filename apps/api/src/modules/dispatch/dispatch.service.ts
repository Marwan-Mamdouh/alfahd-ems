import { BadRequestException, Injectable, Logger, Optional } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import type { MorningBatchSettingsDto } from '@alfahd/types';
import type { JwtUser } from '../../auth/strategies/jwt.strategy.js';
import { RepositoryService } from '../repository/repository.service.js';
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

/** Converts `{ cronTime: "08:30", weekdays: [0,1,2,3,4] }` into a standard 5-field cron pattern. */
export function buildMorningBatchCronPattern(settings: MorningBatchSettingsDto): string {
  const [hourStr, minuteStr] = settings.cronTime.split(':');
  const hour = Number.parseInt(hourStr, 10);
  const minute = Number.parseInt(minuteStr, 10);
  const uniqueDays = [...new Set(settings.weekdays)].sort((a, b) => a - b);
  return `${minute} ${hour} * * ${uniqueDays.join(',')}`;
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
}
