import type { INestApplication } from '@nestjs/common';
import { getQueueToken } from '@nestjs/bullmq';
import { JwtService } from '@nestjs/jwt';
import { and, eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Role, type DeviceTokenDto, type SendPushJobPayload } from '@alfahd/types';
import { DRIZZLE, DRIZZLE_POOL } from '../src/database/database.module.js';
import { deviceTokens, users } from '../src/database/schema/index.js';
import { NotificationsService } from '../src/notifications/notifications.service.js';
import { createPgliteTestDb, type PgliteTestDb } from './helpers/pglite-db.js';
import { getAuthHeader, setupTestApp } from './test-utils.js';
import { envelopeData } from './utils/supertest.util.js';

describe('Notifications device tokens (e2e, PGLite)', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let testDb: PgliteTestDb;
  const addBulkSpy = vi.fn().mockResolvedValue([]);

  const ADMIN_ID = '11111111-1111-4111-8111-111111111111';
  const WAREHOUSE_ID = '22222222-2222-4222-8222-222222222222';
  const CS_ID = '33333333-3333-4333-8333-333333333333';
  const TECH_ID = '44444444-4444-4444-8444-444444444444';

  const mockIdleQueue = {
    close: async () => undefined,
  };

  beforeAll(async () => {
    testDb = await createPgliteTestDb();
    const setup = await setupTestApp({
      overrideProviders: [
        { provide: DRIZZLE, useValue: testDb.db },
        { provide: DRIZZLE_POOL, useValue: { end: async () => undefined } },
        { provide: getQueueToken('reports'), useValue: mockIdleQueue },
        { provide: getQueueToken('ip-imports'), useValue: mockIdleQueue },
        {
          provide: getQueueToken('notifications'),
          useValue: { addBulk: addBulkSpy, close: async () => undefined },
        },
      ],
    });
    app = setup.app;
    jwtService = setup.moduleFixture.get(JwtService);
  });

  beforeEach(async () => {
    addBulkSpy.mockClear();
    await testDb.reset();
    await testDb.db.insert(users).values([
      {
        id: ADMIN_ID,
        name: 'Admin User',
        email: 'admin@alfahd.local',
        passwordHash: 'hash',
        role: Role.ADMIN,
        status: 'ACTIVE',
        isActive: true,
      },
      {
        id: WAREHOUSE_ID,
        name: 'Warehouse User',
        email: 'warehouse@alfahd.local',
        passwordHash: 'hash',
        role: Role.WAREHOUSE_STAFF,
        status: 'ACTIVE',
        isActive: true,
      },
      {
        id: CS_ID,
        name: 'CS User',
        email: 'cs@alfahd.local',
        passwordHash: 'hash',
        role: Role.CS,
        status: 'ACTIVE',
        isActive: true,
      },
      {
        id: TECH_ID,
        name: 'Tech User',
        email: 'tech@alfahd.local',
        passwordHash: 'hash',
        role: Role.TECHNICIAN,
        status: 'ACTIVE',
        isActive: true,
      },
    ]);
  });

  afterAll(async () => {
    await app?.close();
    await testDb?.close();
  });

  it('rejects unauthenticated requests with 401', async () => {
    await request(app.getHttpServer())
      .post('/notifications/device-tokens')
      .send({ deviceId: 'dev-1', token: 'tok-1' })
      .expect(401);

    await request(app.getHttpServer()).delete('/notifications/device-tokens/dev-1').expect(401);
  });

  it('allows all authenticated roles to register a device token and upserts idempotently without duplicates', async () => {
    const roleUsers = [
      { role: Role.ADMIN, userId: ADMIN_ID },
      { role: Role.WAREHOUSE_STAFF, userId: WAREHOUSE_ID },
      { role: Role.CS, userId: CS_ID },
      { role: Role.TECHNICIAN, userId: TECH_ID },
    ];

    for (const { role, userId } of roleUsers) {
      const auth = getAuthHeader(jwtService, role, userId);
      const res = await request(app.getHttpServer())
        .post('/notifications/device-tokens')
        .set(auth)
        .send({
          deviceId: `device-${role.toLowerCase()}`,
          token: `token-v1-${role.toLowerCase()}`,
          platform: 'ANDROID',
        })
        .expect(200);

      const created = envelopeData<DeviceTokenDto>(res);
      expect(created.userId).toBe(userId);
      expect(created.deviceId).toBe(`device-${role.toLowerCase()}`);
      expect(created.token).toBe(`token-v1-${role.toLowerCase()}`);
      expect(created.platform).toBe('ANDROID');
      expect(created.isActive).toBe(true);
    }

    const techAuth = getAuthHeader(jwtService, Role.TECHNICIAN, TECH_ID);
    const firstRows = await testDb.db
      .select()
      .from(deviceTokens)
      .where(eq(deviceTokens.userId, TECH_ID));
    expect(firstRows).toHaveLength(1);
    const firstLastSeen = firstRows[0].lastSeenAt.getTime();

    await new Promise((resolve) => setTimeout(resolve, 10));

    const rotateRes = await request(app.getHttpServer())
      .post('/notifications/device-tokens')
      .set(techAuth)
      .send({
        deviceId: 'device-technician',
        token: 'token-v2-rotated',
      })
      .expect(200);

    const rotated = envelopeData<DeviceTokenDto>(rotateRes);
    expect(rotated.id).toBe(firstRows[0].id);
    expect(rotated.token).toBe('token-v2-rotated');
    expect(rotated.platform).toBe('ANDROID');
    expect(rotated.isActive).toBe(true);
    expect(new Date(rotated.lastSeenAt).getTime()).toBeGreaterThanOrEqual(firstLastSeen);

    const rowsAfterRotate = await testDb.db
      .select()
      .from(deviceTokens)
      .where(eq(deviceTokens.userId, TECH_ID));
    expect(rowsAfterRotate).toHaveLength(1);
  });

  it('rejects invalid device token registration payloads with 400 and trims inputs', async () => {
    const auth = getAuthHeader(jwtService, Role.TECHNICIAN, TECH_ID);

    await request(app.getHttpServer())
      .post('/notifications/device-tokens')
      .set(auth)
      .send({ deviceId: '   ', token: 'tok-1' })
      .expect(400);

    await request(app.getHttpServer())
      .post('/notifications/device-tokens')
      .set(auth)
      .send({ deviceId: 'dev-1', token: '   ' })
      .expect(400);

    await request(app.getHttpServer())
      .post('/notifications/device-tokens')
      .set(auth)
      .send({ deviceId: 'a'.repeat(129), token: 'tok-1' })
      .expect(400);

    await request(app.getHttpServer())
      .post('/notifications/device-tokens')
      .set(auth)
      .send({ deviceId: 'dev-1', token: 'tok-1', platform: 'IOS' })
      .expect(400);

    await request(app.getHttpServer())
      .post('/notifications/device-tokens')
      .set(auth)
      .send({ deviceId: 'dev-1', token: 'tok-1', platform: null })
      .expect(400);

    const trimmedRes = await request(app.getHttpServer())
      .post('/notifications/device-tokens')
      .set(auth)
      .send({ deviceId: '  dev-trimmed  ', token: '  tok-trimmed  ' })
      .expect(200);

    const trimmed = envelopeData<DeviceTokenDto>(trimmedRes);
    expect(trimmed.deviceId).toBe('dev-trimmed');
    expect(trimmed.token).toBe('tok-trimmed');
    expect(trimmed.platform).toBe('ANDROID');
  });

  it('soft-deactivates a device token on DELETE without hard delete, scopes to current user, and returns 404 when missing', async () => {
    const techAuth = getAuthHeader(jwtService, Role.TECHNICIAN, TECH_ID);
    const csAuth = getAuthHeader(jwtService, Role.CS, CS_ID);

    await request(app.getHttpServer())
      .delete('/notifications/device-tokens/missing-device')
      .set(techAuth)
      .expect(404);

    await request(app.getHttpServer())
      .delete('/notifications/device-tokens/%20%20')
      .set(techAuth)
      .expect(400);

    await request(app.getHttpServer())
      .delete(`/notifications/device-tokens/${'x'.repeat(129)}`)
      .set(techAuth)
      .expect(400);

    const createdRes = await request(app.getHttpServer())
      .post('/notifications/device-tokens')
      .set(techAuth)
      .send({ deviceId: 'pixel-8', token: 'tok-pixel-8' })
      .expect(200);
    const created = envelopeData<DeviceTokenDto>(createdRes);

    // Scoped by userId: CS cannot deactivate TECHNICIAN's device token
    await request(app.getHttpServer())
      .delete('/notifications/device-tokens/pixel-8')
      .set(csAuth)
      .expect(404);

    await request(app.getHttpServer())
      .delete('/notifications/device-tokens/pixel-8')
      .set(techAuth)
      .expect(204);

    const [deactivated] = await testDb.db
      .select()
      .from(deviceTokens)
      .where(and(eq(deviceTokens.userId, TECH_ID), eq(deviceTokens.deviceId, 'pixel-8')));
    expect(deactivated).toBeDefined();
    expect(deactivated.id).toBe(created.id);
    expect(deactivated.isActive).toBe(false);

    // Re-deleting an already deactivated row remains 204
    await request(app.getHttpServer())
      .delete('/notifications/device-tokens/pixel-8')
      .set(techAuth)
      .expect(204);

    // Re-registering reactivates the existing row without duplicating it
    const reactivatedRes = await request(app.getHttpServer())
      .post('/notifications/device-tokens')
      .set(techAuth)
      .send({ deviceId: 'pixel-8', token: 'tok-pixel-8-new' })
      .expect(200);
    const reactivated = envelopeData<DeviceTokenDto>(reactivatedRes);
    expect(reactivated.id).toBe(created.id);
    expect(reactivated.isActive).toBe(true);
    expect(reactivated.token).toBe('tok-pixel-8-new');
  });

  it('enqueues push jobs onto the BullMQ notifications queue via wired NotificationsService', async () => {
    const notificationsService = app.get(NotificationsService);
    const job: SendPushJobPayload = {
      type: 'BATCH_CONFIRMED',
      recipientUserId: TECH_ID,
      title: 'Batch confirmed',
      body: '2 tickets assigned',
      data: {
        type: 'BATCH_CONFIRMED',
        batchId: 'batch-123',
        ticketCount: '2',
        deepLink: 'alfahd://tickets',
      },
    };

    await notificationsService.enqueuePush([job]);

    expect(addBulkSpy).toHaveBeenCalledTimes(1);
    const queued = addBulkSpy.mock.calls[0][0] as Array<{ name: string; data: SendPushJobPayload }>;
    expect(queued).toHaveLength(1);
    expect(queued[0].name).toBe('BATCH_CONFIRMED');
    expect(queued[0].data).toEqual(job);
  });
});
