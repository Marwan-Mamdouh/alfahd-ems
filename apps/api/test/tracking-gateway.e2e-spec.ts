import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { IoAdapter } from '@nestjs/platform-socket.io';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { io, type Socket } from 'socket.io-client';
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { eq } from 'drizzle-orm';
import { Role, type LiveTechnicianLocationDto, type LocationPingAckDto } from '@alfahd/types';
import { AppModule } from '../src/app.module.js';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter.js';
import { ResponseInterceptor } from '../src/common/interceptors/response.interceptor.js';
import { ClockService, getLocalWorkDate } from '../src/common/services/clock.service.js';
import { REDIS_CLIENT } from '../src/redis/redis.module.js';
import {
  attendanceRecords,
  customers,
  technicianLocations,
  ticketRoutes,
  tickets,
  users,
} from '../src/database/schema/index.js';
import { createAuthToken, createRedisStub } from './test-utils.js';
import {
  createPgliteTestDb,
  overridePgliteDatabase,
  type PgliteTestDb,
} from './helpers/pglite-db.js';

const TECH_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_TECH_ID = '22222222-2222-4222-8222-222222222222';
const ADMIN_ID = '33333333-3333-4333-8333-333333333333';
const CS_ID = '44444444-4444-4444-8444-444444444444';
const WAREHOUSE_ID = '45555555-5555-4555-8555-555555555555';
const THIRD_TECH_ID = '46666666-6666-4666-8666-666666666666';
const CUSTOMER_ID = '55555555-5555-4555-8555-555555555555';
const TICKET_ID = '66666666-6666-4666-8666-666666666666';
const MISSING_TICKET_ID = '77777777-7777-4777-8777-777777777777';

function connectSocket(
  baseUrl: string,
  options: { token?: string; bearerHeader?: string } = {},
): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = io(`${baseUrl}/tracking`, {
      transports: ['websocket'],
      autoConnect: true,
      reconnection: false,
      auth: options.token ? { token: options.token } : undefined,
      extraHeaders: options.bearerHeader
        ? { Authorization: `Bearer ${options.bearerHeader}` }
        : undefined,
    });

    const onConnect = () => {
      cleanup();
      resolve(socket);
    };
    const onError = (err: Error) => {
      cleanup();
      socket.disconnect();
      reject(err);
    };
    const cleanup = () => {
      socket.off('connect', onConnect);
      socket.off('connect_error', onError);
    };

    socket.on('connect', onConnect);
    socket.on('connect_error', onError);
  });
}

function emitWithAck<T>(socket: Socket, event: string, payload: unknown): Promise<T> {
  return new Promise((resolve) => {
    socket.emit(event, payload, (ack: T) => {
      resolve(ack);
    });
  });
}

describe('TrackingGateway (/tracking) — e2e', () => {
  let harness: PgliteTestDb;
  let app: INestApplication;
  let baseUrl: string;
  let jwtService: JwtService;
  let techToken: string;
  let adminToken: string;
  let csToken: string;
  let warehouseToken: string;
  const fixedNow = new Date('2026-12-26T10:00:00.000Z');
  const openSockets: Socket[] = [];

  const trackSocket = (socket: Socket): Socket => {
    openSockets.push(socket);
    return socket;
  };

  beforeAll(async () => {
    harness = await createPgliteTestDb();

    let builder = Test.createTestingModule({
      imports: [AppModule],
    });
    builder = overridePgliteDatabase(builder, harness)
      .overrideProvider(REDIS_CLIENT)
      .useValue(createRedisStub())
      .overrideProvider(ClockService)
      .useValue({ now: () => fixedNow });

    const moduleFixture = await builder.compile();
    app = moduleFixture.createNestApplication();
    app.use(cookieParser());
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    app.useGlobalFilters(new HttpExceptionFilter());
    app.useGlobalInterceptors(new ResponseInterceptor());
    app.useWebSocketAdapter(new IoAdapter(app));

    await app.listen(0);
    baseUrl = (await app.getUrl()).replace('[::1]', '127.0.0.1');

    jwtService = moduleFixture.get(JwtService);
    techToken = createAuthToken(jwtService, {
      role: Role.TECHNICIAN,
      userId: TECH_ID,
      email: 'tech@alfahd.local',
    });
    adminToken = createAuthToken(jwtService, {
      role: Role.ADMIN,
      userId: ADMIN_ID,
      email: 'admin@alfahd.local',
    });
    csToken = createAuthToken(jwtService, {
      role: Role.CS,
      userId: CS_ID,
      email: 'cs@alfahd.local',
    });
    warehouseToken = createAuthToken(jwtService, {
      role: Role.WAREHOUSE_STAFF,
      userId: WAREHOUSE_ID,
      email: 'warehouse@alfahd.local',
    });
  }, 60000);

  afterAll(async () => {
    for (const socket of openSockets) {
      socket.disconnect();
    }
    await app?.close();
    await harness?.close();
  });

  beforeEach(async () => {
    for (const socket of openSockets.splice(0)) {
      socket.disconnect();
    }
    await harness.reset();

    await harness.db.insert(users).values([
      {
        id: TECH_ID,
        name: 'Technician Ali',
        email: 'tech@alfahd.local',
        passwordHash: 'hash',
        role: 'TECHNICIAN',
        status: 'ACTIVE',
        isActive: true,
      },
      {
        id: OTHER_TECH_ID,
        name: 'Technician Omar',
        email: 'other@alfahd.local',
        passwordHash: 'hash',
        role: 'TECHNICIAN',
        status: 'ACTIVE',
        isActive: true,
      },
      {
        id: ADMIN_ID,
        name: 'Admin User',
        email: 'admin@alfahd.local',
        passwordHash: 'hash',
        role: 'ADMIN',
        status: 'ACTIVE',
        isActive: true,
      },
      {
        id: CS_ID,
        name: 'CS User',
        email: 'cs@alfahd.local',
        passwordHash: 'hash',
        role: 'CS',
        status: 'ACTIVE',
        isActive: true,
      },
      {
        id: WAREHOUSE_ID,
        name: 'Warehouse User',
        email: 'warehouse@alfahd.local',
        passwordHash: 'hash',
        role: 'WAREHOUSE_STAFF',
        status: 'ACTIVE',
        isActive: true,
      },
      {
        id: THIRD_TECH_ID,
        name: 'Technician Samy',
        email: 'samy@alfahd.local',
        passwordHash: 'hash',
        role: 'TECHNICIAN',
        status: 'ACTIVE',
        isActive: true,
      },
    ]);
  });

  describe('Handshake JWT authentication', () => {
    it('rejects connections with missing JWT', async () => {
      await expect(connectSocket(baseUrl)).rejects.toThrow();
    });

    it('rejects connections with invalid JWT', async () => {
      await expect(connectSocket(baseUrl, { token: 'invalid.jwt.token' })).rejects.toThrow();
    });

    it('rejects connections with expired JWT', async () => {
      const expiredToken = jwtService.sign(
        {
          sub: TECH_ID,
          email: 'tech@alfahd.local',
          role: Role.TECHNICIAN,
          jti: 'expired-jti',
        },
        { expiresIn: -10 },
      );

      await expect(connectSocket(baseUrl, { token: expiredToken })).rejects.toThrow();
    });

    it('accepts valid JWT via socket.handshake.auth.token or Authorization Bearer header', async () => {
      const s1 = trackSocket(await connectSocket(baseUrl, { token: techToken }));
      const s2 = trackSocket(await connectSocket(baseUrl, { bearerHeader: csToken }));

      expect(s1.connected).toBe(true);
      expect(s2.connected).toBe(true);
    });
  });

  describe('live-map room authorization', () => {
    it('denies TECHNICIAN attempting to subscribe to live-map with ws_error FORBIDDEN', async () => {
      const techSocket = trackSocket(await connectSocket(baseUrl, { token: techToken }));

      const wsErrorPromise = new Promise<{ code: string }>((resolve) => {
        techSocket.once('ws_error', (err: { code: string }) => resolve(err));
      });

      const ack = await emitWithAck<{ ok: boolean; code?: string }>(
        techSocket,
        'live-map:subscribe',
        {},
      );
      const wsError = await wsErrorPromise;

      expect(ack).toEqual({ ok: false, code: 'FORBIDDEN' });
      expect(wsError.code).toBe('FORBIDDEN');
    });

    it('denies WAREHOUSE_STAFF attempting to subscribe to live-map with ws_error FORBIDDEN', async () => {
      const warehouseSocket = trackSocket(await connectSocket(baseUrl, { token: warehouseToken }));

      const wsErrorPromise = new Promise<{ code: string }>((resolve) => {
        warehouseSocket.once('ws_error', (err: { code: string }) => resolve(err));
      });

      const ack = await emitWithAck<{ ok: boolean; code?: string }>(
        warehouseSocket,
        'live-map:subscribe',
        {},
      );
      const wsError = await wsErrorPromise;

      expect(ack).toEqual({ ok: false, code: 'FORBIDDEN' });
      expect(wsError.code).toBe('FORBIDDEN');
    });

    it('allows CS and ADMIN to subscribe to live-map', async () => {
      const csSocket = trackSocket(await connectSocket(baseUrl, { token: csToken }));
      const adminSocket = trackSocket(await connectSocket(baseUrl, { token: adminToken }));

      const csAck = await emitWithAck<{ ok: boolean; code?: string }>(
        csSocket,
        'live-map:subscribe',
        {},
      );
      const adminAck = await emitWithAck<{ ok: boolean; code?: string }>(
        adminSocket,
        'live-map:subscribe',
        {},
      );

      expect(csAck).toEqual({ ok: true });
      expect(adminAck).toEqual({ ok: true });
    });
  });

  describe('location:ping validation, check-in gating, and ingestion', () => {
    it('rejects non-TECHNICIAN roles with FORBIDDEN and writes zero rows', async () => {
      const csSocket = trackSocket(await connectSocket(baseUrl, { token: csToken }));

      const ack = await emitWithAck<LocationPingAckDto>(csSocket, 'location:ping', {
        lat: 30.0444,
        lng: 31.2357,
      });

      expect(ack).toEqual({ ok: false, code: 'FORBIDDEN' });
      expect(await harness.db.select().from(technicianLocations)).toHaveLength(0);
      expect(await harness.db.select().from(ticketRoutes)).toHaveLength(0);
    });

    it('rejects out-of-range lat/lng with INVALID_PAYLOAD and writes zero rows', async () => {
      const techSocket = trackSocket(await connectSocket(baseUrl, { token: techToken }));

      const badLat = await emitWithAck<LocationPingAckDto>(techSocket, 'location:ping', {
        lat: 91,
        lng: 31.2357,
      });
      const badLng = await emitWithAck<LocationPingAckDto>(techSocket, 'location:ping', {
        lat: 30.0444,
        lng: -181,
      });

      expect(badLat).toEqual({ ok: false, code: 'INVALID_PAYLOAD' });
      expect(badLng).toEqual({ ok: false, code: 'INVALID_PAYLOAD' });
      expect(await harness.db.select().from(technicianLocations)).toHaveLength(0);
      expect(await harness.db.select().from(ticketRoutes)).toHaveLength(0);
    });

    it('returns NOT_CHECKED_IN and writes zero rows when technician is not checked in', async () => {
      const techSocket = trackSocket(await connectSocket(baseUrl, { token: techToken }));

      const ack = await emitWithAck<LocationPingAckDto>(techSocket, 'location:ping', {
        lat: 30.0444,
        lng: 31.2357,
      });

      expect(ack).toEqual({ ok: false, code: 'NOT_CHECKED_IN' });
      expect(await harness.db.select().from(technicianLocations)).toHaveLength(0);
      expect(await harness.db.select().from(ticketRoutes)).toHaveLength(0);
    });

    it('ignores spoofed technicianId, stamps active IN_PROGRESS ticket, persists rows, broadcasts live-map:update, and blocks after check-out', async () => {
      const workDate = getLocalWorkDate(fixedNow, 'Africa/Cairo');
      await harness.db.insert(attendanceRecords).values({
        userId: TECH_ID,
        workDate,
        checkInAt: fixedNow,
        checkOutAt: null,
        checkInLat: 30.0,
        checkInLng: 31.0,
        checkInDistanceM: 10,
        status: 'ON_TIME',
      });

      await harness.db.insert(customers).values({
        id: CUSTOMER_ID,
        name: 'Customer One',
        phone: '+201000000009',
        address: 'Cairo',
        gpsLat: 30.0444,
        gpsLng: 31.2357,
      });

      await harness.db.insert(tickets).values({
        id: TICKET_ID,
        ticketNumber: 'TCK-20261226-0001',
        customerId: CUSTOMER_ID,
        type: 'INSTALLATION',
        priority: 'MEDIUM',
        status: 'IN_PROGRESS',
        description: 'Install router',
        assignedTechnicianId: TECH_ID,
        createdByUserId: ADMIN_ID,
      });

      const adminSocket = trackSocket(await connectSocket(baseUrl, { token: adminToken }));
      const techSocket = trackSocket(await connectSocket(baseUrl, { token: techToken }));

      const liveUpdatePromise = new Promise<LiveTechnicianLocationDto>((resolve) => {
        adminSocket.once('live-map:update', (data: LiveTechnicianLocationDto) => resolve(data));
      });

      // Spoofed technicianId must be ignored
      const ack = await emitWithAck<LocationPingAckDto>(techSocket, 'location:ping', {
        technicianId: OTHER_TECH_ID,
        lat: 30.0444,
        lng: 31.2357,
        accuracyM: 15,
      });

      expect(ack.ok).toBe(true);
      expect(ack.serverReceivedAt).toBe(fixedNow.toISOString());

      const liveUpdate = await liveUpdatePromise;
      expect(liveUpdate).toMatchObject({
        technicianId: TECH_ID,
        name: 'Technician Ali',
        lat: 30.0444,
        lng: 31.2357,
        activeTicketId: TICKET_ID,
        activeTicketNumber: 'TCK-20261226-0001',
        isOnline: true,
        isCheckedIn: true,
        lastUpdatedAt: fixedNow.toISOString(),
      });

      const locations = await harness.db.select().from(technicianLocations);
      expect(locations).toHaveLength(1);
      expect(locations[0]).toMatchObject({
        technicianId: TECH_ID,
        lat: 30.0444,
        lng: 31.2357,
        accuracyM: 15,
        activeTicketId: TICKET_ID,
      });

      const routes = await harness.db.select().from(ticketRoutes);
      expect(routes).toHaveLength(1);
      expect(routes[0]).toMatchObject({
        technicianId: TECH_ID,
        ticketId: TICKET_ID,
        lat: 30.0444,
        lng: 31.2357,
      });

      // Simulate check-out / admin override: next ping must be rejected immediately
      await harness.db
        .update(attendanceRecords)
        .set({ checkOutAt: new Date('2026-12-26T11:00:00.000Z') })
        .where(eq(attendanceRecords.userId, TECH_ID));

      const afterCheckoutAck = await emitWithAck<LocationPingAckDto>(techSocket, 'location:ping', {
        lat: 30.05,
        lng: 31.24,
      });

      expect(afterCheckoutAck).toEqual({ ok: false, code: 'NOT_CHECKED_IN' });
      expect(await harness.db.select().from(ticketRoutes)).toHaveLength(1);
    });
  });

  describe('Tracking REST endpoints (/tracking)', () => {
    it('returns 401 when unauthenticated', async () => {
      await request(app.getHttpServer()).get('/tracking/live').expect(401);
      await request(app.getHttpServer()).get(`/tracking/tickets/${TICKET_ID}/route`).expect(401);
    });

    it('returns 403 for TECHNICIAN and WAREHOUSE_STAFF', async () => {
      await request(app.getHttpServer())
        .get('/tracking/live')
        .set('Authorization', `Bearer ${techToken}`)
        .expect(403);
      await request(app.getHttpServer())
        .get('/tracking/live')
        .set('Authorization', `Bearer ${warehouseToken}`)
        .expect(403);
      await request(app.getHttpServer())
        .get(`/tracking/tickets/${TICKET_ID}/route`)
        .set('Authorization', `Bearer ${techToken}`)
        .expect(403);
      await request(app.getHttpServer())
        .get(`/tracking/tickets/${TICKET_ID}/route`)
        .set('Authorization', `Bearer ${warehouseToken}`)
        .expect(403);
    });

    it('returns live snapshot with server-computed isOnline for ADMIN and CS', async () => {
      const workDate = getLocalWorkDate(fixedNow, 'Africa/Cairo');
      await harness.db.insert(attendanceRecords).values([
        {
          userId: TECH_ID,
          workDate,
          checkInAt: new Date(fixedNow.getTime() - 3600_000),
          checkOutAt: null,
          checkInLat: 30,
          checkInLng: 31,
          checkInDistanceM: 10,
          status: 'ON_TIME',
        },
        {
          userId: OTHER_TECH_ID,
          workDate,
          checkInAt: new Date(fixedNow.getTime() - 3600_000),
          checkOutAt: null,
          checkInLat: 30,
          checkInLng: 31,
          checkInDistanceM: 10,
          status: 'ON_TIME',
        },
        {
          userId: THIRD_TECH_ID,
          workDate,
          checkInAt: new Date(fixedNow.getTime() - 3600_000),
          checkOutAt: new Date(fixedNow.getTime() - 30_000),
          checkInLat: 30,
          checkInLng: 31,
          checkInDistanceM: 10,
          status: 'ON_TIME',
        },
      ]);

      await harness.db.insert(customers).values({
        id: CUSTOMER_ID,
        name: 'Customer One',
        phone: '+201000000009',
        address: 'Cairo',
        gpsLat: 30.0444,
        gpsLng: 31.2357,
      });

      await harness.db.insert(tickets).values({
        id: TICKET_ID,
        ticketNumber: 'TCK-20261226-0001',
        customerId: CUSTOMER_ID,
        type: 'INSTALLATION',
        priority: 'MEDIUM',
        status: 'IN_PROGRESS',
        description: 'Install router',
        assignedTechnicianId: TECH_ID,
        createdByUserId: ADMIN_ID,
      });

      await harness.db.insert(technicianLocations).values([
        {
          technicianId: TECH_ID,
          lat: 30.0444,
          lng: 31.2357,
          activeTicketId: TICKET_ID,
          updatedAt: new Date(fixedNow.getTime() - 179_000),
        },
        {
          technicianId: OTHER_TECH_ID,
          lat: 30.0555,
          lng: 31.2457,
          activeTicketId: null,
          updatedAt: new Date(fixedNow.getTime() - 181_000),
        },
        {
          technicianId: THIRD_TECH_ID,
          lat: 30.0666,
          lng: 31.2557,
          activeTicketId: null,
          updatedAt: new Date(fixedNow.getTime() - 10_000),
        },
      ]);

      const adminRes = await request(app.getHttpServer())
        .get('/tracking/live')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      const csRes = await request(app.getHttpServer())
        .get('/tracking/live')
        .set('Authorization', `Bearer ${csToken}`)
        .expect(200);

      const data = adminRes.body.data as LiveTechnicianLocationDto[];
      expect(csRes.body.data).toEqual(data);
      expect(data).toHaveLength(3);

      const byId = new Map(data.map((entry) => [entry.technicianId, entry]));
      expect(byId.get(TECH_ID)).toEqual({
        technicianId: TECH_ID,
        name: 'Technician Ali',
        lat: 30.0444,
        lng: 31.2357,
        activeTicketId: TICKET_ID,
        activeTicketNumber: 'TCK-20261226-0001',
        isOnline: true,
        isCheckedIn: true,
        lastUpdatedAt: new Date(fixedNow.getTime() - 179_000).toISOString(),
      });
      expect(byId.get(OTHER_TECH_ID)).toMatchObject({
        name: 'Technician Omar',
        isCheckedIn: true,
        isOnline: false,
      });
      expect(byId.get(THIRD_TECH_ID)).toMatchObject({
        name: 'Technician Samy',
        isCheckedIn: false,
        isOnline: false,
      });
    });

    it('returns 400 on invalid UUID, 404 on missing ticket, and ordered route points for ADMIN and CS', async () => {
      await request(app.getHttpServer())
        .get('/tracking/tickets/not-a-uuid/route')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(400);

      await request(app.getHttpServer())
        .get(`/tracking/tickets/${MISSING_TICKET_ID}/route`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(404);

      await harness.db.insert(customers).values({
        id: CUSTOMER_ID,
        name: 'Customer One',
        phone: '+201000000009',
        address: 'Cairo',
        gpsLat: 30.0444,
        gpsLng: 31.2357,
      });

      await harness.db.insert(tickets).values({
        id: TICKET_ID,
        ticketNumber: 'TCK-20261226-0001',
        customerId: CUSTOMER_ID,
        type: 'INSTALLATION',
        priority: 'MEDIUM',
        status: 'IN_PROGRESS',
        description: 'Install router',
        assignedTechnicianId: TECH_ID,
        createdByUserId: ADMIN_ID,
      });

      const t1 = new Date('2026-12-26T09:00:00.000Z');
      const t2 = new Date('2026-12-26T09:05:00.000Z');
      await harness.db.insert(ticketRoutes).values([
        { technicianId: TECH_ID, ticketId: TICKET_ID, lat: 30.2, lng: 31.2, recordedAt: t2 },
        { technicianId: TECH_ID, ticketId: TICKET_ID, lat: 30.1, lng: 31.1, recordedAt: t1 },
      ]);

      const csRes = await request(app.getHttpServer())
        .get(`/tracking/tickets/${TICKET_ID}/route`)
        .set('Authorization', `Bearer ${csToken}`)
        .expect(200);

      expect(csRes.body.data).toEqual([
        { lat: 30.1, lng: 31.1, recordedAt: t1.toISOString() },
        { lat: 30.2, lng: 31.2, recordedAt: t2.toISOString() },
      ]);
    });
  });
});
