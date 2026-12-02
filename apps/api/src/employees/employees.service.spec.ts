import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { Role } from '@alfahd/types';
import { EmployeesService } from './employees.service.js';
import type { User } from '../database/schema/index.js';
import type { UsersService } from '../users/users.service.js';
import type { StorageService } from '../storage/storage.interface.js';
import type { SessionService } from '../redis/session.service.js';

describe('EmployeesService', () => {
  let service: EmployeesService;
  let usersServiceMock: {
    createEmployee: ReturnType<typeof vi.fn>;
    findEmployees: ReturnType<typeof vi.fn>;
    findEmployeesForLookup: ReturnType<typeof vi.fn>;
    findEmployeeById: ReturnType<typeof vi.fn>;
    updateEmployee: ReturnType<typeof vi.fn>;
    updateEmployeeStatus: ReturnType<typeof vi.fn>;
    updateProfilePhotoKey: ReturnType<typeof vi.fn>;
  };
  let storageServiceMock: {
    uploadFile: ReturnType<typeof vi.fn>;
    deleteFile: ReturnType<typeof vi.fn>;
    getOptimizedUrl: ReturnType<typeof vi.fn>;
  };
  let sessionServiceMock: {
    revokeAllSessions: ReturnType<typeof vi.fn>;
  };

  const mockUser: User = {
    id: 'user-123',
    name: 'Ahmed Mostafa',
    email: 'ahmed@alfahd.local',
    passwordHash: 'hash',
    role: 'TECHNICIAN',
    department: 'TECHNICAL',
    phone: '+201012345678',
    nationalId: '29501011234567',
    hireDate: '2026-01-15',
    profilePhotoKey: 'old-key',
    status: 'ACTIVE',
    assignedWarehouseId: 'warehouse-123',
    isActive: true,
    createdAt: new Date('2026-01-15T08:00:00Z'),
    updatedAt: new Date('2026-01-15T08:00:00Z'),
  };

  beforeEach(() => {
    usersServiceMock = {
      createEmployee: vi.fn(),
      findEmployees: vi.fn(),
      findEmployeesForLookup: vi.fn(),
      findEmployeeById: vi.fn().mockResolvedValue(mockUser),
      updateEmployee: vi.fn(),
      updateEmployeeStatus: vi.fn(),
      updateProfilePhotoKey: vi.fn(),
    };

    storageServiceMock = {
      uploadFile: vi.fn().mockResolvedValue({
        publicId: 'employees/photos/new-key',
        url: 'https://cdn.example.com/new-key.jpg',
      }),
      deleteFile: vi.fn().mockResolvedValue(undefined),
      getOptimizedUrl: vi.fn((key: string) => `https://cdn.example.com/${key}`),
    };

    sessionServiceMock = {
      revokeAllSessions: vi.fn().mockResolvedValue(2),
    };

    service = new EmployeesService(
      usersServiceMock as unknown as UsersService,
      storageServiceMock as unknown as StorageService,
      sessionServiceMock as unknown as SessionService,
    );
  });

  describe('create', () => {
    it('creates an employee and returns EmployeeDto', async () => {
      usersServiceMock.createEmployee.mockResolvedValue(mockUser);

      const result = await service.create({
        name: 'Ahmed Mostafa',
        email: 'ahmed@alfahd.local',
        role: Role.TECHNICIAN,
        assignedWarehouseId: 'warehouse-123',
      });

      expect(result.id).toBe('user-123');
      expect(result.name).toBe('Ahmed Mostafa');
      expect(result.role).toBe('TECHNICIAN');
      expect(result.photoUrl).toBe('https://cdn.example.com/old-key');
      expect(usersServiceMock.createEmployee).toHaveBeenCalled();
    });
  });

  describe('photoUrl resolution on employee reads and mutations', () => {
    it('resolves photoUrl via StorageService when profilePhotoKey exists and returns null when absent', async () => {
      usersServiceMock.findEmployees.mockResolvedValue({
        data: [mockUser, { ...mockUser, id: 'user-456', profilePhotoKey: null }],
        total: 2,
      });
      usersServiceMock.findEmployeeById.mockResolvedValueOnce(mockUser).mockResolvedValueOnce({
        ...mockUser,
        id: 'user-456',
        profilePhotoKey: null,
      });
      usersServiceMock.updateEmployee.mockResolvedValue(mockUser);

      const list = await service.findAll({ page: 1, pageSize: 20 });
      expect(list.data[0].photoUrl).toBe('https://cdn.example.com/old-key');
      expect(list.data[1].photoUrl).toBeNull();

      const detailWithPhoto = await service.findOne('user-123');
      expect(detailWithPhoto.photoUrl).toBe('https://cdn.example.com/old-key');

      const detailWithoutPhoto = await service.findOne('user-456');
      expect(detailWithoutPhoto.photoUrl).toBeNull();

      const updated = await service.update('user-123', { name: 'Ahmed Updated' });
      expect(updated.photoUrl).toBe('https://cdn.example.com/old-key');
    });
  });

  describe('updateStatus', () => {
    it('passes the reason and acting administrator to the status change', async () => {
      usersServiceMock.updateEmployeeStatus.mockResolvedValue({
        ...mockUser,
        status: 'ON_LEAVE',
      });

      await service.updateStatus('user-123', 'ON_LEAVE', 'Annual leave', 'admin-123');

      expect(usersServiceMock.updateEmployeeStatus).toHaveBeenCalledWith(
        'user-123',
        'ON_LEAVE',
        'Annual leave',
        'admin-123',
      );
    });

    it('prevents an admin from deactivating their own account', async () => {
      await expect(
        service.updateStatus('user-123', 'INACTIVE', 'Reason', 'user-123'),
      ).rejects.toThrow('Admin cannot deactivate their own account');
      expect(usersServiceMock.updateEmployeeStatus).not.toHaveBeenCalled();
      expect(sessionServiceMock.revokeAllSessions).not.toHaveBeenCalled();
    });

    it('prevents self-deactivation when the UUID uses different casing', async () => {
      await expect(
        service.updateStatus(
          'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'.toUpperCase(),
          'INACTIVE',
          'Reason',
          'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        ),
      ).rejects.toThrow('Admin cannot deactivate their own account');
      expect(usersServiceMock.updateEmployeeStatus).not.toHaveBeenCalled();
    });

    it('revokes sessions using the persisted user ID rather than the requested casing', async () => {
      usersServiceMock.updateEmployeeStatus.mockResolvedValue({
        ...mockUser,
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        status: 'INACTIVE',
      });
      await service.updateStatus(
        'AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA',
        'INACTIVE',
        'Reason',
        'admin-123',
      );
      expect(sessionServiceMock.revokeAllSessions).toHaveBeenCalledWith(
        'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      );
    });

    it('rejects status update if reason is empty', async () => {
      await expect(
        service.updateStatus('user-123', 'INACTIVE', '   ', 'admin-123'),
      ).rejects.toThrow(BadRequestException);
      expect(usersServiceMock.updateEmployeeStatus).not.toHaveBeenCalled();
    });

    it('revokes all sessions when status is set to INACTIVE', async () => {
      const inactiveUser = { ...mockUser, status: 'INACTIVE', isActive: false };
      usersServiceMock.updateEmployeeStatus.mockResolvedValue(inactiveUser);

      const result = await service.updateStatus('user-123', 'INACTIVE', 'Resigned', 'admin-123');

      expect(result.status).toBe('INACTIVE');
      expect(usersServiceMock.updateEmployeeStatus).toHaveBeenCalledWith(
        'user-123',
        'INACTIVE',
        'Resigned',
        'admin-123',
      );
      expect(sessionServiceMock.revokeAllSessions).toHaveBeenCalledWith('user-123');
    });

    it('does NOT revoke sessions when status is set to ON_LEAVE', async () => {
      const onLeaveUser = { ...mockUser, status: 'ON_LEAVE' };
      usersServiceMock.updateEmployeeStatus.mockResolvedValue(onLeaveUser);

      const result = await service.updateStatus(
        'user-123',
        'ON_LEAVE',
        'Annual leave',
        'admin-123',
      );

      expect(result.status).toBe('ON_LEAVE');
      expect(sessionServiceMock.revokeAllSessions).not.toHaveBeenCalled();
    });
  });

  describe('uploadPhoto', () => {
    const validJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

    it('preserves the database error when rollback deletion also fails', async () => {
      const databaseError = new Error('database unavailable');
      usersServiceMock.updateProfilePhotoKey.mockRejectedValue(databaseError);
      storageServiceMock.deleteFile.mockRejectedValue(new Error('storage unavailable'));
      await expect(
        service.uploadPhoto('user-123', { buffer: validJpeg } as Express.Multer.File),
      ).rejects.toBe(databaseError);
    });

    it('rejects missing or empty file', async () => {
      await expect(service.uploadPhoto('user-123', undefined)).rejects.toThrow(BadRequestException);
    });

    it('rejects file exceeding 5 MB', async () => {
      const largeFile = {
        buffer: Buffer.alloc(5 * 1024 * 1024 + 1),
      } as Express.Multer.File;

      await expect(service.uploadPhoto('user-123', largeFile)).rejects.toThrow(BadRequestException);
    });

    it('rejects file with invalid magic bytes', async () => {
      const invalidFile = {
        buffer: Buffer.from('not an image'),
      } as Express.Multer.File;

      await expect(service.uploadPhoto('user-123', invalidFile)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('uploads valid JPEG, updates DB, and deletes previous asset', async () => {
      const file = {
        buffer: validJpeg,
      } as Express.Multer.File;

      usersServiceMock.updateProfilePhotoKey.mockResolvedValue('old-key');

      const result = await service.uploadPhoto('user-123', file);

      expect(result.profilePhotoKey).toBe('employees/photos/new-key');
      expect(storageServiceMock.uploadFile).toHaveBeenCalledWith(
        validJpeg,
        'employees/photos',
        'image/jpeg',
      );
      expect(usersServiceMock.updateProfilePhotoKey).toHaveBeenCalledWith(
        'user-123',
        'employees/photos/new-key',
      );
      expect(storageServiceMock.deleteFile).toHaveBeenCalledWith('old-key');
    });

    it('rolls back uploaded file if DB update fails', async () => {
      const file = {
        buffer: validJpeg,
      } as Express.Multer.File;

      usersServiceMock.updateProfilePhotoKey.mockRejectedValue(new Error('DB write failed'));

      await expect(service.uploadPhoto('user-123', file)).rejects.toThrow('DB write failed');
      expect(storageServiceMock.deleteFile).toHaveBeenCalledWith('employees/photos/new-key');
    });

    it('still succeeds when deleting the superseded photo fails (HARD-01)', async () => {
      const file = {
        buffer: validJpeg,
      } as Express.Multer.File;

      usersServiceMock.updateProfilePhotoKey.mockResolvedValue('old-key');
      storageServiceMock.deleteFile.mockRejectedValueOnce(new Error('Cloudinary 401 Unauthorized'));

      const result = await service.uploadPhoto('user-123', file);

      // The request must not fail, and the orphaned asset must be reported.
      expect(result.profilePhotoKey).toBe('employees/photos/new-key');
      expect(storageServiceMock.deleteFile).toHaveBeenCalledWith('old-key');
    });
  });

  describe('lookup', () => {
    it('returns minimal EmployeeLookupDto list without any PII fields (SEC-04)', async () => {
      usersServiceMock.findEmployeesForLookup.mockResolvedValue([mockUser]);

      const results = await service.lookup({ role: Role.TECHNICIAN, limit: 10 });

      expect(results).toHaveLength(1);
      const item = results[0];
      expect(item).toEqual({
        id: 'user-123',
        name: 'Ahmed Mostafa',
        role: 'TECHNICIAN',
        status: 'ACTIVE',
        isEligible: true,
        assignedWarehouseId: 'warehouse-123',
      });

      // Strict PII absence assertion: ensure no sensitive data is leaked
      const raw = item as unknown as Record<string, unknown>;
      expect(raw.email).toBeUndefined();
      expect(raw.phone).toBeUndefined();
      expect(raw.nationalId).toBeUndefined();
      expect(raw.hireDate).toBeUndefined();
      expect(raw.department).toBeUndefined();
      expect(raw.profilePhotoKey).toBeUndefined();
      expect(raw.salary).toBeUndefined();
      expect(raw.passwordHash).toBeUndefined();
      expect(raw.photoUrl).toBeUndefined();

      expect(usersServiceMock.findEmployeesForLookup).toHaveBeenCalledWith({
        role: Role.TECHNICIAN,
        limit: 10,
      });
    });

    it('sets isEligible=false for inactive or non-technician employees', async () => {
      usersServiceMock.findEmployeesForLookup.mockResolvedValue([
        { ...mockUser, status: 'ON_LEAVE' },
        { ...mockUser, role: 'CS', status: 'ACTIVE' },
        { ...mockUser, role: Role.ADMIN, status: 'ACTIVE', isActive: false },
      ]);

      const results = await service.lookup({});
      expect(results[0].isEligible).toBe(false);
      expect(results[1].isEligible).toBe(false);
      expect(results[2].status).toBe('INACTIVE');
      expect(results[2].isEligible).toBe(false);
    });
  });
});
