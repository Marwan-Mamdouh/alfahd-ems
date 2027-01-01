import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { Test, type TestingModule } from '@nestjs/testing';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { getQueueToken } from '@nestjs/bullmq';
import { Role } from '@alfahd/types';
import { and, eq } from 'drizzle-orm';
import { createPgliteTestDb, type PgliteTestDb } from '../../../test/helpers/pglite-db.js';
import { DRIZZLE, type Db } from '../../database/database.module.js';
import * as schema from '../../database/schema/index.js';
import { EmailService } from '../../email/email.service.js';
import { SessionService } from '../../redis/session.service.js';
import { UsersService } from '../../users/users.service.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { CustomersService } from '../customers/customers.service.js';
import { RoutersService } from './routers.service.js';
import type { TransitionRouterDto } from './dto/transition-router.dto.js';

describe('RoutersService', () => {
  let harness: PgliteTestDb;
  let moduleRef: TestingModule;
  let service: RoutersService;
  let db: Db;

  const mockReportsQueue = {
    add: vi.fn(),
  };

  let whA: typeof schema.warehouses.$inferSelect;
  let whB: typeof schema.warehouses.$inferSelect;
  let whInactive: typeof schema.warehouses.$inferSelect;
  let product: typeof schema.products.$inferSelect;
  let inactiveProduct: typeof schema.products.$inferSelect;
  let adminUser: typeof schema.users.$inferSelect;
  let techUser: typeof schema.users.$inferSelect;
  let onLeaveTech: typeof schema.users.$inferSelect;
  let csUser: typeof schema.users.$inferSelect;

  beforeAll(async () => {
    harness = await createPgliteTestDb();
    moduleRef = await Test.createTestingModule({
      providers: [
        { provide: DRIZZLE, useValue: harness.db },
        RoutersService,
        InventoryService,
        CustomersService,
        UsersService,
        { provide: EmailService, useValue: {} },
        { provide: SessionService, useValue: {} },
        { provide: getQueueToken('reports'), useValue: mockReportsQueue },
      ],
    }).compile();

    service = moduleRef.get(RoutersService);
    db = moduleRef.get<Db>(DRIZZLE);
  });

  afterAll(async () => {
    await moduleRef?.close();
    await harness?.close();
  });

  beforeEach(async () => {
    vi.clearAllMocks();
    await harness.reset();

    [whA, whB, whInactive] = await db
      .insert(schema.warehouses)
      .values([
        { name: 'Cairo Hub', address: 'Cairo', gpsLat: 30.0444, gpsLng: 31.2357, isActive: true },
        {
          name: 'Alexandria Hub',
          address: 'Alex',
          gpsLat: 31.2001,
          gpsLng: 29.9187,
          isActive: true,
        },
        {
          name: 'Archived Hub',
          address: 'Giza',
          gpsLat: 30.0131,
          gpsLng: 31.2089,
          isActive: false,
        },
      ])
      .returning();

    [adminUser, techUser, onLeaveTech, csUser] = await db
      .insert(schema.users)
      .values([
        {
          name: 'Admin User',
          email: 'admin@alfahd.local',
          passwordHash: 'hash',
          role: Role.ADMIN,
          status: 'ACTIVE',
          isActive: true,
        },
        {
          name: 'Mahmoud Tech',
          email: 'mahmoud@alfahd.local',
          passwordHash: 'hash',
          role: Role.TECHNICIAN,
          status: 'ACTIVE',
          assignedWarehouseId: whA.id,
          isActive: true,
        },
        {
          name: 'Leave Tech',
          email: 'leave@alfahd.local',
          passwordHash: 'hash',
          role: Role.TECHNICIAN,
          status: 'ON_LEAVE',
          assignedWarehouseId: whA.id,
          isActive: true,
        },
        {
          name: 'CS Agent',
          email: 'cs@alfahd.local',
          passwordHash: 'hash',
          role: Role.CS,
          status: 'ACTIVE',
          isActive: true,
        },
      ])
      .returning();

    [product, inactiveProduct] = await db
      .insert(schema.products)
      .values([
        {
          name: 'Optical Router V1',
          sku: 'RTR-OPT-01',
          model: 'OPT-V1',
          category: 'ROUTER',
          isSerialized: false,
          isActive: true,
        },
        {
          name: 'Legacy Router',
          sku: 'RTR-LEG-01',
          model: 'LEG-V1',
          category: 'ROUTER',
          isSerialized: true,
          isActive: false,
        },
      ])
      .returning();
  });

  async function getStockQty(warehouseId: string, productId = product.id): Promise<number> {
    const [row] = await db
      .select({ quantity: schema.warehouseInventory.quantity })
      .from(schema.warehouseInventory)
      .where(
        and(
          eq(schema.warehouseInventory.warehouseId, warehouseId),
          eq(schema.warehouseInventory.productId, productId),
        ),
      );
    return row?.quantity ?? 0;
  }

  describe('create', () => {
    it.each(['DAMAGED', 'UNDER_REPAIR'] as const)(
      'rejects %s opening units when all stock already has usable serials',
      async (physicalCondition) => {
        await db
          .insert(schema.warehouseInventory)
          .values({ warehouseId: whA.id, productId: product.id, quantity: 1 });
        await service.create(
          { serialNumber: 'EXISTING-1', productId: product.id, warehouseId: whA.id },
          adminUser.id,
        );

        await expect(
          service.create(
            {
              serialNumber: 'NEW',
              productId: product.id,
              warehouseId: whA.id,
              physicalCondition,
            },
            adminUser.id,
          ),
        ).rejects.toThrow(ConflictException);
        expect(await getStockQty(whA.id)).toBe(1);
      },
    );

    it('registers an existing router without adding inventory stock (isNewReceipt=false)', async () => {
      await db
        .insert(schema.warehouseInventory)
        .values({ warehouseId: whA.id, productId: product.id, quantity: 5 });

      const result = await service.create(
        {
          serialNumber: 'SN-RTR-001',
          productId: product.id,
          warehouseId: whA.id,
          isNewReceipt: false,
        },
        adminUser.id,
      );

      expect(result.serialNumber).toBe('SN-RTR-001');
      expect(result.currentHolderType).toBe('WAREHOUSE');
      expect(result.currentHolderId).toBe(whA.id);
      expect(await getStockQty(whA.id)).toBe(5);
    });

    it('rejects existing stock registration with ConflictException if warehouse has zero stock', async () => {
      await expect(
        service.create(
          {
            serialNumber: 'SN-ZERO-STOCK',
            productId: product.id,
            warehouseId: whA.id,
            isNewReceipt: false,
          },
          adminUser.id,
        ),
      ).rejects.toThrow(ConflictException);
    });

    it('reconciles a damaged opening unit with ADJUSTMENT movement (-1) and condition history', async () => {
      await db
        .insert(schema.warehouseInventory)
        .values({ warehouseId: whA.id, productId: product.id, quantity: 3 });

      const created = await service.create(
        {
          serialNumber: 'SN-DMG-OPEN',
          productId: product.id,
          warehouseId: whA.id,
          isNewReceipt: false,
          physicalCondition: 'DAMAGED',
          notes: 'Broken antenna',
        },
        adminUser.id,
      );

      expect(created.currentHolderType).toBeNull();
      expect(await getStockQty(whA.id)).toBe(2);
      const history = await service.getConditionHistory(created.id);
      expect(history).toHaveLength(1);
      expect(history[0]).toMatchObject({ fromCondition: 'SERVICEABLE', toCondition: 'DAMAGED' });
    });

    it('receives a new router into warehouse and atomically increments inventory', async () => {
      const created = await service.create(
        {
          serialNumber: 'SN-NEW-001',
          productId: product.id,
          warehouseId: whA.id,
          isNewReceipt: true,
        },
        adminUser.id,
      );

      expect(created.currentHolderType).toBe('WAREHOUSE');
      expect(await getStockQty(whA.id)).toBe(1);
    });

    it('throws ConflictException if serial number already exists', async () => {
      await service.create(
        {
          serialNumber: 'SN-DUP',
          productId: product.id,
          warehouseId: whA.id,
          isNewReceipt: true,
        },
        adminUser.id,
      );

      await expect(
        service.create(
          {
            serialNumber: 'SN-DUP',
            productId: product.id,
            warehouseId: whA.id,
            isNewReceipt: true,
          },
          adminUser.id,
        ),
      ).rejects.toThrow(ConflictException);
    });

    it('throws BadRequestException if warehouse or product is deactivated', async () => {
      await expect(
        service.create(
          {
            serialNumber: 'SN-INACTIVE-WH',
            productId: product.id,
            warehouseId: whInactive.id,
            isNewReceipt: true,
          },
          adminUser.id,
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.create(
          {
            serialNumber: 'SN-INACTIVE-PROD',
            productId: inactiveProduct.id,
            warehouseId: whA.id,
            isNewReceipt: true,
          },
          adminUser.id,
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('assign', () => {
    it('assigns an AVAILABLE serviceable router to a technician and decrements stock', async () => {
      const created = await service.create(
        {
          serialNumber: 'SN-ASG-1',
          productId: product.id,
          warehouseId: whA.id,
          isNewReceipt: true,
        },
        adminUser.id,
      );

      const assigned = await service.assign(
        created.id,
        { technicianId: techUser.id, notes: 'Handed over' },
        adminUser.id,
      );

      expect(assigned.status).toBe('ASSIGNED_TO_TECHNICIAN');
      expect(assigned.currentHolderType).toBe('TECHNICIAN');
      expect(assigned.currentHolderId).toBe(techUser.id);
      expect(assigned.currentHolderName).toBe('Mahmoud Tech');
      expect(await getStockQty(whA.id)).toBe(0);
    });

    it('rejects missing, non-technician, or ON_LEAVE technician', async () => {
      const created = await service.create(
        {
          serialNumber: 'SN-ASG-2',
          productId: product.id,
          warehouseId: whA.id,
          isNewReceipt: true,
        },
        adminUser.id,
      );

      await expect(
        service.assign(
          created.id,
          { technicianId: '99999999-9999-4999-8999-999999999999' },
          adminUser.id,
        ),
      ).rejects.toThrow(NotFoundException);

      await expect(
        service.assign(created.id, { technicianId: csUser.id }, adminUser.id),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.assign(created.id, { technicianId: onLeaveTech.id }, adminUser.id),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('transition', () => {
    it('rejects manual transition if reason is missing, empty, or whitespace-only', async () => {
      const created = await service.create(
        { serialNumber: 'SN-TR-1', productId: product.id, warehouseId: whA.id, isNewReceipt: true },
        adminUser.id,
      );
      await service.assign(created.id, { technicianId: techUser.id }, adminUser.id);

      await expect(
        service.transition(
          created.id,
          { status: 'RETURNED', targetWarehouseId: whA.id } as unknown as TransitionRouterDto,
          adminUser.id,
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.transition(
          created.id,
          { status: 'RETURNED', targetWarehouseId: whA.id, reason: '   ' },
          adminUser.id,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects customer installation gate without altering technician custody', async () => {
      const created = await service.create(
        { serialNumber: 'SN-TR-2', productId: product.id, warehouseId: whA.id, isNewReceipt: true },
        adminUser.id,
      );
      await service.assign(created.id, { technicianId: techUser.id }, adminUser.id);

      await expect(
        service.transition(
          created.id,
          { status: 'INSTALLED_AT_CUSTOMER', reason: 'Install attempt' },
          adminUser.id,
        ),
      ).rejects.toThrow('customerId');

      const reloaded = await service.findById(created.id);
      expect(reloaded.status).toBe('ASSIGNED_TO_TECHNICIAN');
      expect(reloaded.currentHolderType).toBe('TECHNICIAN');
    });

    it('enforces inactive product guard on AVAILABLE but allows terminal DECOMMISSIONED', async () => {
      const [router] = await db
        .insert(schema.routers)
        .values({
          serialNumber: 'SN-LEG-RET',
          productId: inactiveProduct.id,
          warehouseId: whA.id,
          status: 'RETURNED',
          physicalCondition: 'SERVICEABLE',
        })
        .returning();

      await expect(
        service.transition(
          router.id,
          { status: 'AVAILABLE', reason: 'Inspection passed', targetWarehouseId: whA.id },
          adminUser.id,
        ),
      ).rejects.toThrow(BadRequestException);

      await service.transition(
        router.id,
        { status: 'DAMAGED', reason: 'Failed inspection' },
        adminUser.id,
      );
      const decommissioned = await service.transition(
        router.id,
        { status: 'DECOMMISSIONED', reason: 'End of life retirement' },
        adminUser.id,
      );
      expect(decommissioned.status).toBe('DECOMMISSIONED');
    });

    it('does not restore stock or custody when UNDER_REPAIR -> AVAILABLE is still unserviceable', async () => {
      const [router] = await db
        .insert(schema.routers)
        .values({
          serialNumber: 'SN-REP-1',
          productId: product.id,
          warehouseId: whA.id,
          status: 'UNDER_REPAIR',
          physicalCondition: 'UNDER_REPAIR',
        })
        .returning();

      const available = await service.transition(
        router.id,
        { status: 'AVAILABLE', reason: 'Returned from repair bench' },
        adminUser.id,
      );
      expect(available.currentHolderType).toBeNull();
      expect(await getStockQty(whA.id)).toBe(0);

      const restored = await service.updateCondition(
        router.id,
        { physicalCondition: 'SERVICEABLE', reason: 'Passed QC' },
        adminUser.id,
      );
      expect(restored.currentHolderType).toBe('WAREHOUSE');
      expect(await getStockQty(whA.id)).toBe(1);
    });
  });

  describe('updateCondition', () => {
    it('rejects restoring SERVICEABLE warehouse stock for a deactivated product', async () => {
      const [router] = await db
        .insert(schema.routers)
        .values({
          serialNumber: 'SN-LEG-DMG',
          productId: inactiveProduct.id,
          warehouseId: whA.id,
          status: 'AVAILABLE',
          physicalCondition: 'DAMAGED',
        })
        .returning();

      await expect(
        service.updateCondition(
          router.id,
          { physicalCondition: 'SERVICEABLE', warehouseId: whA.id, reason: 'Repaired' },
          adminUser.id,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects moving router into a deactivated warehouse', async () => {
      const created = await service.create(
        {
          serialNumber: 'SN-MV-BAD',
          productId: product.id,
          warehouseId: whA.id,
          isNewReceipt: true,
        },
        adminUser.id,
      );

      await expect(
        service.updateCondition(
          created.id,
          { physicalCondition: 'SERVICEABLE', warehouseId: whInactive.id, reason: 'Bad move' },
          adminUser.id,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('moves usable router from warehouse A to B atomically (-1/+1)', async () => {
      const created = await service.create(
        {
          serialNumber: 'SN-MV-OK',
          productId: product.id,
          warehouseId: whA.id,
          isNewReceipt: true,
        },
        adminUser.id,
      );

      const moved = await service.updateCondition(
        created.id,
        { physicalCondition: 'SERVICEABLE', warehouseId: whB.id, reason: 'Transfer' },
        adminUser.id,
      );

      expect(moved.warehouseId).toBe(whB.id);
      expect(moved.currentHolderId).toBe(whB.id);
      expect(moved.currentHolderName).toBe('Alexandria Hub');
      expect(await getStockQty(whA.id)).toBe(0);
      expect(await getStockQty(whB.id)).toBe(1);
    });
  });

  describe('findAll & history', () => {
    it('filters routers and resolves joined history names', async () => {
      const r1 = await service.create(
        {
          serialNumber: 'SN-SEARCH-ALPHA',
          productId: product.id,
          warehouseId: whA.id,
          isNewReceipt: true,
        },
        adminUser.id,
      );
      await service.create(
        {
          serialNumber: 'SN-SEARCH-BETA',
          productId: product.id,
          warehouseId: whB.id,
          isNewReceipt: true,
        },
        adminUser.id,
      );

      const searchResult = await service.findAll({ search: 'ALPHA', page: 1, limit: 20 });
      expect(searchResult.total).toBe(1);
      expect(searchResult.items[0].id).toBe(r1.id);
      expect(searchResult.items[0].currentHolderName).toBe('Cairo Hub');

      const assignments = await service.getAssignments(r1.id);
      expect(assignments[0]).toMatchObject({
        holderType: 'WAREHOUSE',
        warehouseName: 'Cairo Hub',
        assignedByName: 'Admin User',
      });
    });

    it('enqueues router report export job on reports queue', async () => {
      mockReportsQueue.add.mockResolvedValue({ id: 'job-123' });

      const result = await service.exportRouterReport({ warehouseId: whA.id }, adminUser.id);
      expect(result).toEqual({ jobId: 'job-123' });
      expect(mockReportsQueue.add).toHaveBeenCalledWith(
        'router-inventory-summary',
        expect.objectContaining({
          type: 'ROUTER_INVENTORY_REPORT',
          requestedBy: adminUser.id,
        }),
        expect.objectContaining({ jobId: expect.any(String) }),
      );
    });

    it('auto-scopes findAll to caller own active custody when caller is TECHNICIAN', async () => {
      const [otherTech] = await db
        .insert(schema.users)
        .values({
          name: 'Other Tech',
          email: 'other-tech@alfahd.local',
          passwordHash: 'hash',
          role: Role.TECHNICIAN,
          status: 'ACTIVE',
          isActive: true,
          assignedWarehouseId: whA.id,
        })
        .returning();

      const mine = await service.create(
        {
          serialNumber: 'SN-CUSTODY-MINE',
          productId: product.id,
          warehouseId: whA.id,
          isNewReceipt: true,
        },
        adminUser.id,
      );
      await service.assign(mine.id, { technicianId: techUser.id }, adminUser.id);

      const theirs = await service.create(
        {
          serialNumber: 'SN-CUSTODY-THEIRS',
          productId: product.id,
          warehouseId: whA.id,
          isNewReceipt: true,
        },
        adminUser.id,
      );
      await service.assign(theirs.id, { technicianId: otherTech.id }, adminUser.id);

      const released = await service.create(
        {
          serialNumber: 'SN-CUSTODY-RELEASED',
          productId: product.id,
          warehouseId: whA.id,
          isNewReceipt: true,
        },
        adminUser.id,
      );
      await service.assign(released.id, { technicianId: techUser.id }, adminUser.id);
      await service.transition(
        released.id,
        { status: 'RETURNED', reason: 'Returned to warehouse', targetWarehouseId: whA.id },
        adminUser.id,
      );

      await service.create(
        {
          serialNumber: 'SN-CUSTODY-WH',
          productId: product.id,
          warehouseId: whA.id,
          isNewReceipt: true,
        },
        adminUser.id,
      );

      const techCaller = {
        userId: techUser.id,
        email: techUser.email,
        role: Role.TECHNICIAN,
        tokenId: 'tok-tech',
      };
      const scoped = await service.findAll({ page: 1, limit: 20 }, techCaller);
      expect(scoped.total).toBe(1);
      expect(scoped.items.map((r) => r.serialNumber)).toEqual(['SN-CUSTODY-MINE']);

      const filtered = await service.findAll(
        { search: 'CUSTODY', status: 'ASSIGNED_TO_TECHNICIAN', page: 1, limit: 20 },
        techCaller,
      );
      expect(filtered.total).toBe(1);
      expect(filtered.items[0].id).toBe(mine.id);

      const noMatch = await service.findAll({ search: 'THEIRS', page: 1, limit: 20 }, techCaller);
      expect(noMatch.total).toBe(0);
      expect(noMatch.items).toEqual([]);

      const adminView = await service.findAll(
        { search: 'SN-CUSTODY-', page: 1, limit: 20 },
        { userId: adminUser.id, email: adminUser.email, role: Role.ADMIN, tokenId: 'tok-admin' },
      );
      expect(adminView.total).toBe(4);
    });
  });
});
