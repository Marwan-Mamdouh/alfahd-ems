import { randomUUID } from 'node:crypto';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Role } from '@alfahd/types';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPgliteTestDb, type PgliteTestDb } from '../../test/helpers/pglite-db.js';
import type { Db, DbOrTx } from '../database/database.module.js';
import { employeeStatusHistory, users, warehouses } from '../database/schema/index.js';
import type { EmailService } from '../email/email.service.js';
import type { SessionService } from '../redis/session.service.js';
import { isEligibleTechnician } from './user-eligibility.js';
import { UsersService } from './users.service.js';

describe('UsersService (PGLite integration)', () => {
  let harness: PgliteTestDb;
  let service: UsersService;
  let revokeAllSessions: ReturnType<typeof vi.fn>;
  let emailSend: ReturnType<typeof vi.fn>;

  const adminId = '11111111-1111-4111-8111-111111111111';
  const techId = '22222222-2222-4222-8222-222222222222';
  const staffId = '33333333-3333-4333-8333-333333333333';
  const warehouseId = '44444444-4444-4444-8444-444444444444';

  beforeAll(async () => {
    harness = await createPgliteTestDb();
  });

  afterAll(async () => {
    await harness.close();
  });

  beforeEach(async () => {
    await harness.reset();
    revokeAllSessions = vi.fn().mockResolvedValue(1);
    emailSend = vi.fn().mockResolvedValue(undefined);
    service = new UsersService(
      harness.db as unknown as Db,
      { send: emailSend } as unknown as EmailService,
      { revokeAllSessions } as unknown as SessionService,
    );

    await harness.db.insert(warehouses).values({
      id: warehouseId,
      name: 'Cairo HQ',
      address: 'Cairo',
      isActive: true,
    });

    await harness.db.insert(users).values([
      {
        id: adminId,
        name: 'Admin User',
        email: 'admin@alfahd.local',
        passwordHash: 'hash',
        role: Role.ADMIN,
        status: 'ACTIVE',
        isActive: true,
      },
      {
        id: techId,
        name: 'Tech User',
        email: 'tech@alfahd.local',
        passwordHash: 'hash',
        role: Role.TECHNICIAN,
        status: 'ACTIVE',
        isActive: true,
        assignedWarehouseId: warehouseId,
      },
      {
        id: staffId,
        name: 'Warehouse Staff',
        email: 'staff@alfahd.local',
        passwordHash: 'hash',
        role: Role.WAREHOUSE_STAFF,
        status: 'ACTIVE',
        isActive: true,
      },
    ]);
  });

  describe('updateEmployeeStatus', () => {
    it('does NOT revoke sessions on ON_LEAVE and keeps isActive=true, then revokes on INACTIVE', async () => {
      const onLeave = await service.updateEmployeeStatus(
        techId,
        'ON_LEAVE',
        'Annual leave',
        adminId,
      );
      expect(onLeave.status).toBe('ON_LEAVE');
      expect(onLeave.isActive).toBe(true);
      expect(revokeAllSessions).not.toHaveBeenCalled();

      const reactivated = await service.updateEmployeeStatus(techId, 'ACTIVE', 'Returned', adminId);
      expect(reactivated.status).toBe('ACTIVE');
      expect(reactivated.isActive).toBe(true);
      expect(revokeAllSessions).not.toHaveBeenCalled();

      const deactivated = await service.updateEmployeeStatus(
        techId,
        'INACTIVE',
        'Left company',
        adminId,
      );
      expect(deactivated.status).toBe('INACTIVE');
      expect(deactivated.isActive).toBe(false);
      expect(revokeAllSessions).toHaveBeenCalledTimes(1);
      expect(revokeAllSessions).toHaveBeenCalledWith(techId);

      const history = await harness.db
        .select()
        .from(employeeStatusHistory)
        .where(eq(employeeStatusHistory.employeeId, techId))
        .orderBy(employeeStatusHistory.createdAt);

      expect(
        history.map(({ actorId, previousStatus, status, reason }) => ({
          actorId,
          previousStatus,
          status,
          reason,
        })),
      ).toEqual([
        { actorId: adminId, previousStatus: 'ACTIVE', status: 'ON_LEAVE', reason: 'Annual leave' },
        { actorId: adminId, previousStatus: 'ON_LEAVE', status: 'ACTIVE', reason: 'Returned' },
        { actorId: adminId, previousStatus: 'ACTIVE', status: 'INACTIVE', reason: 'Left company' },
      ]);
    });

    it('rolls back status and isActive and does not revoke sessions when audit insert fails', async () => {
      await expect(
        service.updateEmployeeStatus(techId, 'INACTIVE', 'Invalid actor', randomUUID()),
      ).rejects.toThrow();

      const [after] = await harness.db.select().from(users).where(eq(users.id, techId));
      expect(after?.status).toBe('ACTIVE');
      expect(after?.isActive).toBe(true);
      expect(revokeAllSessions).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('syncs status=INACTIVE, writes status history, and revokes sessions when isActive=false', async () => {
      const updated = await service.update(techId, { isActive: false }, adminId);
      expect(updated.isActive).toBe(false);
      expect(revokeAllSessions).toHaveBeenCalledTimes(1);
      expect(revokeAllSessions).toHaveBeenCalledWith(techId);

      const [row] = await harness.db.select().from(users).where(eq(users.id, techId));
      expect(row?.status).toBe('INACTIVE');
      expect(row?.isActive).toBe(false);

      const history = await harness.db
        .select()
        .from(employeeStatusHistory)
        .where(eq(employeeStatusHistory.employeeId, techId));
      expect(history).toHaveLength(1);
      expect(history[0]?.actorId).toBe(adminId);
      expect(history[0]?.previousStatus).toBe('ACTIVE');
      expect(history[0]?.status).toBe('INACTIVE');
    });

    it('syncs status=ACTIVE when reactivating an INACTIVE user without overwriting ON_LEAVE', async () => {
      await service.updateEmployeeStatus(techId, 'INACTIVE', 'Paused', adminId);
      revokeAllSessions.mockClear();

      await service.update(techId, { isActive: true }, adminId);
      const [reactivated] = await harness.db.select().from(users).where(eq(users.id, techId));
      expect(reactivated?.status).toBe('ACTIVE');
      expect(reactivated?.isActive).toBe(true);

      await service.updateEmployeeStatus(techId, 'ON_LEAVE', 'Vacation', adminId);
      await service.update(techId, { isActive: true }, adminId);
      const [stillOnLeave] = await harness.db.select().from(users).where(eq(users.id, techId));
      expect(stillOnLeave?.status).toBe('ON_LEAVE');
      expect(stillOnLeave?.isActive).toBe(true);
      expect(revokeAllSessions).not.toHaveBeenCalled();
    });
  });

  describe('ensureActiveTechnician and ensureActiveWarehouseManager', () => {
    it('validates technician and warehouse manager inside a PGLite transaction using tx', async () => {
      await harness.db.transaction(async (tx) => {
        const dbTx = tx as unknown as DbOrTx;
        const tech = await service.ensureActiveTechnician(techId, dbTx, 'assign router');
        expect(tech.id).toBe(techId);

        const manager = await service.ensureActiveWarehouseManager(staffId, dbTx);
        expect(manager.id).toBe(staffId);
      });
    });

    it('rejects missing, wrong-role, and inactive/on-leave users', async () => {
      await expect(service.ensureActiveTechnician(randomUUID())).rejects.toThrow(NotFoundException);
      await expect(service.ensureActiveTechnician(adminId)).rejects.toThrow(BadRequestException);

      await service.updateEmployeeStatus(techId, 'ON_LEAVE', 'Vacation', adminId);
      await expect(service.ensureActiveTechnician(techId)).rejects.toThrow(ConflictException);

      await expect(service.ensureActiveWarehouseManager(techId)).rejects.toThrow(
        BadRequestException,
      );
      await service.updateEmployeeStatus(staffId, 'INACTIVE', 'Left', adminId);
      await expect(service.ensureActiveWarehouseManager(staffId)).rejects.toThrow(
        ConflictException,
      );
    });
  });

  describe('isEligibleTechnician', () => {
    it('enforces role, status, isActive, and optional assignedWarehouseId', () => {
      expect(
        isEligibleTechnician({
          role: Role.TECHNICIAN,
          status: 'ACTIVE',
          isActive: true,
          assignedWarehouseId: warehouseId,
        }),
      ).toBe(true);

      expect(
        isEligibleTechnician({
          role: Role.TECHNICIAN,
          status: 'ACTIVE',
          isActive: false,
          assignedWarehouseId: warehouseId,
        }),
      ).toBe(false);

      expect(
        isEligibleTechnician({
          role: Role.TECHNICIAN,
          status: 'ON_LEAVE',
          isActive: true,
          assignedWarehouseId: warehouseId,
        }),
      ).toBe(false);

      expect(
        isEligibleTechnician({
          role: Role.ADMIN,
          status: 'ACTIVE',
          isActive: true,
          assignedWarehouseId: warehouseId,
        }),
      ).toBe(false);

      expect(
        isEligibleTechnician(
          {
            role: Role.TECHNICIAN,
            status: 'ACTIVE',
            isActive: true,
            assignedWarehouseId: null,
          },
          { requireWarehouse: true },
        ),
      ).toBe(false);
    });
  });
});
