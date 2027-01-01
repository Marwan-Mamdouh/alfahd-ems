import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { eq } from 'drizzle-orm';
import { Role } from '@alfahd/types';
import type { Db } from '../../database/database.module.js';
import {
  customers,
  systemSettingHistory,
  systemSettings,
  tickets,
  users,
  warehouses,
} from '../../database/schema/index.js';
import type { JwtUser } from '../../auth/strategies/jwt.strategy.js';
import type { ClockService } from '../../common/services/clock.service.js';
import { NotificationsService } from '../../notifications/notifications.service.js';
import { createPgliteTestDb, type PgliteTestDb } from '../../../test/helpers/pglite-db.js';
import {
  DEFAULT_MORNING_BATCH_SETTINGS,
  DISPATCH_TIMEZONE,
  DispatchService,
  MORNING_BATCH_SCHEDULER_ID,
  MORNING_BATCH_SETTING_KEY,
  buildMorningBatchCronPattern,
  normalizeMorningBatchSettings,
} from './dispatch.service.js';

const ADMIN: JwtUser = {
  userId: 'aaaa1111-1111-4111-8111-111111111111',
  email: 'admin@alfahd.local',
  role: Role.ADMIN,
  tokenId: 'tok-admin',
};

describe('DispatchService (B1, PGLite)', () => {
  let testDb: PgliteTestDb;
  let db: Db;
  const queue = {
    upsertJobScheduler: vi.fn(),
    removeJobScheduler: vi.fn(),
  };

  let service: DispatchService;

  beforeAll(async () => {
    testDb = await createPgliteTestDb();
    db = testDb.db as unknown as Db;
    service = new DispatchService(db, queue as unknown as Queue);
  });

  beforeEach(async () => {
    vi.clearAllMocks();
    await testDb.reset();
    await db.insert(users).values({
      id: ADMIN.userId,
      name: 'Admin User',
      email: ADMIN.email,
      passwordHash: 'hash',
      role: Role.ADMIN,
      department: 'MANAGEMENT',
      status: 'ACTIVE',
      isActive: true,
    });
  });

  afterAll(async () => {
    await testDb?.close();
  });

  it('builds a standard 5-field cron pattern from cronTime and weekdays', () => {
    expect(
      buildMorningBatchCronPattern({
        enabled: true,
        cronTime: '08:30',
        weekdays: [4, 0, 2, 0],
        dailyCap: 8,
        loadPenaltyKm: 3,
      }),
    ).toBe('30 8 * * 0,2,4');
  });

  it('returns provisional OI-05 defaults when no DB row exists', async () => {
    const result = await service.getMorningBatchSettings();
    expect(result).toEqual(DEFAULT_MORNING_BATCH_SETTINGS);
  });

  it('updates settings, writes audit history, and calls BullMQ v6 upsertJobScheduler with Africa/Cairo', async () => {
    queue.upsertJobScheduler.mockResolvedValue({});

    const updated = await service.updateMorningBatchSettings(
      {
        cronTime: '09:15',
        weekdays: [0, 1, 2, 3, 4],
        dailyCap: 10,
        loadPenaltyKm: 4,
        reason: 'Updated dispatch shift',
      },
      ADMIN,
    );

    expect(updated).toEqual({
      enabled: true,
      cronTime: '09:15',
      weekdays: [0, 1, 2, 3, 4],
      dailyCap: 10,
      loadPenaltyKm: 4,
    });

    const [persisted] = await db
      .select()
      .from(systemSettings)
      .where(eq(systemSettings.key, MORNING_BATCH_SETTING_KEY));
    expect(persisted?.value).toEqual(updated);

    const history = await db
      .select()
      .from(systemSettingHistory)
      .where(eq(systemSettingHistory.settingKey, MORNING_BATCH_SETTING_KEY));
    expect(history).toHaveLength(1);
    expect(history[0].previousValue).toBeNull();
    expect(history[0].newValue).toEqual(updated);
    expect(history[0].changedBy).toBe(ADMIN.userId);
    expect(history[0].reason).toBe('Updated dispatch shift');

    expect(queue.upsertJobScheduler).toHaveBeenCalledWith(
      MORNING_BATCH_SCHEDULER_ID,
      { pattern: '15 9 * * 0,1,2,3,4', tz: DISPATCH_TIMEZONE },
      { name: 'run-morning-batch', data: { triggeredBy: null } },
    );
  });

  it('removes BullMQ job scheduler when enabled is set to false', async () => {
    queue.upsertJobScheduler.mockResolvedValue({});
    queue.removeJobScheduler.mockResolvedValue(true);

    await service.updateMorningBatchSettings({ enabled: true, reason: 'Initial enable' }, ADMIN);

    const updated = await service.updateMorningBatchSettings(
      { enabled: false, reason: 'Holiday pause' },
      ADMIN,
    );

    expect(updated.enabled).toBe(false);
    expect(queue.removeJobScheduler).toHaveBeenCalledWith(MORNING_BATCH_SCHEDULER_ID);
  });

  it('rejects blank reason with BadRequestException', async () => {
    await expect(
      service.updateMorningBatchSettings({ dailyCap: 5, reason: '   ' }, ADMIN),
    ).rejects.toThrow(BadRequestException);
    const rows = await db.select().from(systemSettings);
    expect(rows).toHaveLength(0);
  });

  it('runMorningBatch persists DRAFT batch and PROPOSED suggestions without mutating tickets', async () => {
    const warehouseId = 'bbbb1111-1111-4111-8111-111111111111';
    const techId = 'cccc1111-1111-4111-8111-111111111111';
    const customerId = 'dddd1111-1111-4111-8111-111111111111';
    const ticketId = 'eeee1111-1111-4111-8111-111111111111';

    await db.insert(warehouses).values({
      id: warehouseId,
      name: 'Main WH',
      gpsLat: 30.04,
      gpsLng: 31.23,
      isActive: true,
    });
    await db.insert(users).values({
      id: techId,
      name: 'Tech 1',
      email: 'tech1@alfahd.local',
      passwordHash: 'hash',
      role: Role.TECHNICIAN,
      department: 'TECHNICAL',
      status: 'ACTIVE',
      isActive: true,
      assignedWarehouseId: warehouseId,
    });
    await db.insert(customers).values({
      id: customerId,
      name: 'Customer 1',
      phone: '+201000000001',
      address: 'Cairo',
      gpsLat: 30.05,
      gpsLng: 31.24,
      status: 'ACTIVE',
    });
    await db.insert(tickets).values({
      id: ticketId,
      ticketNumber: 'TCK-20261219-0001',
      customerId,
      type: 'INSTALLATION',
      priority: 'HIGH',
      status: 'PENDING',
      description: 'Install fiber',
      createdByUserId: ADMIN.userId,
    });

    const pushSpy = vi.spyOn(NotificationsService.prototype, 'enqueuePush');
    try {
      const batch = await service.runMorningBatch(ADMIN.userId);
      expect(batch.type).toBe('MORNING');
      expect(batch.status).toBe('DRAFT');
      expect(batch.suggestions).toHaveLength(1);
      expect(batch.suggestions![0].suggestedTechnicianId).toBe(techId);
      expect(batch.technicianSnapshots[techId]).toEqual({
        monthlyCompletedInstalls: 0,
        activeLoadAtRun: 0,
        warehouseId,
      });

      const [ticketAfter] = await db.select().from(tickets).where(eq(tickets.id, ticketId));
      expect(ticketAfter.status).toBe('PENDING');
      expect(ticketAfter.assignedTechnicianId).toBeNull();
      expect(pushSpy).not.toHaveBeenCalled();
    } finally {
      pushSpy.mockRestore();
    }
  });

  it('excludes ON_LEAVE, INACTIVE, and inactive-warehouse techs while including eligible techs without check-in', async () => {
    const activeWhId = 'bbbb1111-1111-4111-8111-111111111111';
    const inactiveWhId = 'bbbb2222-2222-4222-8222-222222222222';
    const eligibleTechId = 'cccc1111-1111-4111-8111-111111111111';
    const onLeaveTechId = 'cccc2222-2222-4222-8222-222222222222';
    const inactiveTechId = 'cccc3333-3333-4333-8333-333333333333';
    const inactiveWhTechId = 'cccc4444-4444-4444-8444-444444444444';
    const customerId = 'dddd1111-1111-4111-8111-111111111111';

    await db.insert(warehouses).values([
      { id: activeWhId, name: 'Active WH', gpsLat: 30.04, gpsLng: 31.23, isActive: true },
      { id: inactiveWhId, name: 'Inactive WH', gpsLat: 30.04, gpsLng: 31.23, isActive: false },
    ]);
    await db.insert(users).values([
      {
        id: eligibleTechId,
        name: 'Eligible Tech',
        email: 'eligible@alfahd.local',
        passwordHash: 'hash',
        role: Role.TECHNICIAN,
        department: 'TECHNICAL',
        status: 'ACTIVE',
        isActive: true,
        assignedWarehouseId: activeWhId,
      },
      {
        id: onLeaveTechId,
        name: 'On Leave Tech',
        email: 'leave@alfahd.local',
        passwordHash: 'hash',
        role: Role.TECHNICIAN,
        department: 'TECHNICAL',
        status: 'ON_LEAVE',
        isActive: true,
        assignedWarehouseId: activeWhId,
      },
      {
        id: inactiveTechId,
        name: 'Inactive Tech',
        email: 'inactive@alfahd.local',
        passwordHash: 'hash',
        role: Role.TECHNICIAN,
        department: 'TECHNICAL',
        status: 'INACTIVE',
        isActive: false,
        assignedWarehouseId: activeWhId,
      },
      {
        id: inactiveWhTechId,
        name: 'Inactive WH Tech',
        email: 'inactivewh@alfahd.local',
        passwordHash: 'hash',
        role: Role.TECHNICIAN,
        department: 'TECHNICAL',
        status: 'ACTIVE',
        isActive: true,
        assignedWarehouseId: inactiveWhId,
      },
    ]);
    await db.insert(customers).values({
      id: customerId,
      name: 'Customer 1',
      phone: '+201000000001',
      address: 'Cairo',
      gpsLat: 30.05,
      gpsLng: 31.24,
      status: 'ACTIVE',
    });
    await db.insert(tickets).values({
      ticketNumber: 'TCK-20261225-0001',
      customerId,
      type: 'MAINTENANCE',
      priority: 'HIGH',
      status: 'PENDING',
      description: 'Repair',
      createdByUserId: ADMIN.userId,
    });

    const batch = await service.runMorningBatch(ADMIN.userId);
    expect(Object.keys(batch.technicianSnapshots)).toEqual([eligibleTechId]);
    expect(batch.suggestions![0].suggestedTechnicianId).toBe(eligibleTechId);
  });

  it('normalizes weekdays by deduping and sorting', () => {
    expect(normalizeMorningBatchSettings({ weekdays: [4, 0, 2, 0] }).weekdays).toEqual([0, 2, 4]);
  });

  it('counts Cairo month installs, active load, and enforces dailyCap from system_settings', async () => {
    const warehouseId = 'bbbb1111-1111-4111-8111-111111111111';
    const techBusyId = 'cccc1111-1111-4111-8111-111111111111';
    const techFreeId = 'cccc2222-2222-4222-8222-222222222222';
    const customerId = 'dddd1111-1111-4111-8111-111111111111';

    await db.insert(warehouses).values({
      id: warehouseId,
      name: 'Cairo WH',
      gpsLat: 30.04,
      gpsLng: 31.23,
      isActive: true,
    });
    await db.insert(users).values([
      {
        id: techBusyId,
        name: 'Tech Busy',
        email: 'busy@alfahd.local',
        passwordHash: 'hash',
        role: Role.TECHNICIAN,
        department: 'TECHNICAL',
        status: 'ACTIVE',
        isActive: true,
        assignedWarehouseId: warehouseId,
      },
      {
        id: techFreeId,
        name: 'Tech Free',
        email: 'free@alfahd.local',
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
      name: 'Customer Cairo',
      phone: '+201000000009',
      address: 'Cairo',
      gpsLat: 30.05,
      gpsLng: 31.24,
      status: 'ACTIVE',
    });

    await db.insert(systemSettings).values({
      key: MORNING_BATCH_SETTING_KEY,
      value: {
        ...DEFAULT_MORNING_BATCH_SETTINGS,
        dailyCap: 1,
      },
      updatedBy: ADMIN.userId,
    });

    await db.insert(tickets).values([
      // Completed Dec 1 00:30 Cairo time (2026-11-30T22:30:00Z) -> counts in Dec 2026
      {
        ticketNumber: 'TCK-20261201-0001',
        customerId,
        type: 'INSTALLATION',
        priority: 'MEDIUM',
        status: 'COMPLETED',
        description: 'Dec boundary install',
        assignedTechnicianId: techBusyId,
        completedAt: new Date('2026-11-30T22:30:00.000Z'),
        createdByUserId: ADMIN.userId,
      },
      // Completed Nov 30 23:30 Cairo time (2026-11-30T21:30:00Z) -> excluded from Dec 2026
      {
        ticketNumber: 'TCK-20261130-0001',
        customerId,
        type: 'INSTALLATION',
        priority: 'MEDIUM',
        status: 'COMPLETED',
        description: 'Nov install',
        assignedTechnicianId: techBusyId,
        completedAt: new Date('2026-11-30T21:30:00.000Z'),
        createdByUserId: ADMIN.userId,
      },
      // Active ticket puts techBusy at dailyCap (1)
      {
        ticketNumber: 'TCK-20261215-0001',
        customerId,
        type: 'MAINTENANCE',
        priority: 'MEDIUM',
        status: 'IN_PROGRESS',
        description: 'Active job',
        assignedTechnicianId: techBusyId,
        createdByUserId: ADMIN.userId,
      },
      // Pending ticket should go to techFree
      {
        ticketNumber: 'TCK-20261215-0002',
        customerId,
        type: 'INSTALLATION',
        priority: 'HIGH',
        status: 'PENDING',
        description: 'New install',
        createdByUserId: ADMIN.userId,
      },
    ]);

    const fixedClockService = {
      now: () => new Date('2026-12-15T06:00:00.000Z'),
    } as ClockService;
    const fixedService = new DispatchService(
      db,
      queue as unknown as Queue,
      undefined,
      fixedClockService,
    );

    const batch = await fixedService.runMorningBatch(ADMIN.userId);
    expect(batch.runDate).toBe('2026-12-15');
    expect(batch.technicianSnapshots[techBusyId]).toEqual({
      monthlyCompletedInstalls: 1,
      activeLoadAtRun: 1,
      warehouseId,
    });
    expect(batch.technicianSnapshots[techFreeId]).toEqual({
      monthlyCompletedInstalls: 0,
      activeLoadAtRun: 0,
      warehouseId,
    });
    expect(batch.suggestions).toHaveLength(1);
    expect(batch.suggestions![0].suggestedTechnicianId).toBe(techFreeId);
  });

  it('skips already-PROPOSED tickets on re-run without hitting the unique index', async () => {
    const warehouseId = 'bbbb1111-1111-4111-8111-111111111111';
    const techId = 'cccc1111-1111-4111-8111-111111111111';
    const customerId = 'dddd1111-1111-4111-8111-111111111111';

    await db.insert(warehouses).values({
      id: warehouseId,
      name: 'Main WH',
      gpsLat: 30.04,
      gpsLng: 31.23,
      isActive: true,
    });
    await db.insert(users).values({
      id: techId,
      name: 'Tech 1',
      email: 'tech1@alfahd.local',
      passwordHash: 'hash',
      role: Role.TECHNICIAN,
      department: 'TECHNICAL',
      status: 'ACTIVE',
      isActive: true,
      assignedWarehouseId: warehouseId,
    });
    await db.insert(customers).values({
      id: customerId,
      name: 'Customer 1',
      phone: '+201000000001',
      address: 'Cairo',
      gpsLat: 30.05,
      gpsLng: 31.24,
      status: 'ACTIVE',
    });
    await db.insert(tickets).values({
      ticketNumber: 'TCK-20261225-0002',
      customerId,
      type: 'INSTALLATION',
      priority: 'HIGH',
      status: 'PENDING',
      description: 'Install fiber',
      createdByUserId: ADMIN.userId,
    });

    const first = await service.runMorningBatch(ADMIN.userId);
    expect(first.suggestions).toHaveLength(1);

    const second = await service.runMorningBatch(ADMIN.userId);
    expect(second.suggestions).toHaveLength(0);
    expect(second.unplacedTicketIds).toEqual([]);
  });

  it('filters listBatches by type, status, runDate and throws NotFoundException for unknown batch id', async () => {
    const batch = await service.runMorningBatch(ADMIN.userId);

    const matching = await service.listBatches({
      type: 'MORNING',
      status: 'DRAFT',
      runDate: batch.runDate,
      page: 1,
      limit: 10,
    });
    expect(matching.total).toBe(1);
    expect(matching.items[0].id).toBe(batch.id);

    const nonMatchingDate = await service.listBatches({
      type: 'MORNING',
      status: 'DRAFT',
      runDate: '2000-01-01',
    });
    expect(nonMatchingDate.total).toBe(0);
    expect(nonMatchingDate.items).toEqual([]);

    const nonMatchingStatus = await service.listBatches({
      status: 'COMPLETED',
    });
    expect(nonMatchingStatus.total).toBe(0);

    await expect(service.getBatchById('99999999-9999-4999-8999-999999999999')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('places tickets with missing customer GPS and dailyCap overflow into unplacedTicketIds and leaves them PENDING', async () => {
    const warehouseId = 'bbbb1111-1111-4111-8111-111111111111';
    const techId = 'cccc1111-1111-4111-8111-111111111111';
    const gpsCustomerId = 'dddd1111-1111-4111-8111-111111111111';
    const noGpsCustomerId = 'dddd2222-2222-4222-8222-222222222222';
    const placedTicketId = 'eeee1111-1111-4111-8111-111111111111';
    const overflowTicketId = 'eeee2222-2222-4222-8222-222222222222';
    const noGpsTicketId = 'eeee3333-3333-4333-8333-333333333333';

    await db.insert(warehouses).values({
      id: warehouseId,
      name: 'Main WH',
      gpsLat: 30.04,
      gpsLng: 31.23,
      isActive: true,
    });
    await db.insert(users).values({
      id: techId,
      name: 'Tech 1',
      email: 'tech-cap@alfahd.local',
      passwordHash: 'hash',
      role: Role.TECHNICIAN,
      department: 'TECHNICAL',
      status: 'ACTIVE',
      isActive: true,
      assignedWarehouseId: warehouseId,
    });
    await db.insert(customers).values([
      {
        id: gpsCustomerId,
        name: 'GPS Customer',
        phone: '+201000000010',
        address: 'Cairo',
        gpsLat: 30.05,
        gpsLng: 31.24,
        status: 'ACTIVE',
      },
      {
        id: noGpsCustomerId,
        name: 'No GPS Customer',
        phone: '+201000000011',
        address: 'Unknown',
        gpsLat: null,
        gpsLng: null,
        status: 'SUSPENDED',
      },
    ]);
    await db.insert(systemSettings).values({
      key: MORNING_BATCH_SETTING_KEY,
      value: {
        ...DEFAULT_MORNING_BATCH_SETTINGS,
        dailyCap: 1,
      },
      updatedBy: ADMIN.userId,
    });
    await db.insert(tickets).values([
      {
        id: placedTicketId,
        ticketNumber: 'TCK-20261226-0001',
        customerId: gpsCustomerId,
        type: 'INSTALLATION',
        priority: 'URGENT',
        status: 'PENDING',
        description: 'Placed urgent install',
        createdByUserId: ADMIN.userId,
      },
      {
        id: overflowTicketId,
        ticketNumber: 'TCK-20261226-0002',
        customerId: gpsCustomerId,
        type: 'MAINTENANCE',
        priority: 'LOW',
        status: 'PENDING',
        description: 'Overflow due to dailyCap',
        createdByUserId: ADMIN.userId,
      },
      {
        id: noGpsTicketId,
        ticketNumber: 'TCK-20261226-0003',
        customerId: noGpsCustomerId,
        type: 'INSTALLATION',
        priority: 'HIGH',
        status: 'PENDING',
        description: 'Missing customer GPS',
        createdByUserId: ADMIN.userId,
      },
    ]);

    const batch = await service.runMorningBatch(ADMIN.userId);
    expect(batch.suggestions).toHaveLength(1);
    expect(batch.suggestions![0].ticketId).toBe(placedTicketId);
    expect(batch.unplacedTicketIds.sort()).toEqual([overflowTicketId, noGpsTicketId].sort());

    const dbTickets = await db.select().from(tickets);
    for (const row of dbTickets) {
      expect(row.status).toBe('PENDING');
      expect(row.assignedTechnicianId).toBeNull();
    }
  });
});
