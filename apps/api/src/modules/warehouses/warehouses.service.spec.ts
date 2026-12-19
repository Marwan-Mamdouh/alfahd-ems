import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { Test, type TestingModule } from '@nestjs/testing';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { Role } from '@alfahd/types';
import { WarehousesService } from './warehouses.service.js';
import { UsersService } from '../../users/users.service.js';
import { EmailService } from '../../email/email.service.js';
import { SessionService } from '../../redis/session.service.js';
import { DRIZZLE } from '../../database/database.module.js';
import {
  products,
  routerAssignments,
  routers,
  users,
  warehouseInventory,
  warehouses,
  type User,
} from '../../database/schema/index.js';
import {
  createPgliteTestDb,
  overridePgliteDatabase,
  type PgliteTestDb,
} from '../../../test/helpers/pglite-db.js';
import type { CreateWarehouseDto } from './dto/index.js';

describe('WarehousesService (PGLite)', () => {
  let harness: PgliteTestDb;
  let moduleRef: TestingModule;
  let service: WarehousesService;

  const ACTIVE_ADMIN_ID = 'aaaa1111-1111-4111-8111-111111111111';
  const ACTIVE_STAFF_ID = 'bbbb2222-2222-4222-8222-222222222222';
  const TECH_ID = 'cccc3333-3333-4333-8333-333333333333';
  const CS_ID = 'dddd4444-4444-4444-8444-444444444444';
  const ON_LEAVE_ADMIN_ID = 'eeee5555-5555-4555-8555-555555555555';
  const INACTIVE_STAFF_ID = 'ffff6666-6666-4666-8666-666666666666';
  const MISSING_USER_ID = '99999999-9999-4999-8999-999999999999';

  const baseDto: CreateWarehouseDto = {
    name: 'Cairo Main Hub',
    address: 'Building 14, Ring Road, Cairo',
    latitude: 30.0444,
    longitude: 31.2357,
    geofenceRadiusMeters: 150,
  };

  async function seedUser(id: string, overrides: Partial<User> = {}): Promise<void> {
    await harness.db.insert(users).values({
      id,
      name: 'Test Manager',
      email: `${id}@alfahd.local`,
      passwordHash: 'hash',
      role: Role.ADMIN,
      department: 'MANAGEMENT',
      status: 'ACTIVE',
      isActive: true,
      ...overrides,
    });
  }

  beforeAll(async () => {
    harness = await createPgliteTestDb();
    const builder = Test.createTestingModule({
      providers: [
        WarehousesService,
        UsersService,
        { provide: DRIZZLE, useValue: harness.db },
        { provide: EmailService, useValue: { send: vi.fn() } },
        {
          provide: SessionService,
          useValue: { revokeAllSessions: vi.fn(async () => 0) },
        },
      ],
    });
    moduleRef = await overridePgliteDatabase(builder, harness).compile();
    service = moduleRef.get<WarehousesService>(WarehousesService);
  });

  afterAll(async () => {
    await moduleRef?.close();
    await harness?.close();
  });

  beforeEach(async () => {
    await harness.reset();
    await seedUser(ACTIVE_ADMIN_ID, { name: 'Admin One', role: Role.ADMIN });
    await seedUser(ACTIVE_STAFF_ID, {
      name: 'Staff One',
      role: Role.WAREHOUSE_STAFF,
      department: 'WAREHOUSE',
    });
    await seedUser(TECH_ID, { name: 'Tech One', role: Role.TECHNICIAN, department: 'TECHNICAL' });
    await seedUser(CS_ID, { name: 'CS One', role: Role.CS, department: 'CUSTOMER_SERVICE' });
    await seedUser(ON_LEAVE_ADMIN_ID, {
      name: 'On Leave Admin',
      role: Role.ADMIN,
      status: 'ON_LEAVE',
    });
    await seedUser(INACTIVE_STAFF_ID, {
      name: 'Inactive Staff',
      role: Role.WAREHOUSE_STAFF,
      status: 'INACTIVE',
      isActive: false,
    });
  });

  describe('createWarehouse', () => {
    it('creates a warehouse when name is unique and managerId is omitted or null', async () => {
      const created = await service.createWarehouse(baseDto);
      expect(created.name).toBe('Cairo Main Hub');
      expect(created.managerId).toBeNull();
      expect(created.isActive).toBe(true);

      const withNull = await service.createWarehouse({
        ...baseDto,
        name: 'Giza Hub',
        managerId: null,
      });
      expect(withNull.managerId).toBeNull();
    });

    it('allows ACTIVE ADMIN and ACTIVE WAREHOUSE_STAFF managers', async () => {
      const adminHub = await service.createWarehouse({ ...baseDto, managerId: ACTIVE_ADMIN_ID });
      expect(adminHub.managerId).toBe(ACTIVE_ADMIN_ID);

      const staffHub = await service.createWarehouse({
        ...baseDto,
        name: 'Alex Hub',
        managerId: ACTIVE_STAFF_ID,
      });
      expect(staffHub.managerId).toBe(ACTIVE_STAFF_ID);
    });

    it('rejects TECHNICIAN and CS managers with BadRequestException', async () => {
      await expect(service.createWarehouse({ ...baseDto, managerId: TECH_ID })).rejects.toThrow(
        BadRequestException,
      );
      await expect(service.createWarehouse({ ...baseDto, managerId: CS_ID })).rejects.toThrow(
        BadRequestException,
      );
    });

    it('rejects ON_LEAVE and INACTIVE managers with ConflictException', async () => {
      await expect(
        service.createWarehouse({ ...baseDto, managerId: ON_LEAVE_ADMIN_ID }),
      ).rejects.toThrow(ConflictException);
      await expect(
        service.createWarehouse({ ...baseDto, managerId: INACTIVE_STAFF_ID }),
      ).rejects.toThrow(ConflictException);
    });

    it('rejects non-existent manager with NotFoundException', async () => {
      await expect(
        service.createWarehouse({ ...baseDto, managerId: MISSING_USER_ID }),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws ConflictException when warehouse name already exists', async () => {
      await service.createWarehouse(baseDto);
      await expect(service.createWarehouse(baseDto)).rejects.toThrow(ConflictException);
    });
  });

  describe('findAll and findById', () => {
    it('supports search and pagination', async () => {
      await service.createWarehouse(baseDto);
      await service.createWarehouse({
        ...baseDto,
        name: 'Alexandria Hub',
        address: '45 Corniche, Alex',
      });

      const all = await service.findAll({ limit: 10, offset: 0 });
      expect(all.total).toBe(2);

      const filtered = await service.findAll({ search: 'Cairo', limit: 10, offset: 0 });
      expect(filtered.total).toBe(1);
      expect(filtered.items[0].name).toBe('Cairo Main Hub');
    });

    it('throws NotFoundException when warehouse is not found', async () => {
      await expect(service.findById(MISSING_USER_ID)).rejects.toThrow(NotFoundException);
    });
  });

  describe('update', () => {
    it('updates warehouse fields and validates changed managerId', async () => {
      const created = await service.createWarehouse(baseDto);
      const updated = await service.update(created.id, {
        name: 'Alex Hub',
        geofenceRadiusMeters: 200,
        managerId: ACTIVE_STAFF_ID,
      });

      expect(updated.name).toBe('Alex Hub');
      expect(updated.geofenceRadiusMeters).toBe(200);
      expect(updated.managerId).toBe(ACTIVE_STAFF_ID);
    });

    it('throws ConflictException if updated name is taken by another warehouse', async () => {
      const w1 = await service.createWarehouse(baseDto);
      await service.createWarehouse({ ...baseDto, name: 'Alex Hub' });

      await expect(service.update(w1.id, { name: 'Alex Hub' })).rejects.toThrow(ConflictException);
    });

    it('preserves legacy inactive/unknown managerId when unchanged or omitted, and allows clearing to null', async () => {
      const [legacy] = await harness.db
        .insert(warehouses)
        .values({
          name: 'Legacy Hub',
          address: 'Old Rd',
          managerId: INACTIVE_STAFF_ID,
        })
        .returning();

      const omitted = await service.update(legacy.id, { address: 'New Rd' });
      expect(omitted.managerId).toBe(INACTIVE_STAFF_ID);
      expect(omitted.address).toBe('New Rd');

      const uppercaseSame = await service.update(legacy.id, {
        address: 'Upper Rd',
        managerId: INACTIVE_STAFF_ID.toUpperCase(),
      });
      expect(uppercaseSame.managerId).toBe(INACTIVE_STAFF_ID);
      expect(uppercaseSame.address).toBe('Upper Rd');

      const cleared = await service.update(legacy.id, { managerId: null });
      expect(cleared.managerId).toBeNull();
    });

    it('returns existing warehouse on no-op update without changing updatedAt', async () => {
      const [legacy] = await harness.db
        .insert(warehouses)
        .values({
          name: 'Legacy Noop Hub',
          address: 'Old Rd',
          managerId: INACTIVE_STAFF_ID,
        })
        .returning();

      const result = await service.update(legacy.id, { managerId: INACTIVE_STAFF_ID });
      expect(result.updatedAt.getTime()).toBe(legacy.updatedAt.getTime());
    });
  });

  describe('remove (all 4 soft-deactivation guards)', () => {
    it('deactivates warehouse when no blockers exist', async () => {
      const created = await service.createWarehouse(baseDto);
      await service.remove(created.id);

      const [row] = await harness.db.select().from(warehouses).where(eq(warehouses.id, created.id));
      expect(row.isActive).toBe(false);
    });

    it('throws NotFoundException when warehouse does not exist', async () => {
      await expect(service.remove(MISSING_USER_ID)).rejects.toThrow(NotFoundException);
    });

    it('blocks deactivation (409) when warehouse holds active inventory', async () => {
      const wh = await service.createWarehouse(baseDto);
      const [product] = await harness.db
        .insert(products)
        .values({
          name: 'Cable',
          sku: 'CBL-1',
          model: 'M1',
          category: 'Cables',
        })
        .returning();
      await harness.db
        .insert(warehouseInventory)
        .values({ warehouseId: wh.id, productId: product.id, quantity: 5 });

      await expect(service.remove(wh.id)).rejects.toThrow(/active inventory/i);
    });

    it('blocks deactivation (409) when warehouse has assigned employee(s)', async () => {
      const wh = await service.createWarehouse(baseDto);
      await harness.db
        .update(users)
        .set({ assignedWarehouseId: wh.id })
        .where(eq(users.id, TECH_ID));

      await expect(service.remove(wh.id)).rejects.toThrow(/assigned employee\(s\)/i);
    });

    it('blocks deactivation (409) when warehouse has physically located router(s)', async () => {
      const wh = await service.createWarehouse(baseDto);
      const [product] = await harness.db
        .insert(products)
        .values({
          name: 'Router',
          sku: 'RTR-1',
          model: 'XR1',
          category: 'Routers',
        })
        .returning();
      await harness.db.insert(routers).values({
        serialNumber: 'SN-LOC-1',
        productId: product.id,
        warehouseId: wh.id,
        status: 'UNDER_REPAIR',
      });

      await expect(service.remove(wh.id)).rejects.toThrow(/physically located router\(s\)/i);
    });

    it('blocks deactivation (409) when warehouse has active router custody assignment(s)', async () => {
      const wh = await service.createWarehouse(baseDto);
      const [product] = await harness.db
        .insert(products)
        .values({
          name: 'Router',
          sku: 'RTR-2',
          model: 'XR2',
          category: 'Routers',
        })
        .returning();
      const [router] = await harness.db
        .insert(routers)
        .values({
          serialNumber: 'SN-CUST-1',
          productId: product.id,
          warehouseId: null,
          status: 'AVAILABLE',
        })
        .returning();
      await harness.db.insert(routerAssignments).values({
        routerId: router.id,
        holderType: 'WAREHOUSE',
        warehouseId: wh.id,
        assignedBy: ACTIVE_ADMIN_ID,
        releasedAt: null,
      });

      await expect(service.remove(wh.id)).rejects.toThrow(/active router custody assignment\(s\)/i);
    });
  });
});
