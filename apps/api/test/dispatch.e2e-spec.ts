import type { INestApplication } from '@nestjs/common';
import { getQueueToken } from '@nestjs/bullmq';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Role, type AssignmentBatchDto, type MorningBatchSettingsDto } from '@alfahd/types';
import { setupTestApp, getAuthHeader } from './test-utils.js';
import { envelopeData } from './utils/supertest.util.js';
import { createPgliteTestDb, type PgliteTestDb } from './helpers/pglite-db.js';
import { DRIZZLE, DRIZZLE_POOL, type Db } from '../src/database/database.module.js';
import {
  assignmentBatches,
  assignmentSuggestions,
  customers,
  systemSettingHistory,
  tickets,
  users,
  warehouses,
} from '../src/database/schema/index.js';
import {
  DEFAULT_MORNING_BATCH_SETTINGS,
  DISPATCH_TIMEZONE,
  MORNING_BATCH_QUEUE_NAME,
  MORNING_BATCH_SCHEDULER_ID,
  MORNING_BATCH_SETTING_KEY,
} from '../src/modules/dispatch/dispatch.service.js';
import { NotificationsService } from '../src/notifications/notifications.service.js';

describe('Dispatch Settings (e2e, B1, PGLite)', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let testDb: PgliteTestDb;

  const ADMIN_ID = 'aaaa1111-1111-4111-8111-111111111111';
  const CS_ID = 'bbbb1111-1111-4111-8111-111111111111';
  const TECH_ID = 'cccc1111-1111-4111-8111-111111111111';

  const upsertJobScheduler = vi.fn(async () => ({}));
  const removeJobScheduler = vi.fn(async () => true);

  beforeAll(async () => {
    testDb = await createPgliteTestDb();
    const setup = await setupTestApp({
      overrideProviders: [
        { provide: DRIZZLE, useValue: testDb.db },
        { provide: DRIZZLE_POOL, useValue: { end: async () => undefined } },
        {
          provide: getQueueToken(MORNING_BATCH_QUEUE_NAME),
          useValue: { upsertJobScheduler, removeJobScheduler },
        },
      ],
    });
    app = setup.app;
    jwtService = setup.moduleFixture.get(JwtService);
  });

  beforeEach(async () => {
    upsertJobScheduler.mockClear();
    removeJobScheduler.mockClear();
    await testDb.reset();

    const db = testDb.db as unknown as Db;
    await db.insert(users).values([
      {
        id: ADMIN_ID,
        name: 'Admin',
        email: 'admin@alfahd.local',
        passwordHash: 'hash',
        role: Role.ADMIN,
        department: 'MANAGEMENT',
        status: 'ACTIVE',
        isActive: true,
      },
      {
        id: CS_ID,
        name: 'CS User',
        email: 'cs@alfahd.local',
        passwordHash: 'hash',
        role: Role.CS,
        department: 'CUSTOMER_SERVICE',
        status: 'ACTIVE',
        isActive: true,
      },
      {
        id: TECH_ID,
        name: 'Tech User',
        email: 'tech@alfahd.local',
        passwordHash: 'hash',
        role: Role.TECHNICIAN,
        department: 'TECHNICAL',
        status: 'ACTIVE',
        isActive: true,
      },
    ]);
  });

  afterAll(async () => {
    await app.close();
    await testDb?.close();
  });

  it('returns default OI-05 settings for ADMIN and CS, and 403 for TECHNICIAN', async () => {
    const adminHeader = getAuthHeader(jwtService, Role.ADMIN, ADMIN_ID);
    const csHeader = getAuthHeader(jwtService, Role.CS, CS_ID);
    const techHeader = getAuthHeader(jwtService, Role.TECHNICIAN, TECH_ID);

    const adminRes = await request(app.getHttpServer())
      .get('/dispatch/settings/morning-batch')
      .set(adminHeader)
      .expect(200);
    expect(envelopeData<MorningBatchSettingsDto>(adminRes)).toEqual(DEFAULT_MORNING_BATCH_SETTINGS);

    const csRes = await request(app.getHttpServer())
      .get('/dispatch/settings/morning-batch')
      .set(csHeader)
      .expect(200);
    expect(envelopeData<MorningBatchSettingsDto>(csRes)).toEqual(DEFAULT_MORNING_BATCH_SETTINGS);

    await request(app.getHttpServer())
      .get('/dispatch/settings/morning-batch')
      .set(techHeader)
      .expect(403);
  });

  it('allows ADMIN to update settings, writes audit history, and syncs BullMQ scheduler', async () => {
    const adminHeader = getAuthHeader(jwtService, Role.ADMIN, ADMIN_ID);
    const csHeader = getAuthHeader(jwtService, Role.CS, CS_ID);
    const techHeader = getAuthHeader(jwtService, Role.TECHNICIAN, TECH_ID);

    await request(app.getHttpServer())
      .patch('/dispatch/settings/morning-batch')
      .set(csHeader)
      .send({ dailyCap: 5, reason: 'Unauthorized attempt' })
      .expect(403);

    await request(app.getHttpServer())
      .patch('/dispatch/settings/morning-batch')
      .set(techHeader)
      .send({ dailyCap: 5, reason: 'Unauthorized tech attempt' })
      .expect(403);

    await request(app.getHttpServer())
      .patch('/dispatch/settings/morning-batch')
      .set(adminHeader)
      .send({ cronTime: '25:99', reason: 'Bad time' })
      .expect(400);

    await request(app.getHttpServer())
      .patch('/dispatch/settings/morning-batch')
      .set(adminHeader)
      .send({ dailyCap: 6 })
      .expect(400);

    await request(app.getHttpServer())
      .patch('/dispatch/settings/morning-batch')
      .set(adminHeader)
      .send({ dailyCap: 6, reason: '   ' })
      .expect(400);

    const updateRes = await request(app.getHttpServer())
      .patch('/dispatch/settings/morning-batch')
      .set(adminHeader)
      .send({ cronTime: '08:30', dailyCap: 6, reason: 'Ramadan schedule' })
      .expect(200);

    const updated = envelopeData<MorningBatchSettingsDto>(updateRes);
    expect(updated.cronTime).toBe('08:30');
    expect(updated.dailyCap).toBe(6);

    const db = testDb.db as unknown as Db;
    const history = await db.select().from(systemSettingHistory);
    expect(history).toHaveLength(1);
    expect(history[0].settingKey).toBe(MORNING_BATCH_SETTING_KEY);
    expect(history[0].previousValue).toBeNull();
    expect(history[0].newValue).toEqual(updated);
    expect(history[0].changedBy).toBe(ADMIN_ID);
    expect(history[0].reason).toBe('Ramadan schedule');

    expect(upsertJobScheduler).toHaveBeenCalledTimes(1);
    expect(upsertJobScheduler).toHaveBeenCalledWith(
      MORNING_BATCH_SCHEDULER_ID,
      { pattern: '30 8 * * 0,1,2,3,4', tz: DISPATCH_TIMEZONE },
      { name: 'run-morning-batch', data: { triggeredBy: null } },
    );
  });

  it('enforces at most one PROPOSED suggestion per ticket_id via DB partial unique index', async () => {
    const db = testDb.db as unknown as Db;
    const customerId = '11111111-1111-4111-8111-111111111111';
    const ticketId = '22222222-2222-4222-8222-222222222222';
    const batchId = '33333333-3333-4333-8333-333333333333';

    await db.insert(customers).values({
      id: customerId,
      name: 'Test Customer',
      phone: '+201000000001',
      address: 'Cairo',
      status: 'ACTIVE',
    });
    await db.insert(tickets).values({
      id: ticketId,
      ticketNumber: 'TCK-20261221-0001',
      customerId,
      type: 'INSTALLATION',
      priority: 'MEDIUM',
      status: 'PENDING',
      description: 'Install fiber',
      createdByUserId: CS_ID,
    });
    await db.insert(assignmentBatches).values({
      id: batchId,
      type: 'MORNING',
      runDate: '2026-12-21',
      status: 'DRAFT',
      triggeredBy: ADMIN_ID,
    });

    await db.insert(assignmentSuggestions).values({
      batchId,
      ticketId,
      suggestedTechnicianId: TECH_ID,
      status: 'PROPOSED',
      scoreDetails: {
        rule: 'closest_eligible',
        monthlyInstalls: 0,
        activeLoad: 0,
        distanceKm: 1.5,
        warehouseFallback: false,
      },
    });

    await expect(
      db.insert(assignmentSuggestions).values({
        batchId,
        ticketId,
        suggestedTechnicianId: TECH_ID,
        status: 'PROPOSED',
        scoreDetails: {
          rule: 'duplicate_proposed',
          monthlyInstalls: 1,
          activeLoad: 1,
          distanceKm: 2.0,
          warehouseFallback: false,
        },
      }),
    ).rejects.toThrow();
  });

  it('triggers a morning batch run, lists batches, fetches detail, and denies TECHNICIAN (B2)', async () => {
    const db = testDb.db as unknown as Db;
    const warehouseId = '44444444-4444-4444-8444-444444444444';
    const customerId = '55555555-5555-4555-8555-555555555555';
    const tech2Id = '66666666-6666-4666-8666-666666666666';

    await db.insert(warehouses).values({
      id: warehouseId,
      name: 'Main WH',
      gpsLat: 30.04,
      gpsLng: 31.23,
      isActive: true,
    });
    await db.insert(users).values({
      id: tech2Id,
      name: 'Eligible Tech',
      email: 'tech2@alfahd.local',
      passwordHash: 'hash',
      role: Role.TECHNICIAN,
      department: 'TECHNICAL',
      status: 'ACTIVE',
      isActive: true,
      assignedWarehouseId: warehouseId,
    });
    await db.insert(customers).values({
      id: customerId,
      name: 'Batch Customer',
      phone: '+201000000002',
      address: 'Cairo',
      gpsLat: 30.05,
      gpsLng: 31.24,
      status: 'ACTIVE',
    });
    await db.insert(tickets).values({
      ticketNumber: 'TCK-20261221-0002',
      customerId,
      type: 'INSTALLATION',
      priority: 'HIGH',
      status: 'PENDING',
      description: 'Install fiber',
      createdByUserId: CS_ID,
    });

    const csHeader = getAuthHeader(jwtService, Role.CS, CS_ID);
    const techHeader = getAuthHeader(jwtService, Role.TECHNICIAN, TECH_ID);

    await request(app.getHttpServer())
      .post('/dispatch/batches/morning/run')
      .set(techHeader)
      .expect(403);

    const pushSpy = vi.spyOn(NotificationsService.prototype, 'enqueuePush');
    const runRes = await request(app.getHttpServer())
      .post('/dispatch/batches/morning/run')
      .set(csHeader)
      .expect(201);
    expect(pushSpy).not.toHaveBeenCalled();
    pushSpy.mockRestore();

    const batch = envelopeData<AssignmentBatchDto>(runRes);
    expect(batch.type).toBe('MORNING');
    expect(batch.status).toBe('DRAFT');
    expect(batch.suggestions).toHaveLength(1);

    await request(app.getHttpServer())
      .get('/dispatch/batches?page=1&limit=10')
      .set(techHeader)
      .expect(403);

    const listRes = await request(app.getHttpServer())
      .get(`/dispatch/batches?type=MORNING&status=DRAFT&runDate=${batch.runDate}&page=1&limit=10`)
      .set(csHeader)
      .expect(200);
    const list = envelopeData<{ items: AssignmentBatchDto[]; total: number }>(listRes);
    expect(list.total).toBe(1);

    const emptyListRes = await request(app.getHttpServer())
      .get('/dispatch/batches?type=MORNING&status=DRAFT&runDate=2000-01-01')
      .set(csHeader)
      .expect(200);
    expect(envelopeData<{ items: AssignmentBatchDto[]; total: number }>(emptyListRes).total).toBe(
      0,
    );

    await request(app.getHttpServer())
      .get('/dispatch/batches?runDate=2026-02-31')
      .set(csHeader)
      .expect(400);

    await request(app.getHttpServer())
      .get('/dispatch/batches/not-a-uuid')
      .set(csHeader)
      .expect(400);

    await request(app.getHttpServer())
      .get('/dispatch/batches/99999999-9999-4999-8999-999999999999')
      .set(csHeader)
      .expect(404);

    await request(app.getHttpServer())
      .get(`/dispatch/batches/${batch.id}`)
      .set(techHeader)
      .expect(403);

    const detailRes = await request(app.getHttpServer())
      .get(`/dispatch/batches/${batch.id}`)
      .set(csHeader)
      .expect(200);
    expect(envelopeData<AssignmentBatchDto>(detailRes).suggestions).toHaveLength(1);

    const adminHeader = getAuthHeader(jwtService, Role.ADMIN, ADMIN_ID);
    const adminRunRes = await request(app.getHttpServer())
      .post('/dispatch/batches/morning/run')
      .set(adminHeader)
      .expect(201);
    const adminBatch = envelopeData<AssignmentBatchDto>(adminRunRes);
    expect(adminBatch.type).toBe('MORNING');
    expect(adminBatch.status).toBe('DRAFT');

    const adminListRes = await request(app.getHttpServer())
      .get('/dispatch/batches?page=1&limit=10')
      .set(adminHeader)
      .expect(200);
    expect(envelopeData<{ items: AssignmentBatchDto[]; total: number }>(adminListRes).total).toBe(
      2,
    );

    const adminDetailRes = await request(app.getHttpServer())
      .get(`/dispatch/batches/${adminBatch.id}`)
      .set(adminHeader)
      .expect(200);
    expect(envelopeData<AssignmentBatchDto>(adminDetailRes).id).toBe(adminBatch.id);
  });
});
