import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Role } from '@alfahd/types';
import type * as schema from '../../../database/schema/index.js';
import type { User } from '../../../database/schema/index.js';
import {
  UsersRepository,
  WAREHOUSE_MANAGER_ROLES,
  validateActiveTechnician,
  validateActiveWarehouseManager,
} from './users.repository.js';

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Test Employee',
    email: 'employee@alfahd.local',
    passwordHash: 'hash',
    role: Role.ADMIN,
    department: 'MANAGEMENT',
    phone: '+201000000000',
    nationalId: '29001011234567',
    hireDate: '2026-01-01',
    profilePhotoKey: null,
    status: 'ACTIVE',
    assignedWarehouseId: null,
    isActive: true,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
    ...overrides,
  };
}

describe('UsersRepository domain validators', () => {
  describe('validateActiveWarehouseManager', () => {
    it('exports ADMIN and WAREHOUSE_STAFF as the allowed warehouse manager roles', () => {
      expect(WAREHOUSE_MANAGER_ROLES).toEqual([Role.ADMIN, Role.WAREHOUSE_STAFF]);
    });

    it('allows ACTIVE ADMIN with isActive=true', () => {
      const admin = makeUser({ role: Role.ADMIN, status: 'ACTIVE', isActive: true });
      expect(validateActiveWarehouseManager(admin, admin.id)).toBe(admin);
    });

    it('allows ACTIVE WAREHOUSE_STAFF with isActive=true', () => {
      const staff = makeUser({
        id: '22222222-2222-4222-8222-222222222222',
        role: Role.WAREHOUSE_STAFF,
        department: 'WAREHOUSE',
        status: 'ACTIVE',
        isActive: true,
      });
      expect(validateActiveWarehouseManager(staff, staff.id)).toBe(staff);
    });

    it('throws NotFoundException when manager is null or undefined', () => {
      expect(() => validateActiveWarehouseManager(null, 'missing-id')).toThrow(NotFoundException);
      expect(() => validateActiveWarehouseManager(undefined, 'missing-id')).toThrow(
        NotFoundException,
      );
    });

    it('throws BadRequestException for TECHNICIAN and CS roles', () => {
      const tech = makeUser({ role: Role.TECHNICIAN });
      const cs = makeUser({ role: Role.CS });

      expect(() => validateActiveWarehouseManager(tech, tech.id)).toThrow(BadRequestException);
      expect(() => validateActiveWarehouseManager(cs, cs.id)).toThrow(BadRequestException);
    });

    it('throws ConflictException when manager is ON_LEAVE, INACTIVE, or isActive=false', () => {
      const onLeaveAdmin = makeUser({ role: Role.ADMIN, status: 'ON_LEAVE', isActive: true });
      const inactiveStaff = makeUser({
        role: Role.WAREHOUSE_STAFF,
        status: 'INACTIVE',
        isActive: false,
      });
      const disabledActiveAdmin = makeUser({
        role: Role.ADMIN,
        status: 'ACTIVE',
        isActive: false,
      });

      expect(() => validateActiveWarehouseManager(onLeaveAdmin, onLeaveAdmin.id)).toThrow(
        ConflictException,
      );
      expect(() => validateActiveWarehouseManager(inactiveStaff, inactiveStaff.id)).toThrow(
        ConflictException,
      );
      expect(() =>
        validateActiveWarehouseManager(disabledActiveAdmin, disabledActiveAdmin.id),
      ).toThrow(ConflictException);
    });
  });

  describe('validateActiveTechnician', () => {
    it('allows ACTIVE TECHNICIAN with isActive=true', () => {
      const tech = makeUser({ role: Role.TECHNICIAN, status: 'ACTIVE', isActive: true });
      expect(validateActiveTechnician(tech, tech.id)).toBe(tech);
    });

    it('throws NotFoundException, BadRequestException, and ConflictException for invalid technicians', () => {
      expect(() => validateActiveTechnician(null, 'missing')).toThrow(NotFoundException);
      expect(() => validateActiveTechnician(makeUser({ role: Role.ADMIN }), 'admin-id')).toThrow(
        BadRequestException,
      );
      expect(() =>
        validateActiveTechnician(
          makeUser({ role: Role.TECHNICIAN, status: 'ON_LEAVE', isActive: true }),
          'tech-on-leave',
        ),
      ).toThrow(ConflictException);
    });
  });

  describe('UsersRepository.ensureActiveWarehouseManager', () => {
    let repo: UsersRepository;

    beforeEach(() => {
      const mockDb = {} as unknown as NodePgDatabase<typeof schema>;
      repo = new UsersRepository(mockDb);
    });

    it('locks the user row via findByIdForUpdate(managerId, tx) and validates it', async () => {
      const staff = makeUser({
        id: '33333333-3333-4333-8333-333333333333',
        role: Role.WAREHOUSE_STAFF,
        status: 'ACTIVE',
        isActive: true,
      });
      const fakeTx = {} as unknown as NodePgDatabase<typeof schema>;
      const spy = vi.spyOn(repo, 'findByIdForUpdate').mockResolvedValue(staff);

      const result = await repo.ensureActiveWarehouseManager(staff.id, fakeTx);

      expect(spy).toHaveBeenCalledWith(staff.id, fakeTx);
      expect(result).toBe(staff);
    });

    it('propagates rejection when findByIdForUpdate returns an ineligible or missing user', async () => {
      const fakeTx = {} as unknown as NodePgDatabase<typeof schema>;
      vi.spyOn(repo, 'findByIdForUpdate').mockResolvedValue(null);

      await expect(
        repo.ensureActiveWarehouseManager('99999999-9999-4999-8999-999999999999', fakeTx),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
