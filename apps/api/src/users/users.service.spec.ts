import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Role } from '@alfahd/types';
import { BadRequestException } from '@nestjs/common';
import { UsersService } from './users.service.js';
import type { Db } from '../database/database.module.js';
import type { EmailService } from '../email/email.service.js';
import type { SessionService } from '../redis/session.service.js';
import type { User } from '../database/schema/index.js';

describe('UsersService', () => {
  let service: UsersService;
  let dbMock: {
    select: ReturnType<typeof vi.fn>;
    transaction: ReturnType<typeof vi.fn>;
    insert: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
  };
  let emailServiceMock: { send: ReturnType<typeof vi.fn> };
  let sessionServiceMock: {
    revokeAllSessions: ReturnType<typeof vi.fn>;
    createSession?: ReturnType<typeof vi.fn>;
  };
  let setSpy: ReturnType<typeof vi.fn>;

  const baseUser: User = {
    id: 'user-1',
    name: 'Ahmed Mostafa',
    email: 'ahmed@alfahd.local',
    passwordHash: 'hash',
    role: Role.TECHNICIAN,
    department: 'TECHNICAL',
    phone: null,
    nationalId: null,
    hireDate: null,
    profilePhotoKey: null,
    status: 'ACTIVE',
    assignedWarehouseId: null,
    isActive: true,
    createdAt: new Date('2026-01-01T08:00:00Z'),
    updatedAt: new Date('2026-01-01T08:00:00Z'),
  };

  beforeEach(() => {
    emailServiceMock = { send: vi.fn().mockResolvedValue(undefined) };
    sessionServiceMock = { revokeAllSessions: vi.fn().mockResolvedValue(0) };
    setSpy = vi.fn((vals: Record<string, unknown>) => ({
      where: vi.fn(() => ({
        returning: vi.fn().mockResolvedValue([{ ...baseUser, ...vals }]),
      })),
    }));
    dbMock = {
      // Default: a row exists (used by findRowOrThrow). Tests that must see an
      // empty table (e.g. duplicate-email check) override `select`.
      select: vi.fn(() => ({
        from: vi.fn(() => ({
          where: vi.fn(() => ({
            limit: vi.fn().mockResolvedValue([baseUser]),
            for: vi.fn(() => ({
              limit: vi.fn().mockResolvedValue([{ id: 'warehouse-123', isActive: true }]),
            })),
            orderBy: vi.fn(() => ({
              limit: vi.fn(() => ({ offset: vi.fn().mockResolvedValue([baseUser]) })),
            })),
            then: undefined,
          })),
        })),
      })),
      transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => cb(dbMock)),
      insert: vi.fn(() => ({
        values: vi.fn((vals: Record<string, unknown>) => ({
          returning: vi.fn().mockResolvedValue([{ ...baseUser, ...vals }]),
        })),
      })),
      update: vi.fn(() => ({ set: setSpy })),
    };
    service = new UsersService(
      dbMock as unknown as Db,
      emailServiceMock as unknown as EmailService,
      sessionServiceMock as unknown as SessionService,
    );
  });

  describe('createEmployee — welcome email (SEC-02)', () => {
    it('HTML-escapes the name before interpolating it into the email body', async () => {
      dbMock.select = vi.fn(() => ({
        from: vi.fn(() => ({
          where: vi.fn(() => ({ limit: vi.fn().mockResolvedValue([]) })),
        })),
      }));

      const payload = '<img src=x onerror=alert(document.cookie)>';
      await service.createEmployee({
        name: payload,
        email: 'newbie@alfahd.local',
        role: Role.CS,
      });

      expect(emailServiceMock.send).toHaveBeenCalledTimes(1);
      const sent = emailServiceMock.send.mock.calls[0][0] as { html: string; text: string };
      expect(sent.html).not.toContain('<img');
      expect(sent.html).toContain('&lt;img src=x onerror=alert(document.cookie)&gt;');
      // Plain-text part carries the raw name safely (no HTML interpretation).
      expect(sent.text).toContain(payload);
    });
  });

  describe('updateEmployeeStatus — isActive vs status reconciliation (SIMP-04)', () => {
    it.each([
      ['ACTIVE', true],
      ['ON_LEAVE', true],
      ['INACTIVE', false],
    ] as const)('sets isActive=%s when status is %s', async (status, expectedIsActive) => {
      const updated = await service.updateEmployeeStatus('user-1', status, 'Reason', 'admin-1');

      expect(setSpy).toHaveBeenCalledWith(
        expect.objectContaining({ status, isActive: expectedIsActive }),
      );
      expect(updated.isActive).toBe(expectedIsActive);
      expect(updated.status).toBe(status);
    });

    it('keeps ON_LEAVE accounts able to authenticate (sessions/login stay valid)', async () => {
      const updated = await service.updateEmployeeStatus('user-1', 'ON_LEAVE', 'Reason', 'admin-1');
      // AuthService.findActiveUserByEmail only rejects isActive=false users, so
      // an ON_LEAVE employee keeps their sessions per spec scenario 5, while
      // `status !== 'ACTIVE'` still excludes them from check-in/assignment.
      expect(updated.isActive).toBe(true);
      expect(updated.status).not.toBe('ACTIVE');
    });
  });

  describe('deactivation revokes sessions (HARD-05)', () => {
    it('revokes all sessions when a user is deactivated', async () => {
      const updated = await service.deactivate('user-1', 'admin-9');

      expect(updated.isActive).toBe(false);
      expect(sessionServiceMock.revokeAllSessions).toHaveBeenCalledWith('user-1');
    });

    it('keeps sessions for updates that do not deactivate', async () => {
      await service.update('user-1', { role: Role.CS });

      expect(sessionServiceMock.revokeAllSessions).not.toHaveBeenCalled();
    });

    it('rejects self-deactivation before touching sessions (controller passes the caller)', async () => {
      await expect(service.update('user-1', { isActive: false }, 'user-1')).rejects.toThrow(
        BadRequestException,
      );
      await expect(service.deactivate('user-1', 'user-1')).rejects.toThrow(BadRequestException);

      expect(sessionServiceMock.revokeAllSessions).not.toHaveBeenCalled();
    });

    it('rejects self-deactivation with differently cased identifiers', async () => {
      await expect(service.update('USER-1', { isActive: false }, 'user-1')).rejects.toThrow(
        BadRequestException,
      );
      await expect(service.deactivate('USER-1', 'user-1')).rejects.toThrow(BadRequestException);
      expect(sessionServiceMock.revokeAllSessions).not.toHaveBeenCalled();
    });

    it('revokes sessions for the persisted ID even when request casing differs', async () => {
      await service.update('USER-1', { isActive: false }, 'admin-9');
      expect(sessionServiceMock.revokeAllSessions).toHaveBeenCalledWith('user-1');
    });
  });

  describe('employee warehouse assignment validation', () => {
    const mockSequences = (sequences: unknown[]) => {
      let callCount = 0;
      dbMock.select = vi.fn(() => ({
        from: vi.fn(() => ({
          where: vi.fn(() => {
            const result = sequences[callCount++];
            return {
              limit: vi.fn().mockResolvedValue(result),
              for: vi.fn(() => ({
                limit: vi.fn().mockResolvedValue(result),
              })),
            };
          }),
        })),
      }));
    };

    it('rejects createEmployee with BadRequestException when assigned warehouse is inactive', async () => {
      mockSequences([
        [], // duplicate email check
        [{ id: 'wh-inactive', isActive: false }], // warehouse check
      ]);

      await expect(
        service.createEmployee({
          name: 'Technician Test',
          email: 'tech@alfahd.local',
          role: Role.TECHNICIAN,
          assignedWarehouseId: 'wh-inactive',
        }),
      ).rejects.toThrow('Cannot assign employee to a deactivated warehouse');
    });

    it('rejects updateEmployee with BadRequestException when assigned warehouse is inactive', async () => {
      mockSequences([
        [baseUser], // findRowOrThrow
        [{ id: 'wh-inactive', isActive: false }], // warehouse check
      ]);

      await expect(
        service.updateEmployee('user-1', {
          assignedWarehouseId: 'wh-inactive',
        }),
      ).rejects.toThrow('Cannot assign employee to a deactivated warehouse');
    });
  });

  describe('updateEmployee — null clears and hireDate immutability', () => {
    it('persists phone: null when clearing phone', async () => {
      const techUser: User = { ...baseUser, assignedWarehouseId: 'warehouse-123' };
      dbMock.select = vi.fn(() => ({
        from: vi.fn(() => ({
          where: vi.fn(() => ({
            limit: vi.fn().mockResolvedValue([techUser]),
          })),
        })),
      }));

      await service.updateEmployee('user-1', { phone: null });

      expect(setSpy).toHaveBeenCalledWith(expect.objectContaining({ phone: null }));
    });

    it('persists assignedWarehouseId: null for non-technician employees', async () => {
      const csUser: User = { ...baseUser, role: Role.CS, department: 'CUSTOMER_SERVICE' };
      dbMock.select = vi.fn(() => ({
        from: vi.fn(() => ({
          where: vi.fn(() => ({
            limit: vi.fn().mockResolvedValue([csUser]),
          })),
        })),
      }));

      await service.updateEmployee('user-1', { assignedWarehouseId: null });

      expect(setSpy).toHaveBeenCalledWith(expect.objectContaining({ assignedWarehouseId: null }));
    });

    it('rejects assignedWarehouseId: null for TECHNICIAN employees', async () => {
      await expect(service.updateEmployee('user-1', { assignedWarehouseId: null })).rejects.toThrow(
        BadRequestException,
      );
    });

    it('never writes hireDate even if supplied on updateEmployee at runtime', async () => {
      const techUser: User = { ...baseUser, assignedWarehouseId: 'warehouse-123' };
      dbMock.select = vi.fn(() => ({
        from: vi.fn(() => ({
          where: vi.fn(() => ({
            limit: vi.fn().mockResolvedValue([techUser]),
          })),
        })),
      }));

      await service.updateEmployee('user-1', {
        name: 'Updated Name',
        hireDate: '2026-05-01',
      } as Parameters<typeof service.updateEmployee>[1]);

      const persistedUpdates = setSpy.mock.calls[0][0] as Record<string, unknown>;
      expect(persistedUpdates.name).toBe('Updated Name');
      expect('hireDate' in persistedUpdates).toBe(false);
    });
  });

  describe('findEmployeesForLookup', () => {
    let whereSpy: ReturnType<typeof vi.fn>;
    let limitSpy: ReturnType<typeof vi.fn>;

    beforeEach(() => {
      limitSpy = vi.fn().mockResolvedValue([baseUser]);
      const orderBySpy = vi.fn(() => ({ limit: limitSpy }));
      whereSpy = vi.fn(() => ({ orderBy: orderBySpy }));
      dbMock.select = vi.fn(() => ({
        from: vi.fn(() => ({ where: whereSpy })),
      }));
    });

    it('uses default limit 50 and clamps limit > 100 to 100', async () => {
      await service.findEmployeesForLookup({});
      expect(whereSpy).toHaveBeenCalledWith(undefined);
      expect(limitSpy).toHaveBeenLastCalledWith(50);

      await service.findEmployeesForLookup({ limit: 250 });
      expect(limitSpy).toHaveBeenLastCalledWith(100);

      await service.findEmployeesForLookup({ limit: 25 });
      expect(limitSpy).toHaveBeenLastCalledWith(25);
    });

    it('applies role, warehouseId/warehouse_id, status (ACTIVE/ON_LEAVE/INACTIVE), and trimmed q filters', async () => {
      await service.findEmployeesForLookup({
        role: Role.ADMIN,
        warehouseId: 'wh-1',
        status: 'ACTIVE',
        q: '  Ahmed ',
      });
      expect(whereSpy).toHaveBeenLastCalledWith(expect.anything());

      await service.findEmployeesForLookup({
        warehouse_id: 'wh-2',
        status: 'ON_LEAVE',
      });
      expect(whereSpy).toHaveBeenLastCalledWith(expect.anything());

      await service.findEmployeesForLookup({
        status: 'INACTIVE',
      });
      expect(whereSpy).toHaveBeenLastCalledWith(expect.anything());
    });
  });
});
