import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Role, type AttendanceMeResponseDto } from '@alfahd/types';
import { setupTestApp, getAuthHeader } from './test-utils.js';
import { envelopeData } from './utils/supertest.util.js';
import { createPgliteTestDb, type PgliteTestDb } from './helpers/pglite-db.js';
import { DRIZZLE, DRIZZLE_POOL, type Db } from '../src/database/database.module.js';
import { ClockService } from '../src/common/services/clock.service.js';
import { attendanceRecords, users, warehouses } from '../src/database/schema/index.js';

describe('GET /attendance/me (e2e, PGLite)', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let testDb: PgliteTestDb;

  const WAREHOUSE_ID = '11111111-1111-4111-8111-111111111111';
  const TECH_1_ID = '22222222-2222-4222-8222-222222222221';
  const TECH_2_ID = '22222222-2222-4222-8222-222222222222';
  const ADMIN_ID = '33333333-3333-4333-8333-333333333331';
  const CS_ID = '33333333-3333-4333-8333-333333333332';
  const WH_STAFF_ID = '33333333-3333-4333-8333-333333333333';

  const fixedNow = new Date('2026-11-15T22:30:00.000Z'); // 2026-11-16 00:30 Africa/Cairo

  beforeAll(async () => {
    testDb = await createPgliteTestDb();
    const setup = await setupTestApp({
      overrideProviders: [
        { provide: DRIZZLE, useValue: testDb.db },
        { provide: DRIZZLE_POOL, useValue: { end: async () => undefined } },
        { provide: ClockService, useValue: { now: () => fixedNow } },
      ],
    });
    app = setup.app;
    jwtService = setup.moduleFixture.get(JwtService);
  });

  afterAll(async () => {
    await app?.close();
    await testDb?.close();
  });

  beforeEach(async () => {
    await testDb.reset();
    const db = testDb.db as unknown as Db;

    await db.insert(warehouses).values({
      id: WAREHOUSE_ID,
      name: 'Cairo Central',
      address: 'Cairo',
      gpsLat: 30.0444,
      gpsLng: 31.2357,
      isActive: true,
    });

    await db.insert(users).values([
      {
        id: TECH_1_ID,
        name: 'Tech One',
        email: 'tech1@alfahd.local',
        passwordHash: 'hash',
        role: Role.TECHNICIAN,
        department: 'TECHNICAL',
        status: 'ACTIVE',
        isActive: true,
        assignedWarehouseId: WAREHOUSE_ID,
      },
      {
        id: TECH_2_ID,
        name: 'Tech Two',
        email: 'tech2@alfahd.local',
        passwordHash: 'hash',
        role: Role.TECHNICIAN,
        department: 'TECHNICAL',
        status: 'ACTIVE',
        isActive: true,
        assignedWarehouseId: null,
      },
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
        name: 'CS',
        email: 'cs@alfahd.local',
        passwordHash: 'hash',
        role: Role.CS,
        department: 'CUSTOMER_SERVICE',
        status: 'ACTIVE',
        isActive: true,
      },
      {
        id: WH_STAFF_ID,
        name: 'Warehouse Staff',
        email: 'warehouse@alfahd.local',
        passwordHash: 'hash',
        role: Role.WAREHOUSE_STAFF,
        department: 'WAREHOUSE',
        status: 'ACTIVE',
        isActive: true,
      },
    ]);

    await db.insert(attendanceRecords).values([
      {
        userId: TECH_1_ID,
        workDate: '2026-11-16',
        checkInAt: new Date('2026-11-15T22:10:00.000Z'),
        checkInLat: 30.0444,
        checkInLng: 31.2357,
        checkInDistanceM: 7.5,
        checkOutAt: null,
        status: 'ON_TIME',
      },
      {
        userId: TECH_1_ID,
        workDate: '2026-11-15',
        checkInAt: new Date('2026-11-15T06:00:00.000Z'),
        checkInLat: 30.0444,
        checkInLng: 31.2357,
        checkInDistanceM: 5,
        checkOutAt: new Date('2026-11-15T14:00:00.000Z'),
        status: 'ON_TIME',
      },
      {
        userId: TECH_2_ID,
        workDate: '2026-11-16',
        checkInAt: new Date('2026-11-15T22:05:00.000Z'),
        checkInLat: 30.0444,
        checkInLng: 31.2357,
        checkInDistanceM: 9,
        checkOutAt: null,
        status: 'LATE',
      },
    ]);
  });

  it('returns 401 when unauthenticated', async () => {
    await request(app.getHttpServer()).get('/attendance/me').expect(401);
  });

  it.each([
    [Role.ADMIN, ADMIN_ID],
    [Role.CS, CS_ID],
    [Role.WAREHOUSE_STAFF, WH_STAFF_ID],
  ])('rejects %s callers with 403', async (role, userId) => {
    const auth = getAuthHeader(jwtService, role, userId);
    await request(app.getHttpServer()).get('/attendance/me').set(auth).expect(403);
  });

  it('returns today, assignedWarehouse, and paginated own history for a TECHNICIAN', async () => {
    const auth = getAuthHeader(jwtService, Role.TECHNICIAN, TECH_1_ID);

    const res = await request(app.getHttpServer())
      .get('/attendance/me?page=1&pageSize=1')
      .set(auth)
      .expect(200);

    const data = envelopeData<AttendanceMeResponseDto>(res);
    expect(data.today).toMatchObject({
      workDate: '2026-11-16',
      checkInDistanceM: 7.5,
      checkOutAt: null,
      status: 'ON_TIME',
    });
    expect(data.assignedWarehouse).toEqual({
      id: WAREHOUSE_ID,
      name: 'Cairo Central',
      gpsLat: 30.0444,
      gpsLng: 31.2357,
    });
    expect(data.history.total).toBe(2);
    expect(data.history.page).toBe(1);
    expect(data.history.pageSize).toBe(1);
    expect(data.history.items).toHaveLength(1);
    expect(data.history.items[0].workDate).toBe('2026-11-16');
  });

  it('returns 400 for invalid pagination parameters', async () => {
    const auth = getAuthHeader(jwtService, Role.TECHNICIAN, TECH_1_ID);

    await request(app.getHttpServer()).get('/attendance/me?page=0').set(auth).expect(400);

    await request(app.getHttpServer()).get('/attendance/me?pageSize=51').set(auth).expect(400);
  });

  it('returns 404 when the authenticated technician does not exist', async () => {
    const auth = getAuthHeader(jwtService, Role.TECHNICIAN, '99999999-9999-4999-8999-999999999999');

    await request(app.getHttpServer()).get('/attendance/me').set(auth).expect(404);
  });
});
