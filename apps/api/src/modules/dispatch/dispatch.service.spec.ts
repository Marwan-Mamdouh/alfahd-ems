import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { eq } from 'drizzle-orm';
import { Role } from '@alfahd/types';
import type { Db } from '../../database/database.module.js';
import { systemSettingHistory, systemSettings, users } from '../../database/schema/index.js';
import type { JwtUser } from '../../auth/strategies/jwt.strategy.js';
import { createPgliteTestDb, type PgliteTestDb } from '../../../test/helpers/pglite-db.js';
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

describe('DispatchService (B1, PGLite)', () => {
  let testDb: PgliteTestDb;
  let db: Db;
  const queue = {
    upsertJobScheduler: vi.fn(),
    removeJobScheduler: vi.fn(),
  };

  let service: DispatchService;

  beforeAll(async () => {
    testDb = await createPgliteTestDb();
    db = testDb.db as unknown as Db;
    service = new DispatchService(db, queue as unknown as Queue);
  });

  beforeEach(async () => {
    vi.clearAllMocks();
    await testDb.reset();
    await db.insert(users).values({
      id: ADMIN.userId,
      name: 'Admin User',
      email: ADMIN.email,
      passwordHash: 'hash',
      role: Role.ADMIN,
      department: 'MANAGEMENT',
      status: 'ACTIVE',
      isActive: true,
    });
  });

  afterAll(async () => {
    await testDb?.close();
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
    const result = await service.getMorningBatchSettings();
    expect(result).toEqual(DEFAULT_MORNING_BATCH_SETTINGS);
  });

  it('updates settings, writes audit history, and calls BullMQ v6 upsertJobScheduler with Africa/Cairo', async () => {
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

    const [persisted] = await db
      .select()
      .from(systemSettings)
      .where(eq(systemSettings.key, MORNING_BATCH_SETTING_KEY));
    expect(persisted?.value).toEqual(updated);

    const history = await db
      .select()
      .from(systemSettingHistory)
      .where(eq(systemSettingHistory.settingKey, MORNING_BATCH_SETTING_KEY));
    expect(history).toHaveLength(1);
    expect(history[0].previousValue).toBeNull();
    expect(history[0].newValue).toEqual(updated);
    expect(history[0].changedBy).toBe(ADMIN.userId);
    expect(history[0].reason).toBe('Updated dispatch shift');

    expect(queue.upsertJobScheduler).toHaveBeenCalledWith(
      MORNING_BATCH_SCHEDULER_ID,
      { pattern: '15 9 * * 0,1,2,3,4', tz: DISPATCH_TIMEZONE },
      { name: 'run-morning-batch', data: { triggeredBy: null } },
    );
  });

  it('removes BullMQ job scheduler when enabled is set to false', async () => {
    queue.upsertJobScheduler.mockResolvedValue({});
    queue.removeJobScheduler.mockResolvedValue(true);

    await service.updateMorningBatchSettings({ enabled: true, reason: 'Initial enable' }, ADMIN);

    const updated = await service.updateMorningBatchSettings(
      { enabled: false, reason: 'Holiday pause' },
      ADMIN,
    );

    expect(updated.enabled).toBe(false);
    expect(queue.removeJobScheduler).toHaveBeenCalledWith(MORNING_BATCH_SCHEDULER_ID);
  });

  it('rejects blank reason with BadRequestException', async () => {
    await expect(
      service.updateMorningBatchSettings({ dailyCap: 5, reason: '   ' }, ADMIN),
    ).rejects.toThrow(BadRequestException);
    const rows = await db.select().from(systemSettings);
    expect(rows).toHaveLength(0);
  });
});
