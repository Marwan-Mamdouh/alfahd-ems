import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { getQueueToken } from '@nestjs/bullmq';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Role, type MorningBatchSettingsDto } from '@alfahd/types';
import { setupTestApp, getAuthHeader } from './test-utils.js';
import { envelopeData } from './utils/supertest.util.js';
import { RepositoryService } from '../src/modules/repository/repository.service.js';
import {
  DEFAULT_MORNING_BATCH_SETTINGS,
  DISPATCH_TIMEZONE,
  MORNING_BATCH_QUEUE_NAME,
  MORNING_BATCH_SCHEDULER_ID,
} from '../src/modules/dispatch/dispatch.service.js';
import type { SystemSetting, SystemSettingHistory } from '../src/database/schema/index.js';

describe('Dispatch Settings (e2e, B1)', () => {
  let app: INestApplication;
  let jwtService: JwtService;

  let settingsStore = new Map<string, SystemSetting>();
  let historyStore: SystemSettingHistory[] = [];
  const upsertJobSchedulerSpy = vi.fn(async () => ({}));
  const removeJobSchedulerSpy = vi.fn(async () => true);

  const mockRepositoryService = {
    transaction: async (cb: (tx: unknown) => Promise<unknown>) => cb({}),
    dispatch: {
      findSettingByKey: async (key: string) => settingsStore.get(key) ?? null,
      upsertSetting: async (key: string, value: Record<string, unknown>, updatedBy: string) => {
        const row: SystemSetting = {
          id: settingsStore.get(key)?.id ?? randomUUID(),
          key,
          value,
          updatedBy,
          updatedAt: new Date('2026-12-19T08:00:00.000Z'),
        };
        settingsStore.set(key, row);
        return row;
      },
      insertSettingHistory: async (data: Omit<SystemSettingHistory, 'id' | 'createdAt'>) => {
        const row: SystemSettingHistory = {
          id: randomUUID(),
          ...data,
          createdAt: new Date('2026-12-19T08:00:00.000Z'),
        };
        historyStore.push(row);
        return row;
      },
    },
  };

  beforeAll(async () => {
    const setup = await setupTestApp({
      overrideProviders: [
        { provide: RepositoryService, useValue: mockRepositoryService },
        {
          provide: getQueueToken(MORNING_BATCH_QUEUE_NAME),
          useValue: {
            upsertJobScheduler: upsertJobSchedulerSpy,
            removeJobScheduler: removeJobSchedulerSpy,
          },
        },
      ],
    });
    app = setup.app;
    jwtService = setup.moduleFixture.get(JwtService);
  });

  beforeEach(() => {
    settingsStore = new Map();
    historyStore = [];
    upsertJobSchedulerSpy.mockClear();
    removeJobSchedulerSpy.mockClear();
  });

  afterAll(async () => {
    await app.close();
  });

  it('returns default OI-05 settings for ADMIN and CS, and 403 for TECHNICIAN', async () => {
    const csHeader = getAuthHeader(jwtService, Role.CS);
    const techHeader = getAuthHeader(jwtService, Role.TECHNICIAN);

    const res = await request(app.getHttpServer())
      .get('/dispatch/settings/morning-batch')
      .set(csHeader)
      .expect(200);
    expect(envelopeData<MorningBatchSettingsDto>(res)).toEqual(DEFAULT_MORNING_BATCH_SETTINGS);

    await request(app.getHttpServer())
      .get('/dispatch/settings/morning-batch')
      .set(techHeader)
      .expect(403);
  });

  it('allows ADMIN to update settings, writes audit history, and syncs BullMQ scheduler', async () => {
    const adminHeader = getAuthHeader(jwtService, Role.ADMIN);
    const csHeader = getAuthHeader(jwtService, Role.CS);

    // CS cannot update settings
    await request(app.getHttpServer())
      .patch('/dispatch/settings/morning-batch')
      .set(csHeader)
      .send({ dailyCap: 5, reason: 'Unauthorized attempt' })
      .expect(403);

    // Invalid cronTime or blank reason rejected (400)
    await request(app.getHttpServer())
      .patch('/dispatch/settings/morning-batch')
      .set(adminHeader)
      .send({ cronTime: '25:99', reason: 'Bad time' })
      .expect(400);

    await request(app.getHttpServer())
      .patch('/dispatch/settings/morning-batch')
      .set(adminHeader)
      .send({ dailyCap: 6, reason: '   ' })
      .expect(400);

    const res = await request(app.getHttpServer())
      .patch('/dispatch/settings/morning-batch')
      .set(adminHeader)
      .send({ cronTime: '08:30', dailyCap: 10, reason: 'Adjust morning schedule' })
      .expect(200);

    expect(envelopeData<MorningBatchSettingsDto>(res)).toEqual({
      ...DEFAULT_MORNING_BATCH_SETTINGS,
      cronTime: '08:30',
      dailyCap: 10,
    });
    expect(historyStore).toHaveLength(1);
    expect(upsertJobSchedulerSpy).toHaveBeenCalledWith(
      MORNING_BATCH_SCHEDULER_ID,
      { pattern: '30 8 * * 0,1,2,3,4', tz: DISPATCH_TIMEZONE },
      { name: 'run-morning-batch', data: { triggeredBy: null } },
    );
  });
});
