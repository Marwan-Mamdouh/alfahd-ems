import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { NotFoundException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { Queue } from 'bullmq';
import { Role } from '@alfahd/types';
import { createPgliteTestDb, type PgliteTestDb } from '../../test/helpers/pglite-db.js';
import type { Db } from '../database/database.module.js';
import { attendanceRecords, users, warehouses } from '../database/schema/index.js';
import type { ClockService } from '../common/services/clock.service.js';
import { AttendanceService } from './attendance.service.js';
import { AttendanceMeRequestDto } from './dto/attendance-me.dto.js';

const WH_ID = '11111111-1111-4111-8111-111111111111';
const WH_NO_GPS_ID = '11111111-1111-4111-8111-111111111112';
const TECH_1_ID = '22222222-2222-4222-8222-222222222221';
const TECH_2_ID = '22222222-2222-4222-8222-222222222222';
const TECH_NO_WH_ID = '22222222-2222-4222-8222-222222222223';
const TECH_NO_GPS_ID = '22222222-2222-4222-8222-222222222224';

describe('AttendanceService.getMe (PGLite)', () => {
  let harness: PgliteTestDb;
  let db: Db;
  let service: AttendanceService;
  let now: Date;

  beforeAll(async () => {
    harness = await createPgliteTestDb();
    db = harness.db as unknown as Db;
    const configService = {
      get: vi.fn((key: string) => (key === 'APP_TIMEZONE' ? 'Africa/Cairo' : undefined)),
    };
    const clockService = {
      now: vi.fn(() => now),
    };
    service = new AttendanceService(
      db,
      configService as unknown as ConfigService,
      clockService as unknown as ClockService,
      {} as Queue,
    );
  });

  afterAll(async () => {
    await harness.close();
  });

  beforeEach(async () => {
    // 2026-11-15T22:30:00Z is 2026-11-16T00:30:00+02:00 in Africa/Cairo
    now = new Date('2026-11-15T22:30:00.000Z');
    await harness.reset();

    await db.insert(warehouses).values([
      {
        id: WH_ID,
        name: 'Cairo Main',
        address: 'Cairo',
        gpsLat: 30.0444,
        gpsLng: 31.2357,
        isActive: true,
      },
      {
        id: WH_NO_GPS_ID,
        name: 'No GPS Warehouse',
        address: 'Giza',
        gpsLat: null,
        gpsLng: null,
        isActive: true,
      },
    ]);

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
        assignedWarehouseId: WH_ID,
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
        assignedWarehouseId: WH_ID,
      },
      {
        id: TECH_NO_WH_ID,
        name: 'Tech No Warehouse',
        email: 'tech-nowh@alfahd.local',
        passwordHash: 'hash',
        role: Role.TECHNICIAN,
        department: 'TECHNICAL',
        status: 'ACTIVE',
        isActive: true,
        assignedWarehouseId: null,
      },
      {
        id: TECH_NO_GPS_ID,
        name: 'Tech No GPS',
        email: 'tech-nogps@alfahd.local',
        passwordHash: 'hash',
        role: Role.TECHNICIAN,
        department: 'TECHNICAL',
        status: 'ACTIVE',
        isActive: true,
        assignedWarehouseId: WH_NO_GPS_ID,
      },
    ]);
  });

  it('resolves today in Africa/Cairo timezone and returns assigned warehouse and paginated own history', async () => {
    await db.insert(attendanceRecords).values([
      {
        userId: TECH_1_ID,
        workDate: '2026-11-16',
        checkInAt: new Date('2026-11-15T22:15:00.000Z'),
        checkInLat: 30.0444,
        checkInLng: 31.2357,
        checkInDistanceM: 12.5,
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
        userId: TECH_1_ID,
        workDate: '2026-11-14',
        checkInAt: new Date('2026-11-14T07:30:00.000Z'),
        checkInLat: 30.0444,
        checkInLng: 31.2357,
        checkInDistanceM: 8,
        checkOutAt: new Date('2026-11-14T15:30:00.000Z'),
        status: 'LATE',
      },
      // Another technician's record — must not leak into TECH_1's history
      {
        userId: TECH_2_ID,
        workDate: '2026-11-16',
        checkInAt: new Date('2026-11-15T22:20:00.000Z'),
        checkInLat: 30.0444,
        checkInLng: 31.2357,
        checkInDistanceM: 4,
        checkOutAt: null,
        status: 'ON_TIME',
      },
    ]);

    const query = Object.assign(new AttendanceMeRequestDto(), { page: 1, pageSize: 2 });
    const result = await service.getMe(TECH_1_ID, query);

    expect(result.today).toMatchObject({
      workDate: '2026-11-16',
      checkInAt: '2026-11-15T22:15:00.000Z',
      checkOutAt: null,
      checkInDistanceM: 12.5,
      hoursWorked: null,
      status: 'ON_TIME',
    });
    expect(result.assignedWarehouse).toEqual({
      id: WH_ID,
      name: 'Cairo Main',
      gpsLat: 30.0444,
      gpsLng: 31.2357,
    });
    expect(result.history.total).toBe(3);
    expect(result.history.page).toBe(1);
    expect(result.history.pageSize).toBe(2);
    expect(result.history.items.map((i) => i.workDate)).toEqual(['2026-11-16', '2026-11-15']);
    expect(result.history.items[1].hoursWorked).toBe(8);

    const page2 = await service.getMe(
      TECH_1_ID,
      Object.assign(new AttendanceMeRequestDto(), { page: 2, pageSize: 2 }),
    );
    expect(page2.history.total).toBe(3);
    expect(page2.history.items.map((i) => i.workDate)).toEqual(['2026-11-14']);
    expect(page2.history.items[0].status).toBe('LATE');
  });

  it('returns null today when no record exists for the current Cairo work date', async () => {
    await db.insert(attendanceRecords).values({
      userId: TECH_1_ID,
      workDate: '2026-11-15',
      checkInAt: new Date('2026-11-15T06:00:00.000Z'),
      checkInLat: 30.0444,
      checkInLng: 31.2357,
      checkInDistanceM: 5,
      checkOutAt: new Date('2026-11-15T14:00:00.000Z'),
      status: 'ON_TIME',
    });

    const result = await service.getMe(TECH_1_ID, new AttendanceMeRequestDto());
    expect(result.today).toBeNull();
    expect(result.history.total).toBe(1);
  });

  it('returns null assignedWarehouse when technician has no warehouse or warehouse lacks GPS', async () => {
    const noWh = await service.getMe(TECH_NO_WH_ID, new AttendanceMeRequestDto());
    expect(noWh.assignedWarehouse).toBeNull();

    const noGps = await service.getMe(TECH_NO_GPS_ID, new AttendanceMeRequestDto());
    expect(noGps.assignedWarehouse).toBeNull();
  });

  it('throws NotFoundException when user does not exist', async () => {
    await expect(
      service.getMe('99999999-9999-4999-8999-999999999999', new AttendanceMeRequestDto()),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
