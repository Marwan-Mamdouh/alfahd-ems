import type { INestApplication } from '@nestjs/common';
import { getQueueToken } from '@nestjs/bullmq';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { Role, type TicketDto } from '@alfahd/types';
import { setupTestApp, getAuthHeader } from './test-utils.js';
import { envelopeData } from './utils/supertest.util.js';
import { createPgliteTestDb, type PgliteTestDb } from './helpers/pglite-db.js';
import { DRIZZLE, DRIZZLE_POOL, type Db } from '../src/database/database.module.js';
import {
  assignmentBatches,
  assignmentSuggestions,
  attendanceRecords,
  customers,
  technicianLocations,
  tickets,
  users,
  warehouses,
} from '../src/database/schema/index.js';
import { ClockService, getLocalWorkDate } from '../src/common/services/clock.service.js';
import {
  DISPATCH_TIMEZONE,
  MORNING_BATCH_QUEUE_NAME,
} from '../src/modules/dispatch/dispatch.service.js';
import { NotificationsService } from '../src/notifications/notifications.service.js';

describe('Intraday Suggestions (e2e, B4, PGLite)', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let testDb: PgliteTestDb;

  const CS_ID = 'bbbb1111-1111-4111-8111-111111111111';
  const WH_ID = '44444444-4444-4444-8444-444444444444';
  const GPS_CUSTOMER_ID = '55555555-5555-4555-8555-555555555555';
  const NO_GPS_CUSTOMER_ID = '55556666-6666-4666-8666-666666666666';
  const TECH_LIVE_ID = '66666666-6666-4666-8666-666666666666';
  const TECH_OFFLINE_ID = '77777777-7777-4777-8777-777777777777';

  let currentNow = new Date('2026-12-20T10:00:00.000Z'); // 12:00 Cairo (in work hours)
  let intradayEnabled = true;

  beforeAll(async () => {
    testDb = await createPgliteTestDb();
    const fakeClock = { now: () => currentNow } as ClockService;

    const setup = await setupTestApp({
      overrideProviders: [
        { provide: DRIZZLE, useValue: testDb.db },
        { provide: DRIZZLE_POOL, useValue: { end: async () => undefined } },
        { provide: ClockService, useValue: fakeClock },
        {
          provide: getQueueToken(MORNING_BATCH_QUEUE_NAME),
          useValue: { upsertJobScheduler: vi.fn(), removeJobScheduler: vi.fn() },
        },
      ],
    });
    app = setup.app;
    jwtService = setup.moduleFixture.get(JwtService);

    const configService = setup.moduleFixture.get(ConfigService);
    const originalGet = configService.get.bind(configService);
    vi.spyOn(configService, 'get').mockImplementation(((key: string) => {
      if (key === 'ENABLE_INTRADAY_SUGGESTIONS') return intradayEnabled;
      if (key === 'APP_TIMEZONE') return DISPATCH_TIMEZONE;
      if (key === 'GPS_OFFLINE_THRESHOLD_SEC') return 180;
      if (key === 'WORK_HOURS_START') return '09:00';
      if (key === 'WORK_HOURS_END') return '17:00';
      return originalGet(key);
    }) as typeof configService.get);
  });

  beforeEach(async () => {
    currentNow = new Date('2026-12-20T10:00:00.000Z'); // 12:00 Cairo
    intradayEnabled = true;
    await testDb.reset();

    const db = testDb.db as unknown as Db;
    const workDate = getLocalWorkDate(currentNow, DISPATCH_TIMEZONE);

    await db.insert(warehouses).values({
      id: WH_ID,
      name: 'Main WH',
      gpsLat: 30.04,
      gpsLng: 31.23,
      isActive: true,
    });
    await db.insert(users).values([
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
        id: TECH_LIVE_ID,
        name: 'Checked In Tech',
        email: 'live@alfahd.local',
        passwordHash: 'hash',
        role: Role.TECHNICIAN,
        department: 'TECHNICAL',
        status: 'ACTIVE',
        isActive: true,
        assignedWarehouseId: WH_ID,
      },
      {
        id: TECH_OFFLINE_ID,
        name: 'Not Checked In Tech',
        email: 'offline@alfahd.local',
        passwordHash: 'hash',
        role: Role.TECHNICIAN,
        department: 'TECHNICAL',
        status: 'ACTIVE',
        isActive: true,
        assignedWarehouseId: WH_ID,
      },
    ]);
    await db.insert(attendanceRecords).values({
      userId: TECH_LIVE_ID,
      workDate,
      checkInAt: new Date('2026-12-20T06:30:00.000Z'),
      checkInLat: 30.04,
      checkInLng: 31.23,
      checkInDistanceM: 10,
      status: 'ON_TIME',
    });
    await db.insert(customers).values([
      {
        id: GPS_CUSTOMER_ID,
        name: 'GPS Customer',
        phone: '+201000000001',
        address: 'Cairo',
        gpsLat: 30.05,
        gpsLng: 31.24,
        status: 'ACTIVE',
      },
      {
        id: NO_GPS_CUSTOMER_ID,
        name: 'No GPS Customer',
        phone: '+201000000002',
        address: 'Cairo',
        gpsLat: null,
        gpsLng: null,
        status: 'SUSPENDED',
      },
    ]);
  });

  afterAll(async () => {
    await app?.close();
    await testDb?.close();
  });

  it('creates an INTRADAY PROPOSED suggestion using fresh ping while excluding closer non-checked-in tech, leaving ticket PENDING, and firing zero pushes', async () => {
    const db = testDb.db as unknown as Db;
    await db.insert(technicianLocations).values([
      {
        technicianId: TECH_LIVE_ID,
        lat: 30.055,
        lng: 31.245,
        updatedAt: new Date(currentNow.getTime() - 60 * 1000),
      },
      {
        // Closer (exact customer coordinates) and fresh, but NOT checked in today
        technicianId: TECH_OFFLINE_ID,
        lat: 30.05,
        lng: 31.24,
        updatedAt: new Date(currentNow.getTime() - 10 * 1000),
      },
    ]);

    const pushSpy = vi.spyOn(NotificationsService.prototype, 'enqueuePush').mockResolvedValue();
    try {
      const csHeader = getAuthHeader(jwtService, Role.CS, CS_ID);
      const res = await request(app.getHttpServer())
        .post('/tickets')
        .set(csHeader)
        .send({
          customerId: GPS_CUSTOMER_ID,
          type: 'INSTALLATION',
          description: 'Intraday install',
        })
        .expect(201);

      const ticket = envelopeData<TicketDto>(res);
      expect(ticket.status).toBe('PENDING');
      expect(ticket.assignedTechnicianId).toBeNull();
      expect(pushSpy).not.toHaveBeenCalled();

      const batches = await db.select().from(assignmentBatches);
      expect(batches).toHaveLength(1);
      expect(batches[0].type).toBe('INTRADAY');

      const suggestions = await db.select().from(assignmentSuggestions);
      expect(suggestions).toHaveLength(1);
      expect(suggestions[0].ticketId).toBe(ticket.id);
      expect(suggestions[0].suggestedTechnicianId).toBe(TECH_LIVE_ID);
      expect(suggestions[0].status).toBe('PROPOSED');
      expect(suggestions[0].scoreDetails.warehouseFallback).toBe(false);
    } finally {
      pushSpy.mockRestore();
    }
  });

  it('falls back to warehouse coordinates when ping is stale (>180s)', async () => {
    const db = testDb.db as unknown as Db;
    await db.insert(technicianLocations).values({
      technicianId: TECH_LIVE_ID,
      lat: 30.2,
      lng: 31.4,
      updatedAt: new Date(currentNow.getTime() - 600 * 1000),
    });

    const csHeader = getAuthHeader(jwtService, Role.CS, CS_ID);
    const res = await request(app.getHttpServer())
      .post('/tickets')
      .set(csHeader)
      .send({
        customerId: GPS_CUSTOMER_ID,
        type: 'MAINTENANCE',
        description: 'Stale ping test',
      })
      .expect(201);

    const ticket = envelopeData<TicketDto>(res);
    const [suggestion] = await db
      .select()
      .from(assignmentSuggestions)
      .where(eq(assignmentSuggestions.ticketId, ticket.id));
    expect(suggestion.scoreDetails.warehouseFallback).toBe(true);
  });

  it('falls back to warehouse coordinates when technician has no location ping row', async () => {
    const db = testDb.db as unknown as Db;
    // Intentionally insert zero rows into technicianLocations for TECH_LIVE_ID.
    const csHeader = getAuthHeader(jwtService, Role.CS, CS_ID);
    const res = await request(app.getHttpServer())
      .post('/tickets')
      .set(csHeader)
      .send({
        customerId: GPS_CUSTOMER_ID,
        type: 'MAINTENANCE',
        description: 'Missing ping row test',
      })
      .expect(201);

    const ticket = envelopeData<TicketDto>(res);
    const [suggestion] = await db
      .select()
      .from(assignmentSuggestions)
      .where(eq(assignmentSuggestions.ticketId, ticket.id));
    expect(suggestion.suggestedTechnicianId).toBe(TECH_LIVE_ID);
    expect(suggestion.scoreDetails.warehouseFallback).toBe(true);
  });

  it('skips suggestion when feature flag is off, outside work hours, or customer lacks GPS', async () => {
    const db = testDb.db as unknown as Db;
    const csHeader = getAuthHeader(jwtService, Role.CS, CS_ID);

    // Flag off
    intradayEnabled = false;
    await request(app.getHttpServer())
      .post('/tickets')
      .set(csHeader)
      .send({ customerId: GPS_CUSTOMER_ID, type: 'MAINTENANCE', description: 'Flag off' })
      .expect(201);

    // Outside work hours (20:00 Cairo)
    intradayEnabled = true;
    currentNow = new Date('2026-12-20T18:00:00.000Z');
    await request(app.getHttpServer())
      .post('/tickets')
      .set(csHeader)
      .send({ customerId: GPS_CUSTOMER_ID, type: 'MAINTENANCE', description: 'After hours' })
      .expect(201);

    // Missing customer GPS
    currentNow = new Date('2026-12-20T10:00:00.000Z');
    await request(app.getHttpServer())
      .post('/tickets')
      .set(csHeader)
      .send({ customerId: NO_GPS_CUSTOMER_ID, type: 'MAINTENANCE', description: 'No GPS' })
      .expect(201);

    const allTickets = await db.select().from(tickets);
    expect(allTickets).toHaveLength(3);
    expect(await db.select().from(assignmentBatches)).toHaveLength(0);
    expect(await db.select().from(assignmentSuggestions)).toHaveLength(0);
  });

  it('skips suggestion when zero checked-in technicians are eligible or all are at dailyCap', async () => {
    const db = testDb.db as unknown as Db;
    const csHeader = getAuthHeader(jwtService, Role.CS, CS_ID);

    // Case 1: zero checked-in technicians
    await db.delete(attendanceRecords);
    await request(app.getHttpServer())
      .post('/tickets')
      .set(csHeader)
      .send({ customerId: GPS_CUSTOMER_ID, type: 'MAINTENANCE', description: 'No checked-in tech' })
      .expect(201);

    // Case 2: checked-in tech is at default dailyCap (8 active tickets)
    const workDate = getLocalWorkDate(currentNow, DISPATCH_TIMEZONE);
    await db.insert(attendanceRecords).values({
      userId: TECH_LIVE_ID,
      workDate,
      checkInAt: new Date('2026-12-20T06:30:00.000Z'),
      checkInLat: 30.04,
      checkInLng: 31.23,
      checkInDistanceM: 10,
      status: 'ON_TIME',
    });
    await db.insert(tickets).values(
      Array.from({ length: 8 }, (_, i) => ({
        ticketNumber: `TCK-CAP-${String(i + 1).padStart(4, '0')}`,
        customerId: GPS_CUSTOMER_ID,
        type: 'MAINTENANCE' as const,
        priority: 'MEDIUM' as const,
        status: 'ASSIGNED' as const,
        description: `Cap ticket ${i + 1}`,
        assignedTechnicianId: TECH_LIVE_ID,
        createdByUserId: CS_ID,
      })),
    );

    await request(app.getHttpServer())
      .post('/tickets')
      .set(csHeader)
      .send({ customerId: GPS_CUSTOMER_ID, type: 'MAINTENANCE', description: 'All techs at cap' })
      .expect(201);

    expect(await db.select().from(assignmentBatches)).toHaveLength(0);
    expect(await db.select().from(assignmentSuggestions)).toHaveLength(0);
  });

  it('shifts preference to a farther lightly-loaded checked-in technician using loadPenaltyKm', async () => {
    const db = testDb.db as unknown as Db;
    const workDate = getLocalWorkDate(currentNow, DISPATCH_TIMEZONE);
    await db.insert(attendanceRecords).values({
      userId: TECH_OFFLINE_ID,
      workDate,
      checkInAt: new Date('2026-12-20T06:35:00.000Z'),
      checkInLat: 30.04,
      checkInLng: 31.23,
      checkInDistanceM: 10,
      status: 'ON_TIME',
    });
    await db.insert(technicianLocations).values([
      {
        // Closer to customer, but carries 3 active tickets (penalty = 3 * 3 = 9 km)
        technicianId: TECH_LIVE_ID,
        lat: 30.05,
        lng: 31.24,
        updatedAt: new Date(currentNow.getTime() - 30 * 1000),
      },
      {
        // ~1.47 km away, 0 active tickets (score ~1.47 km < 9 km)
        technicianId: TECH_OFFLINE_ID,
        lat: 30.06,
        lng: 31.25,
        updatedAt: new Date(currentNow.getTime() - 30 * 1000),
      },
    ]);
    await db.insert(tickets).values(
      Array.from({ length: 3 }, (_, i) => ({
        ticketNumber: `TCK-LOAD-${String(i + 1).padStart(4, '0')}`,
        customerId: GPS_CUSTOMER_ID,
        type: 'MAINTENANCE' as const,
        priority: 'MEDIUM' as const,
        status: 'ASSIGNED' as const,
        description: `Load ticket ${i + 1}`,
        assignedTechnicianId: TECH_LIVE_ID,
        createdByUserId: CS_ID,
      })),
    );

    const csHeader = getAuthHeader(jwtService, Role.CS, CS_ID);
    const res = await request(app.getHttpServer())
      .post('/tickets')
      .set(csHeader)
      .send({
        customerId: GPS_CUSTOMER_ID,
        type: 'MAINTENANCE',
        description: 'Load penalty test',
      })
      .expect(201);

    const ticket = envelopeData<TicketDto>(res);
    const [suggestion] = await db
      .select()
      .from(assignmentSuggestions)
      .where(eq(assignmentSuggestions.ticketId, ticket.id));
    expect(suggestion.suggestedTechnicianId).toBe(TECH_OFFLINE_ID);
    expect(suggestion.scoreDetails.warehouseFallback).toBe(false);
  });

  it('confirms an INTRADAY suggestion via POST /dispatch/suggestions/:id/decision and assigns the ticket', async () => {
    const db = testDb.db as unknown as Db;
    await db.insert(technicianLocations).values({
      technicianId: TECH_LIVE_ID,
      lat: 30.051,
      lng: 31.241,
      updatedAt: new Date(currentNow.getTime() - 30 * 1000),
    });

    const csHeader = getAuthHeader(jwtService, Role.CS, CS_ID);
    const createRes = await request(app.getHttpServer())
      .post('/tickets')
      .set(csHeader)
      .send({
        customerId: GPS_CUSTOMER_ID,
        type: 'INSTALLATION',
        description: 'Confirm intraday suggestion',
      })
      .expect(201);

    const ticket = envelopeData<TicketDto>(createRes);
    const [suggestion] = await db
      .select()
      .from(assignmentSuggestions)
      .where(eq(assignmentSuggestions.ticketId, ticket.id));
    expect(suggestion.status).toBe('PROPOSED');

    const pushSpy = vi.spyOn(NotificationsService.prototype, 'enqueuePush').mockResolvedValue();
    try {
      await request(app.getHttpServer())
        .post(`/dispatch/suggestions/${suggestion.id}/decision`)
        .set(csHeader)
        .send({ decision: 'CONFIRMED' })
        .expect(200);

      const [updatedTicket] = await db.select().from(tickets).where(eq(tickets.id, ticket.id));
      expect(updatedTicket.status).toBe('ASSIGNED');
      expect(updatedTicket.assignedTechnicianId).toBe(TECH_LIVE_ID);

      const [updatedSuggestion] = await db
        .select()
        .from(assignmentSuggestions)
        .where(eq(assignmentSuggestions.id, suggestion.id));
      expect(updatedSuggestion.status).toBe('CONFIRMED');
      expect(updatedSuggestion.confirmedTechnicianId).toBe(TECH_LIVE_ID);
      expect(pushSpy).toHaveBeenCalledTimes(1);
    } finally {
      pushSpy.mockRestore();
    }
  });
});
