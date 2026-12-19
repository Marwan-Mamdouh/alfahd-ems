import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { Role } from '@alfahd/types';
import type { JwtUser } from '../../auth/strategies/jwt.strategy.js';
import type { RepositoryService } from '../repository/repository.service.js';
import {
  DEFAULT_MORNING_BATCH_SETTINGS,
  DISPATCH_TIMEZONE,
  DispatchService,
  MORNING_BATCH_SCHEDULER_ID,
  MORNING_BATCH_SETTING_KEY,
  buildMorningBatchCronPattern,
} from './dispatch.service.js';

const ADMIN: JwtUser = {
  userId: 'aaaa1111-1111-4111-8111-111111111111',
  email: 'admin@alfahd.local',
  role: Role.ADMIN,
  tokenId: 'tok-admin',
};

describe('DispatchService (B1)', () => {
  const dispatchRepo = {
    findSettingByKey: vi.fn(),
    upsertSetting: vi.fn(),
    insertSettingHistory: vi.fn(),
  };
  const queue = {
    upsertJobScheduler: vi.fn(),
    removeJobScheduler: vi.fn(),
  };

  let service: DispatchService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new DispatchService(
      {
        transaction: async (cb: (tx: unknown) => Promise<unknown>) => cb({}),
        dispatch: dispatchRepo,
      } as unknown as RepositoryService,
      queue as unknown as Queue,
    );
  });

  it('builds a standard 5-field cron pattern from cronTime and weekdays', () => {
    expect(
      buildMorningBatchCronPattern({
        enabled: true,
        cronTime: '08:30',
        weekdays: [4, 0, 2, 0],
        dailyCap: 8,
        loadPenaltyKm: 3,
      }),
    ).toBe('30 8 * * 0,2,4');
  });

  it('returns provisional OI-05 defaults when no DB row exists', async () => {
    dispatchRepo.findSettingByKey.mockResolvedValue(null);

    const result = await service.getMorningBatchSettings();
    expect(result).toEqual(DEFAULT_MORNING_BATCH_SETTINGS);
  });

  it('updates settings, writes audit history, and calls BullMQ v6 upsertJobScheduler with Africa/Cairo', async () => {
    dispatchRepo.findSettingByKey.mockResolvedValue(null);
    dispatchRepo.upsertSetting.mockResolvedValue({});
    dispatchRepo.insertSettingHistory.mockResolvedValue({});
    queue.upsertJobScheduler.mockResolvedValue({});

    const updated = await service.updateMorningBatchSettings(
      {
        cronTime: '09:15',
        weekdays: [0, 1, 2, 3, 4],
        dailyCap: 10,
        loadPenaltyKm: 4,
        reason: 'Updated dispatch shift',
      },
      ADMIN,
    );

    expect(updated).toEqual({
      enabled: true,
      cronTime: '09:15',
      weekdays: [0, 1, 2, 3, 4],
      dailyCap: 10,
      loadPenaltyKm: 4,
    });
    expect(dispatchRepo.upsertSetting).toHaveBeenCalledWith(
      MORNING_BATCH_SETTING_KEY,
      updated,
      ADMIN.userId,
      expect.anything(),
    );
    expect(dispatchRepo.insertSettingHistory).toHaveBeenCalledWith(
      expect.objectContaining({
        settingKey: MORNING_BATCH_SETTING_KEY,
        previousValue: null,
        newValue: updated,
        changedBy: ADMIN.userId,
        reason: 'Updated dispatch shift',
      }),
      expect.anything(),
    );
    expect(queue.upsertJobScheduler).toHaveBeenCalledWith(
      MORNING_BATCH_SCHEDULER_ID,
      { pattern: '15 9 * * 0,1,2,3,4', tz: DISPATCH_TIMEZONE },
      { name: 'run-morning-batch', data: { triggeredBy: null } },
    );
  });

  it('removes BullMQ job scheduler when enabled is set to false', async () => {
    dispatchRepo.findSettingByKey.mockResolvedValue({
      value: DEFAULT_MORNING_BATCH_SETTINGS,
    });
    dispatchRepo.upsertSetting.mockResolvedValue({});
    dispatchRepo.insertSettingHistory.mockResolvedValue({});
    queue.removeJobScheduler.mockResolvedValue(true);

    const updated = await service.updateMorningBatchSettings(
      { enabled: false, reason: 'Holiday pause' },
      ADMIN,
    );

    expect(updated.enabled).toBe(false);
    expect(queue.removeJobScheduler).toHaveBeenCalledWith(MORNING_BATCH_SCHEDULER_ID);
    expect(queue.upsertJobScheduler).not.toHaveBeenCalled();
  });

  it('rejects blank reason with BadRequestException', async () => {
    await expect(
      service.updateMorningBatchSettings({ dailyCap: 5, reason: '   ' }, ADMIN),
    ).rejects.toThrow(BadRequestException);
    expect(dispatchRepo.upsertSetting).not.toHaveBeenCalled();
  });
});
