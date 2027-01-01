import type { INestApplication } from '@nestjs/common';
import { getQueueToken } from '@nestjs/bullmq';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  Role,
  type AssignmentBatchDto,
  type AssignmentSuggestionDto,
  type MorningBatchSettingsDto,
  type RedistributionPreviewResponseDto,
  type SendPushJobPayload,
} from '@alfahd/types';
import { eq } from 'drizzle-orm';
import { setupTestApp, getAuthHeader } from './test-utils.js';
import { envelopeData } from './utils/supertest.util.js';
import { createPgliteTestDb, type PgliteTestDb } from './helpers/pglite-db.js';
import { DRIZZLE, DRIZZLE_POOL, type Db } from '../src/database/database.module.js';
import {
  assignmentBatches,
  assignmentSuggestions,
  attendanceRecords,
  customers,
  ipAddresses,
  systemSettingHistory,
  technicianLocations,
  tickets,
  users,
  warehouses,
} from '../src/database/schema/index.js';
import { getLocalWorkDate } from '../src/common/services/clock.service.js';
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
      gpsLat: 30.0444,
      gpsLng: 31.2357,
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

  it('confirms, overrides (requiring overrideReason), and rejects batch suggestions with grouped BATCH_CONFIRMED and URGENT_ASSIGNED pushes', async () => {
    const db = testDb.db as unknown as Db;
    const warehouseId = '44444444-4444-4444-8444-444444444444';
    const customerId = '55555555-5555-4555-8555-555555555555';
    const techAId = '66666666-6666-4666-8666-666666666666';
    const techBId = '77777777-7777-4777-8777-777777777777';

    await db.insert(warehouses).values({
      id: warehouseId,
      name: 'Main WH',
      gpsLat: 30.04,
      gpsLng: 31.23,
      isActive: true,
    });
    await db.insert(users).values([
      {
        id: techAId,
        name: 'Tech A',
        email: 'techa@alfahd.local',
        passwordHash: 'hash',
        role: Role.TECHNICIAN,
        department: 'TECHNICAL',
        status: 'ACTIVE',
        isActive: true,
        assignedWarehouseId: warehouseId,
      },
      {
        id: techBId,
        name: 'Tech B',
        email: 'techb@alfahd.local',
        passwordHash: 'hash',
        role: Role.TECHNICIAN,
        department: 'TECHNICAL',
        status: 'ACTIVE',
        isActive: true,
        assignedWarehouseId: warehouseId,
      },
    ]);
    await db.insert(customers).values({
      id: customerId,
      name: 'Batch Customer',
      phone: '+201000000020',
      address: 'Cairo',
      gpsLat: 30.05,
      gpsLng: 31.24,
      status: 'ACTIVE',
    });

    const t1Id = '88881111-1111-4111-8111-111111111111';
    const t2Id = '88882222-2222-4222-8222-222222222222';
    const t3Id = '88883333-3333-4333-8333-333333333333';
    await db.insert(tickets).values([
      {
        id: t1Id,
        ticketNumber: 'TCK-20261229-0001',
        customerId,
        type: 'INSTALLATION',
        priority: 'URGENT',
        status: 'PENDING',
        description: 'Urgent install',
        createdByUserId: CS_ID,
      },
      {
        id: t2Id,
        ticketNumber: 'TCK-20261229-0002',
        customerId,
        type: 'INSTALLATION',
        priority: 'MEDIUM',
        status: 'PENDING',
        description: 'Regular install',
        createdByUserId: CS_ID,
      },
      {
        id: t3Id,
        ticketNumber: 'TCK-20261229-0003',
        customerId,
        type: 'MAINTENANCE',
        priority: 'LOW',
        status: 'PENDING',
        description: 'Maintenance',
        createdByUserId: CS_ID,
      },
    ]);

    const csHeader = getAuthHeader(jwtService, Role.CS, CS_ID);
    const runRes = await request(app.getHttpServer())
      .post('/dispatch/batches/morning/run')
      .set(csHeader)
      .expect(201);
    const batch = envelopeData<AssignmentBatchDto>(runRes);
    expect(batch.suggestions).toHaveLength(3);

    const [s1, s2, s3] = batch.suggestions!;

    // Reject override without non-blank overrideReason
    await request(app.getHttpServer())
      .post(`/dispatch/batches/${batch.id}/confirm`)
      .set(csHeader)
      .send({
        decisions: [
          {
            suggestionId: s2.id,
            decision: 'CONFIRMED',
            overrideTechnicianId: techAId,
            overrideReason: '   ',
          },
        ],
      })
      .expect(400);

    // Partial confirm: confirm s1, override s2 -> techAId
    const pushSpy = vi.spyOn(NotificationsService.prototype, 'enqueuePush').mockResolvedValue();
    try {
      const partialRes = await request(app.getHttpServer())
        .post(`/dispatch/batches/${batch.id}/confirm`)
        .set(csHeader)
        .send({
          decisions: [
            { suggestionId: s1.id, decision: 'CONFIRMED' },
            {
              suggestionId: s2.id,
              decision: 'CONFIRMED',
              overrideTechnicianId: techAId,
              overrideReason: 'Closer to site',
            },
          ],
        })
        .expect(200);

      const partialBatch = envelopeData<AssignmentBatchDto>(partialRes);
      expect(partialBatch.status).toBe('PARTIAL');

      expect(pushSpy).toHaveBeenCalledTimes(1);
      const jobs = pushSpy.mock.calls[0][0] as SendPushJobPayload[];
      const batchPushes = jobs.filter((j) => j.type === 'BATCH_CONFIRMED');
      const urgentPushes = jobs.filter((j) => j.type === 'URGENT_ASSIGNED');
      expect(urgentPushes).toHaveLength(1);
      expect(urgentPushes[0].data.ticketId).toBe(t1Id);
      expect(batchPushes.length).toBeGreaterThanOrEqual(1);
      for (const job of batchPushes) {
        expect(job.data.batchId).toBe(batch.id);
      }

      // Verify single-row decision endpoint rejects s3 and completes the batch
      pushSpy.mockClear();
      const rejectRes = await request(app.getHttpServer())
        .post(`/dispatch/suggestions/${s3.id}/decision`)
        .set(csHeader)
        .send({ decision: 'REJECTED' })
        .expect(200);
      expect(envelopeData<AssignmentSuggestionDto>(rejectRes).status).toBe('REJECTED');
      expect(pushSpy).not.toHaveBeenCalled();

      const afterRes = await request(app.getHttpServer())
        .get(`/dispatch/batches/${batch.id}`)
        .set(csHeader)
        .expect(200);
      expect(envelopeData<AssignmentBatchDto>(afterRes).status).toBe('COMPLETED');
    } finally {
      pushSpy.mockRestore();
    }
  });

  it('previews and confirms bulk redistribution with IN_PROGRESS -> ASSIGNED, IP preserved, and dual push notifications', async () => {
    const db = testDb.db as unknown as Db;
    const warehouseId = '44444444-4444-4444-8444-444444444444';
    const customerId = '55555555-5555-4555-8555-555555555555';
    const ipId = '99991111-1111-4111-8111-111111111111';
    const sourceTechId = '66666666-6666-4666-8666-666666666666';
    const checkedInTechId = '77777777-7777-4777-8777-777777777777';
    const notCheckedInTechId = '77778888-8888-4888-8888-888888888888';
    const tktId = '88884444-4444-4444-8444-444444444444';
    const todayCairo = getLocalWorkDate(new Date(), DISPATCH_TIMEZONE);

    await db.insert(warehouses).values({
      id: warehouseId,
      name: 'Main WH',
      gpsLat: 30.04,
      gpsLng: 31.23,
      isActive: true,
    });
    await db.insert(users).values([
      {
        id: sourceTechId,
        name: 'Source Tech',
        email: 'source@alfahd.local',
        passwordHash: 'hash',
        role: Role.TECHNICIAN,
        department: 'TECHNICAL',
        status: 'ON_LEAVE',
        isActive: true,
        assignedWarehouseId: warehouseId,
      },
      {
        id: checkedInTechId,
        name: 'Checked In Tech',
        email: 'checkedin@alfahd.local',
        passwordHash: 'hash',
        role: Role.TECHNICIAN,
        department: 'TECHNICAL',
        status: 'ACTIVE',
        isActive: true,
        assignedWarehouseId: warehouseId,
      },
      {
        id: notCheckedInTechId,
        name: 'Offline Tech',
        email: 'offline@alfahd.local',
        passwordHash: 'hash',
        role: Role.TECHNICIAN,
        department: 'TECHNICAL',
        status: 'ACTIVE',
        isActive: true,
        assignedWarehouseId: warehouseId,
      },
    ]);
    await db.insert(attendanceRecords).values({
      userId: checkedInTechId,
      workDate: todayCairo,
      checkInAt: new Date(),
      checkInLat: 30.04,
      checkInLng: 31.23,
      checkInDistanceM: 10,
      status: 'ON_TIME',
    });
    await db.insert(technicianLocations).values({
      technicianId: checkedInTechId,
      lat: 30.05,
      lng: 31.24,
      updatedAt: new Date(),
    });
    await db.insert(customers).values({
      id: customerId,
      name: 'Redistribute Customer',
      phone: '+201000000030',
      address: 'Cairo',
      gpsLat: 30.05,
      gpsLng: 31.24,
      status: 'ACTIVE',
    });
    await db.insert(ipAddresses).values({
      id: ipId,
      address: '10.0.0.50',
      status: 'RESERVED',
      isArchived: false,
    });
    await db.insert(tickets).values({
      id: tktId,
      ticketNumber: 'TCK-20261229-0010',
      customerId,
      type: 'INSTALLATION',
      priority: 'HIGH',
      status: 'IN_PROGRESS',
      description: 'In progress install',
      assignedTechnicianId: sourceTechId,
      assignedIpId: ipId,
      assignedAt: new Date(),
      startedAt: new Date(),
      createdByUserId: CS_ID,
    });

    const csHeader = getAuthHeader(jwtService, Role.CS, CS_ID);
    const pushSpy = vi.spyOn(NotificationsService.prototype, 'enqueuePush').mockResolvedValue();
    try {
      const previewRes = await request(app.getHttpServer())
        .post(`/dispatch/redistribute/${sourceTechId}/preview`)
        .set(csHeader)
        .expect(201);

      const preview = envelopeData<RedistributionPreviewResponseDto>(previewRes);
      expect(preview.sourceTechnicianId).toBe(sourceTechId);
      expect(preview.batch.type).toBe('REDISTRIBUTION');
      expect(preview.batch.suggestions).toHaveLength(1);
      expect(preview.batch.suggestions![0].suggestedTechnicianId).toBe(checkedInTechId);
      expect(pushSpy).not.toHaveBeenCalled();

      // Ticket MUST NOT be mutated on preview
      const [beforeConfirm] = await db.select().from(tickets).where(eq(tickets.id, tktId));
      expect(beforeConfirm.status).toBe('IN_PROGRESS');
      expect(beforeConfirm.assignedTechnicianId).toBe(sourceTechId);

      // Confirm redistribution
      await request(app.getHttpServer())
        .post(`/dispatch/batches/${preview.batch.id}/confirm`)
        .set(csHeader)
        .send({
          decisions: [
            {
              suggestionId: preview.batch.suggestions![0].id,
              decision: 'CONFIRMED',
            },
          ],
        })
        .expect(200);

      const [afterConfirm] = await db.select().from(tickets).where(eq(tickets.id, tktId));
      expect(afterConfirm.status).toBe('ASSIGNED');
      expect(afterConfirm.startedAt).toBeNull();
      expect(afterConfirm.assignedTechnicianId).toBe(checkedInTechId);
      expect(afterConfirm.assignedIpId).toBe(ipId);

      expect(pushSpy).toHaveBeenCalledTimes(1);
      const jobs = pushSpy.mock.calls[0][0] as SendPushJobPayload[];
      expect(jobs.map((j) => j.type).sort()).toEqual([
        'TICKET_REASSIGNED_IN',
        'TICKET_REASSIGNED_OUT',
      ]);
      expect(jobs.find((j) => j.type === 'TICKET_REASSIGNED_OUT')?.recipientUserId).toBe(
        sourceTechId,
      );
      expect(jobs.find((j) => j.type === 'TICKET_REASSIGNED_IN')?.recipientUserId).toBe(
        checkedInTechId,
      );
    } finally {
      pushSpy.mockRestore();
    }
  });

  it('supersedes open PROPOSED suggestions when directly assigning or cancelling a ticket', async () => {
    const db = testDb.db as unknown as Db;
    const warehouseId = '44444444-4444-4444-8444-444444444444';
    const customerId = '55555555-5555-4555-8555-555555555555';
    const techAId = '66666666-6666-4666-8666-666666666666';
    const tAssignId = '88885555-5555-4555-8555-555555555555';
    const tCancelId = '88886666-6666-4666-8666-666666666666';

    await db.insert(warehouses).values({
      id: warehouseId,
      name: 'Main WH',
      gpsLat: 30.04,
      gpsLng: 31.23,
      isActive: true,
    });
    await db.insert(users).values({
      id: techAId,
      name: 'Tech A',
      email: 'techa-sup@alfahd.local',
      passwordHash: 'hash',
      role: Role.TECHNICIAN,
      department: 'TECHNICAL',
      status: 'ACTIVE',
      isActive: true,
      assignedWarehouseId: warehouseId,
    });
    await db.insert(customers).values({
      id: customerId,
      name: 'Supersede Customer',
      phone: '+201000000040',
      address: 'Cairo',
      gpsLat: 30.05,
      gpsLng: 31.24,
      status: 'ACTIVE',
    });
    await db.insert(tickets).values([
      {
        id: tAssignId,
        ticketNumber: 'TCK-20261229-0020',
        customerId,
        type: 'MAINTENANCE',
        priority: 'HIGH',
        status: 'PENDING',
        description: 'Manual assign',
        createdByUserId: CS_ID,
      },
      {
        id: tCancelId,
        ticketNumber: 'TCK-20261229-0021',
        customerId,
        type: 'MAINTENANCE',
        priority: 'HIGH',
        status: 'PENDING',
        description: 'Manual cancel',
        createdByUserId: CS_ID,
      },
    ]);

    const csHeader = getAuthHeader(jwtService, Role.CS, CS_ID);
    const runRes = await request(app.getHttpServer())
      .post('/dispatch/batches/morning/run')
      .set(csHeader)
      .expect(201);
    const batch = envelopeData<AssignmentBatchDto>(runRes);
    expect(batch.suggestions).toHaveLength(2);

    const assignSuggestion = batch.suggestions!.find((s) => s.ticketId === tAssignId)!;
    const cancelSuggestion = batch.suggestions!.find((s) => s.ticketId === tCancelId)!;

    await request(app.getHttpServer())
      .post(`/tickets/${tAssignId}/assign`)
      .set(csHeader)
      .send({ technicianId: techAId, reason: 'Manual override' })
      .expect(200);

    const [batchAfterAssign] = await db
      .select()
      .from(assignmentBatches)
      .where(eq(assignmentBatches.id, batch.id));
    expect(batchAfterAssign.status).toBe('PARTIAL');

    await request(app.getHttpServer())
      .post(`/tickets/${tCancelId}/cancel`)
      .set(csHeader)
      .send({ reason: 'Customer cancelled' })
      .expect(200);

    const [afterAssign] = await db
      .select()
      .from(assignmentSuggestions)
      .where(eq(assignmentSuggestions.id, assignSuggestion.id));
    const [afterCancel] = await db
      .select()
      .from(assignmentSuggestions)
      .where(eq(assignmentSuggestions.id, cancelSuggestion.id));
    const [batchAfterCancel] = await db
      .select()
      .from(assignmentBatches)
      .where(eq(assignmentBatches.id, batch.id));

    expect(afterAssign.status).toBe('SUPERSEDED');
    expect(afterCancel.status).toBe('SUPERSEDED');
    expect(batchAfterCancel.status).toBe('COMPLETED');
  });

  it('validates single-row decision override/reject rules, enqueues single-ticket BATCH_CONFIRMED, and rejects re-decision with 409', async () => {
    const db = testDb.db as unknown as Db;
    const warehouseId = '44444444-4444-4444-8444-444444444444';
    const customerId = '55555555-5555-4555-8555-555555555555';
    const techAId = '66666666-6666-4666-8666-666666666666';
    const techBId = '77777777-7777-4777-8777-777777777777';
    const ticketId = '88887777-7777-4777-8777-777777777777';

    await db.insert(warehouses).values({
      id: warehouseId,
      name: 'Main WH',
      gpsLat: 30.04,
      gpsLng: 31.23,
      isActive: true,
    });
    await db.insert(users).values([
      {
        id: techAId,
        name: 'Tech A',
        email: 'techa-single@alfahd.local',
        passwordHash: 'hash',
        role: Role.TECHNICIAN,
        department: 'TECHNICAL',
        status: 'ACTIVE',
        isActive: true,
        assignedWarehouseId: warehouseId,
      },
      {
        id: techBId,
        name: 'Tech B',
        email: 'techb-single@alfahd.local',
        passwordHash: 'hash',
        role: Role.TECHNICIAN,
        department: 'TECHNICAL',
        status: 'ACTIVE',
        isActive: true,
        assignedWarehouseId: warehouseId,
      },
    ]);
    await db.insert(customers).values({
      id: customerId,
      name: 'Single Decision Customer',
      phone: '+201000000050',
      address: 'Cairo',
      gpsLat: 30.05,
      gpsLng: 31.24,
      status: 'ACTIVE',
    });
    await db.insert(tickets).values({
      id: ticketId,
      ticketNumber: 'TCK-20261229-0030',
      customerId,
      type: 'MAINTENANCE',
      priority: 'MEDIUM',
      status: 'PENDING',
      description: 'Single decision ticket',
      createdByUserId: CS_ID,
    });

    const csHeader = getAuthHeader(jwtService, Role.CS, CS_ID);
    const runRes = await request(app.getHttpServer())
      .post('/dispatch/batches/morning/run')
      .set(csHeader)
      .expect(201);
    const batch = envelopeData<AssignmentBatchDto>(runRes);
    const suggestion = batch.suggestions![0];
    const overrideTechId = suggestion.suggestedTechnicianId === techAId ? techBId : techAId;

    // Missing/blank overrideReason on CONFIRMED override -> 400
    await request(app.getHttpServer())
      .post(`/dispatch/suggestions/${suggestion.id}/decision`)
      .set(csHeader)
      .send({
        decision: 'CONFIRMED',
        overrideTechnicianId: overrideTechId,
        overrideReason: '   ',
      })
      .expect(400);

    // overrideTechnicianId on REJECTED -> 400
    await request(app.getHttpServer())
      .post(`/dispatch/suggestions/${suggestion.id}/decision`)
      .set(csHeader)
      .send({
        decision: 'REJECTED',
        overrideTechnicianId: overrideTechId,
      })
      .expect(400);

    const pushSpy = vi.spyOn(NotificationsService.prototype, 'enqueuePush').mockResolvedValue();
    try {
      const res = await request(app.getHttpServer())
        .post(`/dispatch/suggestions/${suggestion.id}/decision`)
        .set(csHeader)
        .send({
          decision: 'CONFIRMED',
          overrideTechnicianId: overrideTechId,
          overrideReason: 'Tech B has spare parts',
        })
        .expect(200);

      const decided = envelopeData<AssignmentSuggestionDto>(res);
      expect(decided.status).toBe('CONFIRMED');
      expect(decided.confirmedTechnicianId).toBe(overrideTechId);
      expect(decided.overrideReason).toBe('Tech B has spare parts');
      expect(decided.decidedBy).toBe(CS_ID);
      expect(decided.decidedAt).not.toBeNull();

      const [ticketRow] = await db.select().from(tickets).where(eq(tickets.id, ticketId));
      expect(ticketRow.status).toBe('ASSIGNED');
      expect(ticketRow.assignedTechnicianId).toBe(overrideTechId);

      const [batchRow] = await db
        .select()
        .from(assignmentBatches)
        .where(eq(assignmentBatches.id, batch.id));
      expect(batchRow.status).toBe('COMPLETED');

      expect(pushSpy).toHaveBeenCalledTimes(1);
      const jobs = pushSpy.mock.calls[0][0] as SendPushJobPayload[];
      expect(jobs).toHaveLength(1);
      expect(jobs[0].type).toBe('BATCH_CONFIRMED');
      expect(jobs[0].recipientUserId).toBe(overrideTechId);
      expect(jobs[0].data.ticketCount).toBe('1');
      expect(jobs[0].data.firstTicketId).toBe(ticketId);
      expect(jobs[0].data.deepLink).toBe(`alfahd://tickets/${ticketId}`);

      // Re-deciding an already CONFIRMED suggestion -> 409 Conflict
      await request(app.getHttpServer())
        .post(`/dispatch/suggestions/${suggestion.id}/decision`)
        .set(csHeader)
        .send({ decision: 'REJECTED' })
        .expect(409);
    } finally {
      pushSpy.mockRestore();
    }
  });

  it('rejects duplicate suggestionIds and rolls back the entire batch if a later decision fails', async () => {
    const db = testDb.db as unknown as Db;
    const warehouseId = '44444444-4444-4444-8444-444444444444';
    const customerId = '55555555-5555-4555-8555-555555555555';
    const techAId = '66666666-6666-4666-8666-666666666666';
    const techBId = '77777777-7777-4777-8777-777777777777';
    const t1Id = '88888811-1111-4111-8111-111111111111';
    const t2Id = '88888822-2222-4222-8222-222222222222';

    await db.insert(warehouses).values({
      id: warehouseId,
      name: 'Main WH',
      gpsLat: 30.04,
      gpsLng: 31.23,
      isActive: true,
    });
    await db.insert(users).values([
      {
        id: techAId,
        name: 'Tech A',
        email: 'techa-atomic@alfahd.local',
        passwordHash: 'hash',
        role: Role.TECHNICIAN,
        department: 'TECHNICAL',
        status: 'ACTIVE',
        isActive: true,
        assignedWarehouseId: warehouseId,
      },
      {
        id: techBId,
        name: 'Tech B',
        email: 'techb-atomic@alfahd.local',
        passwordHash: 'hash',
        role: Role.TECHNICIAN,
        department: 'TECHNICAL',
        status: 'ACTIVE',
        isActive: true,
        assignedWarehouseId: warehouseId,
      },
    ]);
    await db.insert(customers).values({
      id: customerId,
      name: 'Atomic Customer',
      phone: '+201000000060',
      address: 'Cairo',
      gpsLat: 30.05,
      gpsLng: 31.24,
      status: 'ACTIVE',
    });
    await db.insert(tickets).values([
      {
        id: t1Id,
        ticketNumber: 'TCK-20261229-0040',
        customerId,
        type: 'MAINTENANCE',
        priority: 'HIGH',
        status: 'PENDING',
        description: 'Atomic 1',
        createdByUserId: CS_ID,
      },
      {
        id: t2Id,
        ticketNumber: 'TCK-20261229-0041',
        customerId,
        type: 'MAINTENANCE',
        priority: 'HIGH',
        status: 'PENDING',
        description: 'Atomic 2',
        createdByUserId: CS_ID,
      },
    ]);

    const csHeader = getAuthHeader(jwtService, Role.CS, CS_ID);
    const runRes = await request(app.getHttpServer())
      .post('/dispatch/batches/morning/run')
      .set(csHeader)
      .expect(201);
    const batch = envelopeData<AssignmentBatchDto>(runRes);
    const [s1, s2] = batch.suggestions!;

    // Duplicate suggestionId -> 400
    await request(app.getHttpServer())
      .post(`/dispatch/batches/${batch.id}/confirm`)
      .set(csHeader)
      .send({
        decisions: [
          { suggestionId: s1.id, decision: 'CONFIRMED' },
          { suggestionId: s1.id, decision: 'REJECTED' },
        ],
      })
      .expect(400);

    const pushSpy = vi.spyOn(NotificationsService.prototype, 'enqueuePush').mockResolvedValue();
    try {
      // 2nd decision fails (blank overrideReason) -> 1st decision MUST roll back
      await request(app.getHttpServer())
        .post(`/dispatch/batches/${batch.id}/confirm`)
        .set(csHeader)
        .send({
          decisions: [
            { suggestionId: s1.id, decision: 'CONFIRMED' },
            {
              suggestionId: s2.id,
              decision: 'CONFIRMED',
              overrideTechnicianId: techBId,
              overrideReason: '  ',
            },
          ],
        })
        .expect(400);

      expect(pushSpy).not.toHaveBeenCalled();

      const [t1After] = await db.select().from(tickets).where(eq(tickets.id, s1.ticketId));
      const [s1After] = await db
        .select()
        .from(assignmentSuggestions)
        .where(eq(assignmentSuggestions.id, s1.id));
      const [batchAfter] = await db
        .select()
        .from(assignmentBatches)
        .where(eq(assignmentBatches.id, batch.id));

      expect(t1After.status).toBe('PENDING');
      expect(t1After.assignedTechnicianId).toBeNull();
      expect(s1After.status).toBe('PROPOSED');
      expect(batchAfter.status).toBe('DRAFT');
    } finally {
      pushSpy.mockRestore();
    }
  });

  it('enforces RBAC (403) for TECHNICIAN on confirm, decision, and redistribute preview endpoints', async () => {
    const techHeader = getAuthHeader(jwtService, Role.TECHNICIAN, TECH_ID);
    const dummyId = '99999999-9999-4999-8999-999999999999';

    await request(app.getHttpServer())
      .post(`/dispatch/batches/${dummyId}/confirm`)
      .set(techHeader)
      .send({ decisions: [{ suggestionId: dummyId, decision: 'CONFIRMED' }] })
      .expect(403);

    await request(app.getHttpServer())
      .post(`/dispatch/suggestions/${dummyId}/decision`)
      .set(techHeader)
      .send({ decision: 'REJECTED' })
      .expect(403);

    await request(app.getHttpServer())
      .post(`/dispatch/redistribute/${TECH_ID}/preview`)
      .set(techHeader)
      .expect(403);
  });

  it('handles redistribution preview 404/400 validation and supersedes prior batch status to COMPLETED on re-preview', async () => {
    const db = testDb.db as unknown as Db;
    const csHeader = getAuthHeader(jwtService, Role.CS, CS_ID);
    const unknownTechId = '99999999-9999-4999-8999-999999999999';

    await request(app.getHttpServer())
      .post(`/dispatch/redistribute/${unknownTechId}/preview`)
      .set(csHeader)
      .expect(404);

    await request(app.getHttpServer())
      .post(`/dispatch/redistribute/${CS_ID}/preview`)
      .set(csHeader)
      .expect(400);

    const warehouseId = '44444444-4444-4444-8444-444444444444';
    const customerId = '55555555-5555-4555-8555-555555555555';
    const sourceTechId = '66666666-6666-4666-8666-666666666666';
    const checkedInTechId = '77777777-7777-4777-8777-777777777777';
    const tktId = '88889999-9999-4999-8999-999999999999';
    const todayCairo = getLocalWorkDate(new Date(), DISPATCH_TIMEZONE);

    await db.insert(warehouses).values({
      id: warehouseId,
      name: 'Main WH',
      gpsLat: 30.04,
      gpsLng: 31.23,
      isActive: true,
    });
    await db.insert(users).values([
      {
        id: sourceTechId,
        name: 'Source Tech',
        email: 'source-re@alfahd.local',
        passwordHash: 'hash',
        role: Role.TECHNICIAN,
        department: 'TECHNICAL',
        status: 'ON_LEAVE',
        isActive: true,
        assignedWarehouseId: warehouseId,
      },
      {
        id: checkedInTechId,
        name: 'Checked In Tech',
        email: 'checkedin-re@alfahd.local',
        passwordHash: 'hash',
        role: Role.TECHNICIAN,
        department: 'TECHNICAL',
        status: 'ACTIVE',
        isActive: true,
        assignedWarehouseId: warehouseId,
      },
    ]);
    await db.insert(attendanceRecords).values({
      userId: checkedInTechId,
      workDate: todayCairo,
      checkInAt: new Date(),
      checkInLat: 30.04,
      checkInLng: 31.23,
      checkInDistanceM: 10,
      status: 'ON_TIME',
    });
    await db.insert(customers).values({
      id: customerId,
      name: 'Re-preview Customer',
      phone: '+201000000070',
      address: 'Cairo',
      gpsLat: 30.05,
      gpsLng: 31.24,
      status: 'ACTIVE',
    });
    await db.insert(tickets).values({
      id: tktId,
      ticketNumber: 'TCK-20261229-0050',
      customerId,
      type: 'MAINTENANCE',
      priority: 'HIGH',
      status: 'ASSIGNED',
      description: 'Re-preview ticket',
      assignedTechnicianId: sourceTechId,
      assignedAt: new Date(),
      createdByUserId: CS_ID,
    });

    const firstRes = await request(app.getHttpServer())
      .post(`/dispatch/redistribute/${sourceTechId}/preview`)
      .set(csHeader)
      .expect(201);
    const first = envelopeData<RedistributionPreviewResponseDto>(firstRes);
    expect(first.batch.status).toBe('DRAFT');
    expect(first.batch.suggestions).toHaveLength(1);

    const secondRes = await request(app.getHttpServer())
      .post(`/dispatch/redistribute/${sourceTechId}/preview`)
      .set(csHeader)
      .expect(201);
    const second = envelopeData<RedistributionPreviewResponseDto>(secondRes);
    expect(second.batch.status).toBe('DRAFT');
    expect(second.batch.suggestions).toHaveLength(1);

    const [firstSuggestionAfter] = await db
      .select()
      .from(assignmentSuggestions)
      .where(eq(assignmentSuggestions.id, first.batch.suggestions![0].id));
    const [firstBatchAfter] = await db
      .select()
      .from(assignmentBatches)
      .where(eq(assignmentBatches.id, first.batch.id));

    expect(firstSuggestionAfter.status).toBe('SUPERSEDED');
    expect(firstBatchAfter.status).toBe('COMPLETED');
  });
});
