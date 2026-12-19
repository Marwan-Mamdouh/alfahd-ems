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
    findPendingTicketsWithoutProposedSuggestion: vi.fn(),
    findActiveTechniciansWithWarehouse: vi.fn(),
    countActiveTicketsByTechnician: vi.fn(),
    countMonthlyCompletedInstallsByTechnician: vi.fn(),
    createBatch: vi.fn(),
    insertSuggestions: vi.fn(),
    findBatchesWithPagination: vi.fn(),
    findBatchByIdWithSuggestions: vi.fn(),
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

  it('runMorningBatch persists DRAFT batch and PROPOSED suggestions without mutating tickets', async () => {
    dispatchRepo.findSettingByKey.mockResolvedValue(null);
    dispatchRepo.findPendingTicketsWithoutProposedSuggestion.mockResolvedValue([
      {
        id: 'ticket-1',
        type: 'INSTALLATION',
        priority: 'HIGH',
        createdAt: new Date('2026-12-19T06:00:00.000Z'),
        gpsLat: 30.05,
        gpsLng: 31.24,
      },
    ]);
    dispatchRepo.findActiveTechniciansWithWarehouse.mockResolvedValue([
      { id: 'tech-1', warehouseId: 'wh-1', warehouseLat: 30.04, warehouseLng: 31.23 },
    ]);
    dispatchRepo.countActiveTicketsByTechnician.mockResolvedValue(new Map([['tech-1', 1]]));
    dispatchRepo.countMonthlyCompletedInstallsByTechnician.mockResolvedValue(
      new Map([['tech-1', 2]]),
    );
    const now = new Date('2026-12-19T08:00:00.000Z');
    dispatchRepo.createBatch.mockImplementation(async (data) => ({
      id: 'batch-1',
      ...data,
      createdAt: now,
      updatedAt: now,
    }));
    dispatchRepo.insertSuggestions.mockImplementation(async (rows) =>
      rows.map((r: Record<string, unknown>) => ({
        id: 'sug-1',
        ...r,
        confirmedTechnicianId: null,
        status: 'PROPOSED',
        overrideReason: null,
        decidedBy: null,
        decidedAt: null,
        createdAt: now,
      })),
    );

    const batch = await service.runMorningBatch(ADMIN.userId);
    expect(batch.type).toBe('MORNING');
    expect(batch.status).toBe('DRAFT');
    expect(batch.suggestions).toHaveLength(1);
    expect(batch.suggestions![0].suggestedTechnicianId).toBe('tech-1');
    expect(batch.technicianSnapshots['tech-1']).toEqual({
      monthlyCompletedInstalls: 2,
      activeLoadAtRun: 1,
      warehouseId: 'wh-1',
    });
  });
});
