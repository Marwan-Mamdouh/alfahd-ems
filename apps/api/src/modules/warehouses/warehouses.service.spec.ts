import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Test, type TestingModule } from '@nestjs/testing';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Role } from '@alfahd/types';
import { WarehousesService } from './warehouses.service.js';
import { RepositoryService } from '../repository/repository.service.js';
import { validateActiveWarehouseManager } from '../repository/repositories/users.repository.js';
import type { User } from '../../database/schema/index.js';
import type { Warehouse } from './warehouse.types.js';
import type { CreateWarehouseDto, UpdateWarehouseDto, QueryWarehousesDto } from './dto/index.js';

describe('WarehousesService', () => {
  let service: WarehousesService;
  let userStore: Map<string, User>;

  const ACTIVE_ADMIN_ID = 'aaaa1111-1111-4111-8111-111111111111';
  const ACTIVE_STAFF_ID = 'bbbb2222-2222-4222-8222-222222222222';
  const TECH_ID = 'cccc3333-3333-4333-8333-333333333333';
  const CS_ID = 'dddd4444-4444-4444-8444-444444444444';
  const ON_LEAVE_ADMIN_ID = 'eeee5555-5555-4555-8555-555555555555';
  const INACTIVE_STAFF_ID = 'ffff6666-6666-4666-8666-666666666666';
  const MISSING_USER_ID = '99999999-9999-4999-8999-999999999999';

  const makeTestUser = (id: string, overrides: Partial<User>): User => ({
    id,
    name: 'Test Manager',
    email: `${id}@alfahd.local`,
    passwordHash: 'hash',
    role: Role.ADMIN,
    department: 'MANAGEMENT',
    phone: null,
    nationalId: null,
    hireDate: null,
    profilePhotoKey: null,
    status: 'ACTIVE',
    assignedWarehouseId: null,
    isActive: true,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
    ...overrides,
  });

  const mockWarehouse: Warehouse = {
    id: '11111111-1111-1111-1111-111111111111',
    name: 'Cairo Main Hub',
    address: 'Building 14, Ring Road, Cairo',
    latitude: 30.0444,
    longitude: 31.2357,
    geofenceRadiusMeters: 150,
    managerId: null,
    isActive: true,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
  };

  const mockWarehousesRepo = {
    findByName: vi.fn(),
    findById: vi.fn(),
    findByIdForUpdate: vi.fn(),
    findManyWithPagination: vi.fn(),
    create: vi.fn(),
    updateWarehouse: vi.fn(),
    deleteById: vi.fn(),
    countActiveInventory: vi.fn(),
    countAssignedStaff: vi.fn(),
    countPhysicallyLocatedRouters: vi.fn(),
    countActiveCustodyRouters: vi.fn(),
    canDeleteWarehouse: vi.fn(),
    softDeactivate: vi.fn(),
  };

  const mockUsersRepo = {
    ensureActiveWarehouseManager: vi.fn(async (managerId: string, _tx?: unknown) => {
      return validateActiveWarehouseManager(userStore.get(managerId) ?? null, managerId);
    }),
  };

  const mockRepositoryService = {
    warehouses: mockWarehousesRepo,
    users: mockUsersRepo,
    transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => cb({})),
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    userStore = new Map<string, User>([
      [ACTIVE_ADMIN_ID, makeTestUser(ACTIVE_ADMIN_ID, { name: 'Admin One', role: Role.ADMIN })],
      [
        ACTIVE_STAFF_ID,
        makeTestUser(ACTIVE_STAFF_ID, {
          name: 'Staff One',
          role: Role.WAREHOUSE_STAFF,
          department: 'WAREHOUSE',
        }),
      ],
      [TECH_ID, makeTestUser(TECH_ID, { name: 'Tech One', role: Role.TECHNICIAN })],
      [CS_ID, makeTestUser(CS_ID, { name: 'CS One', role: Role.CS })],
      [
        ON_LEAVE_ADMIN_ID,
        makeTestUser(ON_LEAVE_ADMIN_ID, {
          name: 'On Leave Admin',
          role: Role.ADMIN,
          status: 'ON_LEAVE',
        }),
      ],
      [
        INACTIVE_STAFF_ID,
        makeTestUser(INACTIVE_STAFF_ID, {
          name: 'Inactive Staff',
          role: Role.WAREHOUSE_STAFF,
          status: 'INACTIVE',
          isActive: false,
        }),
      ],
    ]);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WarehousesService,
        {
          provide: RepositoryService,
          useValue: mockRepositoryService,
        },
      ],
    }).compile();

    service = module.get<WarehousesService>(WarehousesService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('createWarehouse', () => {
    const dto: CreateWarehouseDto = {
      name: 'Cairo Main Hub',
      address: 'Building 14, Ring Road, Cairo',
      latitude: 30.0444,
      longitude: 31.2357,
      geofenceRadiusMeters: 150,
    };

    it('should create a warehouse successfully when name is unique and managerId is omitted', async () => {
      mockWarehousesRepo.findByName.mockResolvedValue(undefined);
      mockWarehousesRepo.create.mockResolvedValue(mockWarehouse);

      const result = await service.createWarehouse(dto);

      expect(mockWarehousesRepo.findByName).toHaveBeenCalledWith(
        'Cairo Main Hub',
        expect.anything(),
      );
      expect(mockUsersRepo.ensureActiveWarehouseManager).not.toHaveBeenCalled();
      expect(mockWarehousesRepo.create).toHaveBeenCalledWith(
        {
          name: 'Cairo Main Hub',
          address: dto.address,
          latitude: dto.latitude,
          longitude: dto.longitude,
          geofenceRadiusMeters: 150,
          managerId: null,
        },
        expect.anything(),
      );
      expect(result).toEqual(mockWarehouse);
    });

    it('should allow null managerId without calling ensureActiveWarehouseManager', async () => {
      mockWarehousesRepo.findByName.mockResolvedValue(undefined);
      mockWarehousesRepo.create.mockResolvedValue(mockWarehouse);

      await service.createWarehouse({ ...dto, managerId: null });

      expect(mockUsersRepo.ensureActiveWarehouseManager).not.toHaveBeenCalled();
      expect(mockWarehousesRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ managerId: null }),
        expect.anything(),
      );
    });

    it('should validate and allow an ACTIVE ADMIN manager', async () => {
      mockWarehousesRepo.findByName.mockResolvedValue(undefined);
      mockWarehousesRepo.create.mockResolvedValue({ ...mockWarehouse, managerId: ACTIVE_ADMIN_ID });

      const result = await service.createWarehouse({ ...dto, managerId: ACTIVE_ADMIN_ID });

      expect(mockUsersRepo.ensureActiveWarehouseManager).toHaveBeenCalledWith(
        ACTIVE_ADMIN_ID,
        expect.anything(),
      );
      expect(result.managerId).toBe(ACTIVE_ADMIN_ID);
    });

    it('should validate and allow an ACTIVE WAREHOUSE_STAFF manager', async () => {
      mockWarehousesRepo.findByName.mockResolvedValue(undefined);
      mockWarehousesRepo.create.mockResolvedValue({ ...mockWarehouse, managerId: ACTIVE_STAFF_ID });

      const result = await service.createWarehouse({ ...dto, managerId: ACTIVE_STAFF_ID });

      expect(mockUsersRepo.ensureActiveWarehouseManager).toHaveBeenCalledWith(
        ACTIVE_STAFF_ID,
        expect.anything(),
      );
      expect(result.managerId).toBe(ACTIVE_STAFF_ID);
    });

    it('should reject TECHNICIAN and CS managers with BadRequestException', async () => {
      mockWarehousesRepo.findByName.mockResolvedValue(undefined);

      await expect(service.createWarehouse({ ...dto, managerId: TECH_ID })).rejects.toThrow(
        BadRequestException,
      );
      await expect(service.createWarehouse({ ...dto, managerId: CS_ID })).rejects.toThrow(
        BadRequestException,
      );
      expect(mockWarehousesRepo.create).not.toHaveBeenCalled();
    });

    it('should reject ON_LEAVE and INACTIVE managers with ConflictException', async () => {
      mockWarehousesRepo.findByName.mockResolvedValue(undefined);

      await expect(
        service.createWarehouse({ ...dto, managerId: ON_LEAVE_ADMIN_ID }),
      ).rejects.toThrow(ConflictException);
      await expect(
        service.createWarehouse({ ...dto, managerId: INACTIVE_STAFF_ID }),
      ).rejects.toThrow(ConflictException);
      expect(mockWarehousesRepo.create).not.toHaveBeenCalled();
    });

    it('should reject non-existent manager with NotFoundException', async () => {
      mockWarehousesRepo.findByName.mockResolvedValue(undefined);

      await expect(service.createWarehouse({ ...dto, managerId: MISSING_USER_ID })).rejects.toThrow(
        NotFoundException,
      );
      expect(mockWarehousesRepo.create).not.toHaveBeenCalled();
    });

    it('should throw ConflictException if warehouse name already exists', async () => {
      mockWarehousesRepo.findByName.mockResolvedValue(mockWarehouse);

      await expect(service.createWarehouse(dto)).rejects.toThrow(ConflictException);
      expect(mockWarehousesRepo.create).not.toHaveBeenCalled();
    });
  });

  describe('findAll', () => {
    it('should return paginated warehouses', async () => {
      const query: QueryWarehousesDto = { limit: 10, offset: 0, search: 'Cairo' };
      const expected = { items: [mockWarehouse], total: 1 };
      mockWarehousesRepo.findManyWithPagination.mockResolvedValue(expected);

      const result = await service.findAll(query);

      expect(mockWarehousesRepo.findManyWithPagination).toHaveBeenCalledWith(query);
      expect(result).toEqual(expected);
    });
  });

  describe('findById', () => {
    it('should return warehouse when found', async () => {
      mockWarehousesRepo.findById.mockResolvedValue(mockWarehouse);

      const result = await service.findById(mockWarehouse.id);

      expect(mockWarehousesRepo.findById).toHaveBeenCalledWith(mockWarehouse.id);
      expect(result).toEqual(mockWarehouse);
    });

    it('should throw NotFoundException if warehouse does not exist', async () => {
      mockWarehousesRepo.findById.mockResolvedValue(null);

      await expect(service.findById('non-existent-id')).rejects.toThrow(NotFoundException);
    });
  });

  describe('update', () => {
    const updateDto: UpdateWarehouseDto = { name: 'Alex Hub', geofenceRadiusMeters: 200 };

    it('should update warehouse successfully', async () => {
      mockWarehousesRepo.findByIdForUpdate.mockResolvedValue(mockWarehouse);
      mockWarehousesRepo.findByName.mockResolvedValue(undefined);
      mockWarehousesRepo.updateWarehouse.mockResolvedValue({ ...mockWarehouse, ...updateDto });

      const result = await service.update(mockWarehouse.id, updateDto);

      expect(mockWarehousesRepo.findByIdForUpdate).toHaveBeenCalledWith(
        mockWarehouse.id,
        expect.anything(),
      );
      expect(mockWarehousesRepo.updateWarehouse).toHaveBeenCalledWith(
        mockWarehouse.id,
        {
          name: 'Alex Hub',
          geofenceRadiusMeters: 200,
        },
        expect.anything(),
      );
      expect(result.name).toBe('Alex Hub');
    });

    it('should throw NotFoundException if warehouse does not exist', async () => {
      mockWarehousesRepo.findByIdForUpdate.mockResolvedValue(null);

      await expect(service.update('missing-id', updateDto)).rejects.toThrow(NotFoundException);
    });

    it('should throw ConflictException if updated name is taken by another warehouse', async () => {
      mockWarehousesRepo.findByIdForUpdate.mockResolvedValue(mockWarehouse);
      mockWarehousesRepo.findByName.mockResolvedValue({
        ...mockWarehouse,
        id: 'different-uuid-2222',
        name: 'Alex Hub',
      });

      await expect(service.update(mockWarehouse.id, updateDto)).rejects.toThrow(ConflictException);
      expect(mockWarehousesRepo.updateWarehouse).not.toHaveBeenCalled();
    });

    it('should validate and update when assigning an ACTIVE ADMIN or WAREHOUSE_STAFF manager', async () => {
      mockWarehousesRepo.findByIdForUpdate.mockResolvedValue(mockWarehouse);
      mockWarehousesRepo.updateWarehouse.mockResolvedValue({
        ...mockWarehouse,
        managerId: ACTIVE_STAFF_ID,
      });

      const result = await service.update(mockWarehouse.id, { managerId: ACTIVE_STAFF_ID });

      expect(mockUsersRepo.ensureActiveWarehouseManager).toHaveBeenCalledWith(
        ACTIVE_STAFF_ID,
        expect.anything(),
      );
      expect(mockWarehousesRepo.updateWarehouse).toHaveBeenCalledWith(
        mockWarehouse.id,
        { managerId: ACTIVE_STAFF_ID },
        expect.anything(),
      );
      expect(result.managerId).toBe(ACTIVE_STAFF_ID);
    });

    it('should reject invalid role, inactive/on-leave status, or missing manager when changing managerId', async () => {
      mockWarehousesRepo.findByIdForUpdate.mockResolvedValue(mockWarehouse);

      await expect(service.update(mockWarehouse.id, { managerId: TECH_ID })).rejects.toThrow(
        BadRequestException,
      );
      await expect(service.update(mockWarehouse.id, { managerId: CS_ID })).rejects.toThrow(
        BadRequestException,
      );
      await expect(
        service.update(mockWarehouse.id, { managerId: ON_LEAVE_ADMIN_ID }),
      ).rejects.toThrow(ConflictException);
      await expect(
        service.update(mockWarehouse.id, { managerId: INACTIVE_STAFF_ID }),
      ).rejects.toThrow(ConflictException);
      await expect(
        service.update(mockWarehouse.id, { managerId: MISSING_USER_ID }),
      ).rejects.toThrow(NotFoundException);

      expect(mockWarehousesRepo.updateWarehouse).not.toHaveBeenCalled();
    });

    it('should preserve existing inactive or unknown managerId on unrelated edit when managerId is omitted', async () => {
      const existingWithInactiveManager: Warehouse = {
        ...mockWarehouse,
        managerId: INACTIVE_STAFF_ID,
      };
      mockWarehousesRepo.findByIdForUpdate.mockResolvedValue(existingWithInactiveManager);
      mockWarehousesRepo.updateWarehouse.mockResolvedValue({
        ...existingWithInactiveManager,
        address: 'New Address',
      });

      const result = await service.update(mockWarehouse.id, { address: 'New Address' });

      expect(mockUsersRepo.ensureActiveWarehouseManager).not.toHaveBeenCalled();
      expect(mockWarehousesRepo.updateWarehouse).toHaveBeenCalledWith(
        mockWarehouse.id,
        { address: 'New Address' },
        expect.anything(),
      );
      expect(result.managerId).toBe(INACTIVE_STAFF_ID);
    });

    it('should preserve existing inactive or unknown managerId when unchanged managerId is re-submitted', async () => {
      const existingWithUnknownManager: Warehouse = {
        ...mockWarehouse,
        managerId: MISSING_USER_ID,
      };
      mockWarehousesRepo.findByIdForUpdate.mockResolvedValue(existingWithUnknownManager);
      mockWarehousesRepo.updateWarehouse.mockResolvedValue({
        ...existingWithUnknownManager,
        address: 'Updated Street',
      });

      const result = await service.update(mockWarehouse.id, {
        address: 'Updated Street',
        managerId: MISSING_USER_ID,
      });

      expect(mockUsersRepo.ensureActiveWarehouseManager).not.toHaveBeenCalled();
      expect(mockWarehousesRepo.updateWarehouse).toHaveBeenCalledWith(
        mockWarehouse.id,
        { address: 'Updated Street' },
        expect.anything(),
      );
      expect(result.managerId).toBe(MISSING_USER_ID);
    });

    it('should preserve existing inactive/unknown managerId when re-submitted in different UUID casing', async () => {
      const existingWithInactiveManager: Warehouse = {
        ...mockWarehouse,
        managerId: INACTIVE_STAFF_ID,
      };
      mockWarehousesRepo.findByIdForUpdate.mockResolvedValue(existingWithInactiveManager);
      mockWarehousesRepo.updateWarehouse.mockResolvedValue({
        ...existingWithInactiveManager,
        address: 'Upper UUID Street',
      });

      const result = await service.update(mockWarehouse.id, {
        address: 'Upper UUID Street',
        managerId: INACTIVE_STAFF_ID.toUpperCase(),
      });

      expect(mockUsersRepo.ensureActiveWarehouseManager).not.toHaveBeenCalled();
      expect(mockWarehousesRepo.updateWarehouse).toHaveBeenCalledWith(
        mockWarehouse.id,
        { address: 'Upper UUID Street' },
        expect.anything(),
      );
      expect(result.managerId).toBe(INACTIVE_STAFF_ID);
    });

    it('should allow clearing managerId to null without calling ensureActiveWarehouseManager', async () => {
      const existingWithManager: Warehouse = {
        ...mockWarehouse,
        managerId: INACTIVE_STAFF_ID,
      };
      mockWarehousesRepo.findByIdForUpdate.mockResolvedValue(existingWithManager);
      mockWarehousesRepo.updateWarehouse.mockResolvedValue({
        ...existingWithManager,
        managerId: null,
      });

      const result = await service.update(mockWarehouse.id, { managerId: null });

      expect(mockUsersRepo.ensureActiveWarehouseManager).not.toHaveBeenCalled();
      expect(mockWarehousesRepo.updateWarehouse).toHaveBeenCalledWith(
        mockWarehouse.id,
        { managerId: null },
        expect.anything(),
      );
      expect(result.managerId).toBeNull();
    });

    it('should return existing warehouse without calling updateWarehouse on no-op update', async () => {
      const existingWithInactiveManager: Warehouse = {
        ...mockWarehouse,
        managerId: INACTIVE_STAFF_ID,
      };
      mockWarehousesRepo.findByIdForUpdate.mockResolvedValue(existingWithInactiveManager);

      const result = await service.update(mockWarehouse.id, { managerId: INACTIVE_STAFF_ID });

      expect(mockUsersRepo.ensureActiveWarehouseManager).not.toHaveBeenCalled();
      expect(mockWarehousesRepo.updateWarehouse).not.toHaveBeenCalled();
      expect(result).toEqual(existingWithInactiveManager);
    });
  });

  describe('remove', () => {
    it('should deactivate warehouse when no active inventory, staff, or routers', async () => {
      mockWarehousesRepo.findByIdForUpdate.mockResolvedValue(mockWarehouse);
      mockWarehousesRepo.canDeleteWarehouse.mockResolvedValue({ canDelete: true });
      mockWarehousesRepo.softDeactivate.mockResolvedValue({ ...mockWarehouse, isActive: false });

      await expect(service.remove(mockWarehouse.id)).resolves.not.toThrow();

      expect(mockWarehousesRepo.findByIdForUpdate).toHaveBeenCalledWith(
        mockWarehouse.id,
        expect.anything(),
      );
      expect(mockWarehousesRepo.canDeleteWarehouse).toHaveBeenCalledWith(
        mockWarehouse.id,
        expect.anything(),
      );
      expect(mockWarehousesRepo.softDeactivate).toHaveBeenCalledWith(
        mockWarehouse.id,
        expect.anything(),
      );
    });

    it('should throw NotFoundException if warehouse to delete is not found', async () => {
      mockWarehousesRepo.findByIdForUpdate.mockResolvedValue(null);

      await expect(service.remove('missing-id')).rejects.toThrow(NotFoundException);
      expect(mockWarehousesRepo.softDeactivate).not.toHaveBeenCalled();
    });

    it('should throw ConflictException if warehouse holds inventory, staff, or located routers', async () => {
      mockWarehousesRepo.findByIdForUpdate.mockResolvedValue(mockWarehouse);
      mockWarehousesRepo.canDeleteWarehouse.mockResolvedValue({
        canDelete: false,
        reason: 'Cannot delete warehouse holding active inventory (50 units in stock)',
      });

      await expect(service.remove(mockWarehouse.id)).rejects.toThrow(ConflictException);
      expect(mockWarehousesRepo.softDeactivate).not.toHaveBeenCalled();
    });

    it('should throw ConflictException if warehouse has physically located damaged/repair routers without custody', async () => {
      mockWarehousesRepo.findByIdForUpdate.mockResolvedValue(mockWarehouse);
      mockWarehousesRepo.canDeleteWarehouse.mockResolvedValue({
        canDelete: false,
        reason:
          'Cannot deactivate warehouse with 2 physically located router(s). Relocate routers first.',
      });

      await expect(service.remove(mockWarehouse.id)).rejects.toThrow(ConflictException);
      expect(mockWarehousesRepo.softDeactivate).not.toHaveBeenCalled();
    });

    it('should throw ConflictException if warehouse has assigned staff or technicians', async () => {
      mockWarehousesRepo.findByIdForUpdate.mockResolvedValue(mockWarehouse);
      mockWarehousesRepo.canDeleteWarehouse.mockResolvedValue({
        canDelete: false,
        reason: 'Cannot delete warehouse with 3 assigned employee(s). Reassign staff first.',
      });

      await expect(service.remove(mockWarehouse.id)).rejects.toThrow(ConflictException);
      expect(mockWarehousesRepo.softDeactivate).not.toHaveBeenCalled();
    });

    it('should throw ConflictException if warehouse has active router custody assignments', async () => {
      mockWarehousesRepo.findByIdForUpdate.mockResolvedValue(mockWarehouse);
      mockWarehousesRepo.canDeleteWarehouse.mockResolvedValue({
        canDelete: false,
        reason:
          'Cannot deactivate warehouse with 1 active router custody assignment(s). Release custody first.',
      });

      await expect(service.remove(mockWarehouse.id)).rejects.toThrow(ConflictException);
      expect(mockWarehousesRepo.softDeactivate).not.toHaveBeenCalled();
    });
  });
});
