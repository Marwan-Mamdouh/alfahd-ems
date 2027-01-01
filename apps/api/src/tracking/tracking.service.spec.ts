import { NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { Role } from '@alfahd/types';
import { AttendanceService } from '../attendance/attendance.service.js';
import { ClockService, getLocalWorkDate } from '../common/services/clock.service.js';
import type { Db } from '../database/database.module.js';
import {
  attendanceRecords,
  customers,
  technicianLocations,
  ticketRoutes,
  tickets,
  users,
} from '../database/schema/index.js';
import { createPgliteTestDb, type PgliteTestDb } from '../../test/helpers/pglite-db.js';
import { TrackingService } from './tracking.service.js';

const TECH_179_ID = '11111111-1111-4111-8111-111111111111';
const TECH_180_ID = '22222222-2222-4222-8222-222222222222';
const TECH_181_ID = '33333333-3333-4333-8333-333333333333';
const TECH_OUT_ID = '44444444-4444-4444-8444-444444444444';
const ADMIN_ID = '55555555-5555-4555-8555-555555555555';
const CUSTOMER_ID = '66666666-6666-4666-8666-666666666666';
const TICKET_ID = '77777777-7777-4777-8777-777777777777';
const EMPTY_TICKET_ID = '88888888-8888-4888-8888-888888888888';
const MISSING_TICKET_ID = '99999999-9999-4999-8999-999999999999';

describe('TrackingService (PGLite)', () => {
  let harness: PgliteTestDb;
  let now: Date;
  let service: TrackingService;

  const fixedBase = new Date('2026-12-28T12:00:00.000Z');
  const clockStub = { now: () => now } as ClockService;
  const configValues: Record<string, unknown> = {
    APP_TIMEZONE: 'Africa/Cairo',
    GPS_OFFLINE_THRESHOLD_SEC: 180,
    GPS_RETENTION_DAYS: 90,
  };
  const configStub = {
    get: <T>(key: string) => configValues[key] as T,
  } as ConfigService;

  beforeAll(async () => {
    harness = await createPgliteTestDb();
    const db = harness.db as unknown as Db;
    const attendanceService = new AttendanceService(db, configStub, clockStub, {} as never);
    service = new TrackingService(db, attendanceService, clockStub, configStub);
  }, 60000);

  afterAll(async () => {
    await harness?.close();
  });

  beforeEach(async () => {
    now = new Date(fixedBase.getTime());
    await harness.db.delete(ticketRoutes);
    await harness.db.delete(technicianLocations);
    await harness.db.delete(tickets);
    await harness.db.delete(customers);
    await harness.db.delete(attendanceRecords);
    await harness.db.delete(users);

    await harness.db.insert(users).values([
      {
        id: TECH_179_ID,
        name: 'Tech 179s',
        email: 'tech179@alfahd.local',
        passwordHash: 'hash',
        role: Role.TECHNICIAN,
      },
      {
        id: TECH_180_ID,
        name: 'Tech 180s',
        email: 'tech180@alfahd.local',
        passwordHash: 'hash',
        role: Role.TECHNICIAN,
      },
      {
        id: TECH_181_ID,
        name: 'Tech 181s',
        email: 'tech181@alfahd.local',
        passwordHash: 'hash',
        role: Role.TECHNICIAN,
      },
      {
        id: TECH_OUT_ID,
        name: 'Tech Checked Out',
        email: 'techout@alfahd.local',
        passwordHash: 'hash',
        role: Role.TECHNICIAN,
      },
      {
        id: ADMIN_ID,
        name: 'Admin User',
        email: 'admin@alfahd.local',
        passwordHash: 'hash',
        role: Role.ADMIN,
      },
    ]);

    await harness.db.insert(customers).values({
      id: CUSTOMER_ID,
      name: 'Customer One',
      phone: '+201000000001',
      address: 'Cairo',
      gpsLat: 30.0444,
      gpsLng: 31.2357,
    });

    await harness.db.insert(tickets).values([
      {
        id: TICKET_ID,
        ticketNumber: 'TCK-20261228-0001',
        customerId: CUSTOMER_ID,
        type: 'INSTALLATION',
        priority: 'MEDIUM',
        status: 'IN_PROGRESS',
        description: 'Install router',
        assignedTechnicianId: TECH_179_ID,
        createdByUserId: ADMIN_ID,
      },
      {
        id: EMPTY_TICKET_ID,
        ticketNumber: 'TCK-20261228-0002',
        customerId: CUSTOMER_ID,
        type: 'MAINTENANCE',
        priority: 'LOW',
        status: 'PENDING',
        description: 'No routes yet',
        createdByUserId: ADMIN_ID,
      },
    ]);
  });

  describe('getLiveTechnicians', () => {
    it('computes isOnline accurately across 179s, 180s, 181s, and checked-out boundaries', async () => {
      const workDate = getLocalWorkDate(now, 'Africa/Cairo');

      await harness.db.insert(attendanceRecords).values([
        {
          userId: TECH_179_ID,
          workDate,
          checkInAt: new Date(now.getTime() - 3600_000),
          checkOutAt: null,
          checkInLat: 30,
          checkInLng: 31,
          checkInDistanceM: 10,
          status: 'ON_TIME',
        },
        {
          userId: TECH_180_ID,
          workDate,
          checkInAt: new Date(now.getTime() - 3600_000),
          checkOutAt: null,
          checkInLat: 30,
          checkInLng: 31,
          checkInDistanceM: 10,
          status: 'ON_TIME',
        },
        {
          userId: TECH_181_ID,
          workDate,
          checkInAt: new Date(now.getTime() - 3600_000),
          checkOutAt: null,
          checkInLat: 30,
          checkInLng: 31,
          checkInDistanceM: 10,
          status: 'ON_TIME',
        },
        {
          userId: TECH_OUT_ID,
          workDate,
          checkInAt: new Date(now.getTime() - 3600_000),
          checkOutAt: new Date(now.getTime() - 60_000),
          checkInLat: 30,
          checkInLng: 31,
          checkInDistanceM: 10,
          status: 'ON_TIME',
        },
      ]);

      await harness.db.insert(technicianLocations).values([
        {
          technicianId: TECH_179_ID,
          lat: 30.01,
          lng: 31.01,
          activeTicketId: TICKET_ID,
          updatedAt: new Date(now.getTime() - 179_000),
        },
        {
          technicianId: TECH_180_ID,
          lat: 30.02,
          lng: 31.02,
          activeTicketId: null,
          updatedAt: new Date(now.getTime() - 180_000),
        },
        {
          technicianId: TECH_181_ID,
          lat: 30.03,
          lng: 31.03,
          activeTicketId: null,
          updatedAt: new Date(now.getTime() - 181_000),
        },
        {
          technicianId: TECH_OUT_ID,
          lat: 30.04,
          lng: 31.04,
          activeTicketId: null,
          updatedAt: new Date(now.getTime() - 10_000),
        },
      ]);

      const snapshot = await service.getLiveTechnicians();
      const byId = new Map(snapshot.map((entry) => [entry.technicianId, entry]));

      expect(snapshot).toHaveLength(4);
      expect(byId.get(TECH_179_ID)).toEqual({
        technicianId: TECH_179_ID,
        name: 'Tech 179s',
        lat: 30.01,
        lng: 31.01,
        activeTicketId: TICKET_ID,
        activeTicketNumber: 'TCK-20261228-0001',
        isCheckedIn: true,
        isOnline: true,
        lastUpdatedAt: new Date(now.getTime() - 179_000).toISOString(),
      });
      expect(byId.get(TECH_180_ID)).toMatchObject({
        isCheckedIn: true,
        isOnline: true,
        activeTicketId: null,
        activeTicketNumber: null,
      });
      expect(byId.get(TECH_181_ID)).toMatchObject({
        isCheckedIn: true,
        isOnline: false,
      });
      expect(byId.get(TECH_OUT_ID)).toMatchObject({
        isCheckedIn: false,
        isOnline: false,
      });
    });
  });

  describe('getTicketRoute', () => {
    it('throws NotFoundException when ticket does not exist', async () => {
      await expect(service.getTicketRoute(MISSING_TICKET_ID)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('returns an empty array when ticket exists with no route points', async () => {
      const points = await service.getTicketRoute(EMPTY_TICKET_ID);
      expect(points).toEqual([]);
    });

    it('returns ordered ticket_routes points ascending by recordedAt', async () => {
      const t1 = new Date('2026-12-28T09:00:00.000Z');
      const t2 = new Date('2026-12-28T09:05:00.000Z');
      const t3 = new Date('2026-12-28T09:10:00.000Z');

      await harness.db.insert(ticketRoutes).values([
        { technicianId: TECH_179_ID, ticketId: TICKET_ID, lat: 30.2, lng: 31.2, recordedAt: t2 },
        { technicianId: TECH_179_ID, ticketId: TICKET_ID, lat: 30.3, lng: 31.3, recordedAt: t3 },
        { technicianId: TECH_179_ID, ticketId: TICKET_ID, lat: 30.1, lng: 31.1, recordedAt: t1 },
      ]);

      const points = await service.getTicketRoute(TICKET_ID);
      expect(points).toEqual([
        { lat: 30.1, lng: 31.1, recordedAt: t1.toISOString() },
        { lat: 30.2, lng: 31.2, recordedAt: t2.toISOString() },
        { lat: 30.3, lng: 31.3, recordedAt: t3.toISOString() },
      ]);
    });
  });

  describe('pruneExpiredRoutes', () => {
    it('deletes expired rows in bounded batches while keeping fresh rows intact', async () => {
      const dayMs = 86_400_000;
      const expiredBase = now.getTime() - 91 * dayMs;
      const freshBase = now.getTime() - 89 * dayMs;

      await harness.db.insert(ticketRoutes).values([
        {
          technicianId: TECH_179_ID,
          ticketId: TICKET_ID,
          lat: 30.0,
          lng: 31.0,
          recordedAt: new Date(expiredBase - 4000),
        },
        {
          technicianId: TECH_179_ID,
          ticketId: TICKET_ID,
          lat: 30.0,
          lng: 31.0,
          recordedAt: new Date(expiredBase - 3000),
        },
        {
          technicianId: TECH_179_ID,
          ticketId: TICKET_ID,
          lat: 30.0,
          lng: 31.0,
          recordedAt: new Date(expiredBase - 2000),
        },
        {
          technicianId: TECH_179_ID,
          ticketId: TICKET_ID,
          lat: 30.0,
          lng: 31.0,
          recordedAt: new Date(expiredBase - 1000),
        },
        {
          technicianId: TECH_179_ID,
          ticketId: TICKET_ID,
          lat: 30.0,
          lng: 31.0,
          recordedAt: new Date(expiredBase),
        },
        {
          technicianId: TECH_179_ID,
          ticketId: TICKET_ID,
          lat: 30.5,
          lng: 31.5,
          recordedAt: new Date(freshBase),
        },
        {
          technicianId: TECH_179_ID,
          ticketId: TICKET_ID,
          lat: 30.6,
          lng: 31.6,
          recordedAt: new Date(now.getTime() - 1000),
        },
      ]);

      const result = await service.pruneExpiredRoutes({ batchSize: 2 });
      expect(result).toEqual({ deletedCount: 5, batches: 3 });

      const remaining = await harness.db.select().from(ticketRoutes);
      expect(remaining).toHaveLength(2);
      expect(remaining.map((r) => r.lat).sort()).toEqual([30.5, 30.6]);
    });
  });
});
