import type { ConfigService } from '@nestjs/config';
import type { Queue } from 'bullmq';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPgliteTestDb, type PgliteTestDb } from '../../test/helpers/pglite-db.js';
import type { ClockService } from '../common/services/clock.service.js';
import type { Db } from '../database/database.module.js';
import { attendanceRecords, users, warehouses } from '../database/schema/index.js';
import { AttendanceService } from './attendance.service.js';

const WAREHOUSE_LAT = 30.0444;
const WAREHOUSE_LNG = 31.2357;

describe('AttendanceService.isCheckedIn (PGLite)', () => {
  let harness: PgliteTestDb;
  let service: AttendanceService;
  let clockServiceMock: { now: ReturnType<typeof vi.fn<() => Date>> };
  let techId: string;
  let adminId: string;

  beforeAll(async () => {
    harness = await createPgliteTestDb();
  }, 60_000);

  beforeEach(async () => {
    await harness.reset();

    const [warehouse] = await harness.db
      .insert(warehouses)
      .values({
        name: 'Cairo Main Warehouse',
        address: 'Cairo, Egypt',
        gpsLat: WAREHOUSE_LAT,
        gpsLng: WAREHOUSE_LNG,
        geofenceRadiusMeters: 150,
      })
      .returning();

    const [tech] = await harness.db
      .insert(users)
      .values({
        name: 'Tarek Technician',
        email: 'tarek@alfahd.local',
        passwordHash: 'hashed',
        role: 'TECHNICIAN',
        department: 'TECHNICAL',
        status: 'ACTIVE',
        assignedWarehouseId: warehouse.id,
        isActive: true,
      })
      .returning();

    const [admin] = await harness.db
      .insert(users)
      .values({
        name: 'Amina Admin',
        email: 'amina@alfahd.local',
        passwordHash: 'hashed',
        role: 'ADMIN',
        department: 'MANAGEMENT',
        status: 'ACTIVE',
        isActive: true,
      })
      .returning();

    techId = tech.id;
    adminId = admin.id;

    // 2026-01-15T06:30:00.000Z = 2026-01-15 08:30:00 Africa/Cairo (UTC+2)
    clockServiceMock = {
      now: vi.fn(() => new Date('2026-01-15T06:30:00.000Z')),
    };

    const configServiceMock = {
      get: vi.fn((key: string) => {
        if (key === 'ATTENDANCE_RADIUS_M') return 150;
        if (key === 'ATTENDANCE_CUTOFF_TIME') return '09:00';
        if (key === 'APP_TIMEZONE') return 'Africa/Cairo';
        return undefined;
      }),
    };

    service = new AttendanceService(
      harness.db as unknown as Db,
      configServiceMock as unknown as ConfigService,
      clockServiceMock as unknown as ClockService,
      { add: vi.fn() } as unknown as Queue,
    );
  });

  afterAll(async () => {
    await harness?.close();
  });

  it('tracks check-in and check-out directly from Postgres', async () => {
    await expect(service.isCheckedIn(techId)).resolves.toBe(false);

    await service.checkIn(techId, WAREHOUSE_LAT, WAREHOUSE_LNG);
    await expect(service.isCheckedIn(techId)).resolves.toBe(true);

    clockServiceMock.now.mockReturnValue(new Date('2026-01-15T14:30:00.000Z'));
    await service.checkOut(techId);
    await expect(service.isCheckedIn(techId)).resolves.toBe(false);
  });

  it('returns false on the next Africa/Cairo work day across UTC midnight', async () => {
    await service.checkIn(techId, WAREHOUSE_LAT, WAREHOUSE_LNG);
    await expect(service.isCheckedIn(techId)).resolves.toBe(true);

    // 2026-01-15T21:59:59.000Z is still 2026-01-15 23:59:59 in Africa/Cairo (UTC+2)
    clockServiceMock.now.mockReturnValue(new Date('2026-01-15T21:59:59.000Z'));
    await expect(service.isCheckedIn(techId)).resolves.toBe(true);

    // 2026-01-15T22:00:00.000Z is 2026-01-16 00:00:00 in Africa/Cairo (UTC+2)
    clockServiceMock.now.mockReturnValue(new Date('2026-01-15T22:00:00.000Z'));
    await expect(service.isCheckedIn(techId)).resolves.toBe(false);
  });

  it('reflects admin override setting checkOutAt immediately', async () => {
    const record = await service.checkIn(techId, WAREHOUSE_LAT, WAREHOUSE_LNG);
    await expect(service.isCheckedIn(techId)).resolves.toBe(true);

    await service.override(record.id, adminId, {
      overrideReason: 'manual checkout correction',
      checkOutAt: '2026-01-15T12:00:00.000Z',
    });

    await expect(service.isCheckedIn(techId)).resolves.toBe(false);
  });

  it('reflects admin override moving workDate away from today immediately', async () => {
    const record = await service.checkIn(techId, WAREHOUSE_LAT, WAREHOUSE_LNG);
    await expect(service.isCheckedIn(techId)).resolves.toBe(true);

    await service.override(record.id, adminId, {
      overrideReason: 'backdated to previous day',
      checkInAt: '2026-01-14T06:30:00.000Z',
    });

    await expect(service.isCheckedIn(techId)).resolves.toBe(false);
  });

  it('reflects moving a past open record onto today via override and clearing checkOutAt', async () => {
    // Seed an open record from yesterday
    clockServiceMock.now.mockReturnValue(new Date('2026-01-14T06:30:00.000Z'));
    const yesterdayRecord = await service.checkIn(techId, WAREHOUSE_LAT, WAREHOUSE_LNG);

    // Move clock to today
    clockServiceMock.now.mockReturnValue(new Date('2026-01-15T06:30:00.000Z'));
    await expect(service.isCheckedIn(techId)).resolves.toBe(false);

    // Admin moves yesterday's open record onto today
    await service.override(yesterdayRecord.id, adminId, {
      overrideReason: 'shifted to today',
      checkInAt: '2026-01-15T06:30:00.000Z',
    });
    await expect(service.isCheckedIn(techId)).resolves.toBe(true);

    // Check out, then clear checkOutAt directly in Postgres to verify zero stale cache
    await service.checkOut(techId);
    await expect(service.isCheckedIn(techId)).resolves.toBe(false);

    await harness.db
      .update(attendanceRecords)
      .set({ checkOutAt: null })
      .where(eq(attendanceRecords.id, yesterdayRecord.id));
    await expect(service.isCheckedIn(techId)).resolves.toBe(true);
  });
});
