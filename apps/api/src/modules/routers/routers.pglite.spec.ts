import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { Test, type TestingModule } from '@nestjs/testing';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { getQueueToken } from '@nestjs/bullmq';
import { Role } from '@alfahd/types';
import { and, eq, isNull } from 'drizzle-orm';
import { createPgliteTestDb, type PgliteTestDb } from '../../../test/helpers/pglite-db.js';
import { DRIZZLE, type Db } from '../../database/database.module.js';
import * as schema from '../../database/schema/index.js';
import { EmailService } from '../../email/email.service.js';
import { SessionService } from '../../redis/session.service.js';
import { UsersService } from '../../users/users.service.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { CustomersService } from '../customers/customers.service.js';
import { RoutersService } from './routers.service.js';

describe('RoutersService (PGLite)', () => {
  let harness: PgliteTestDb;
  let moduleRef: TestingModule;
  let service: RoutersService;
  let db: Db;

  const mockReportsQueue = { add: vi.fn() };

  let whA: typeof schema.warehouses.$inferSelect;
  let whB: typeof schema.warehouses.$inferSelect;
  let whInactive: typeof schema.warehouses.$inferSelect;
  let routerProduct: typeof schema.products.$inferSelect;
  let inactiveProduct: typeof schema.products.$inferSelect;
  let adminUser: typeof schema.users.$inferSelect;
  let activeTech: typeof schema.users.$inferSelect;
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
        {
          name: 'Cairo Hub',
          address: 'Cairo',
          gpsLat: 30.0444,
          gpsLng: 31.2357,
          isActive: true,
        },
        {
          name: 'Alexandria Hub',
          address: 'Alexandria',
          gpsLat: 31.2001,
          gpsLng: 29.9187,
          isActive: true,
        },
        {
          name: 'Deactivated Depot',
          address: 'Giza',
          gpsLat: 30.0131,
          gpsLng: 31.2089,
          isActive: false,
        },
      ])
      .returning();

    [adminUser, activeTech, onLeaveTech, csUser] = await db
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
          name: 'Ali Tech',
          email: 'ali.tech@alfahd.local',
          passwordHash: 'hash',
          role: Role.TECHNICIAN,
          status: 'ACTIVE',
          assignedWarehouseId: whA.id,
          isActive: true,
        },
        {
          name: 'Leave Tech',
          email: 'leave.tech@alfahd.local',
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

    [routerProduct, inactiveProduct] = await db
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
          name: 'Discontinued Router',
          sku: 'RTR-OLD-01',
          model: 'OLD-V1',
          category: 'ROUTER',
          isSerialized: true,
          isActive: false,
        },
      ])
      .returning();
  });

  describe('create', () => {
    it('receives a new serviceable router (+1 stock, WAREHOUSE custody, marks product serialized)', async () => {
      const created = await service.create(
        {
          serialNumber: '  SN-NEW-001  ',
          productId: routerProduct.id,
          warehouseId: whA.id,
          isNewReceipt: true,
          notes: 'Fresh shipment',
        },
        adminUser.id,
      );

      expect(created.serialNumber).toBe('SN-NEW-001');
      expect(created.status).toBe('AVAILABLE');
      expect(created.physicalCondition).toBe('SERVICEABLE');
      expect(created.currentHolderType).toBe('WAREHOUSE');
      expect(created.currentHolderId).toBe(whA.id);
      expect(created.currentHolderName).toBe('Cairo Hub');
      expect(created.product?.id).toBe(routerProduct.id);
      expect(created.warehouse?.id).toBe(whA.id);

      const [stock] = await db
        .select()
        .from(schema.warehouseInventory)
        .where(
          and(
            eq(schema.warehouseInventory.warehouseId, whA.id),
            eq(schema.warehouseInventory.productId, routerProduct.id),
          ),
        );
      expect(stock?.quantity).toBe(1);

      const [product] = await db
        .select()
        .from(schema.products)
        .where(eq(schema.products.id, routerProduct.id));
      expect(product?.isSerialized).toBe(true);
    });

    it('enforces capacity check for existing-stock registration and rejects when zero or full', async () => {
      await expect(
        service.create(
          {
            serialNumber: 'SN-EMPTY-001',
            productId: routerProduct.id,
            warehouseId: whA.id,
            isNewReceipt: false,
          },
          adminUser.id,
        ),
      ).rejects.toThrow(ConflictException);

      await db.insert(schema.warehouseInventory).values({
        warehouseId: whA.id,
        productId: routerProduct.id,
        quantity: 1,
      });

      const first = await service.create(
        {
          serialNumber: 'SN-EXIST-001',
          productId: routerProduct.id,
          warehouseId: whA.id,
          isNewReceipt: false,
        },
        adminUser.id,
      );
      expect(first.currentHolderType).toBe('WAREHOUSE');

      await expect(
        service.create(
          {
            serialNumber: 'SN-EXIST-002',
            productId: routerProduct.id,
            warehouseId: whA.id,
            isNewReceipt: false,
          },
          adminUser.id,
        ),
      ).rejects.toThrow(ConflictException);
    });

    it('reconciles damaged opening unit with -1 stock, condition history, and no custody row', async () => {
      await db.insert(schema.warehouseInventory).values({
        warehouseId: whA.id,
        productId: routerProduct.id,
        quantity: 3,
      });

      const created = await service.create(
        {
          serialNumber: 'SN-DMG-OPEN-1',
          productId: routerProduct.id,
          warehouseId: whA.id,
          isNewReceipt: false,
          physicalCondition: 'DAMAGED',
          notes: 'Cracked casing on arrival',
        },
        adminUser.id,
      );

      expect(created.currentHolderType).toBeNull();
      expect(created.currentHolderId).toBeNull();
      expect(created.currentHolderName).toBeNull();

      const [stock] = await db
        .select()
        .from(schema.warehouseInventory)
        .where(
          and(
            eq(schema.warehouseInventory.warehouseId, whA.id),
            eq(schema.warehouseInventory.productId, routerProduct.id),
          ),
        );
      expect(stock?.quantity).toBe(2);

      const history = await service.getConditionHistory(created.id);
      expect(history).toHaveLength(1);
      expect(history[0]).toMatchObject({
        fromCondition: 'SERVICEABLE',
        toCondition: 'DAMAGED',
        fromWarehouseName: 'Cairo Hub',
        toWarehouseName: 'Cairo Hub',
        changedByName: 'Admin User',
      });
    });

    it('throws ConflictException (409) on duplicate serial number', async () => {
      await service.create(
        {
          serialNumber: 'SN-DUP-001',
          productId: routerProduct.id,
          warehouseId: whA.id,
          isNewReceipt: true,
        },
        adminUser.id,
      );

      await expect(
        service.create(
          {
            serialNumber: 'SN-DUP-001',
            productId: routerProduct.id,
            warehouseId: whA.id,
            isNewReceipt: true,
          },
          adminUser.id,
        ),
      ).rejects.toThrow(ConflictException);
    });

    it('throws BadRequestException (400) for deactivated product or warehouse', async () => {
      await expect(
        service.create(
          {
            serialNumber: 'SN-BAD-PROD',
            productId: inactiveProduct.id,
            warehouseId: whA.id,
            isNewReceipt: true,
          },
          adminUser.id,
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.create(
          {
            serialNumber: 'SN-BAD-WH',
            productId: routerProduct.id,
            warehouseId: whInactive.id,
            isNewReceipt: true,
          },
          adminUser.id,
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('assign', () => {
    it('closes warehouse custody, opens technician custody, and decrements stock by 1', async () => {
      const created = await service.create(
        {
          serialNumber: 'SN-ASSIGN-1',
          productId: routerProduct.id,
          warehouseId: whA.id,
          isNewReceipt: true,
        },
        adminUser.id,
      );

      const assigned = await service.assign(
        created.id,
        { technicianId: activeTech.id, notes: 'Field dispatch' },
        adminUser.id,
      );

      expect(assigned.status).toBe('ASSIGNED_TO_TECHNICIAN');
      expect(assigned.warehouseId).toBeNull();
      expect(assigned.currentHolderType).toBe('TECHNICIAN');
      expect(assigned.currentHolderId).toBe(activeTech.id);
      expect(assigned.currentHolderName).toBe('Ali Tech');

      const [stock] = await db
        .select()
        .from(schema.warehouseInventory)
        .where(
          and(
            eq(schema.warehouseInventory.warehouseId, whA.id),
            eq(schema.warehouseInventory.productId, routerProduct.id),
          ),
        );
      expect(stock?.quantity).toBe(0);

      const assignments = await service.getAssignments(created.id);
      expect(assignments).toHaveLength(2);
      const closed = assignments.find((a) => a.holderType === 'WAREHOUSE');
      const open = assignments.find((a) => a.holderType === 'TECHNICIAN');
      expect(closed?.releasedAt).not.toBeNull();
      expect(closed?.warehouseName).toBe('Cairo Hub');
      expect(closed?.assignedByName).toBe('Admin User');
      expect(open?.releasedAt).toBeNull();
      expect(open?.technicianName).toBe('Ali Tech');
      expect(open?.assignedByName).toBe('Admin User');
    });

    it('rejects inactive/on-leave technician and non-technician user', async () => {
      const created = await service.create(
        {
          serialNumber: 'SN-ASSIGN-FAIL',
          productId: routerProduct.id,
          warehouseId: whA.id,
          isNewReceipt: true,
        },
        adminUser.id,
      );

      await expect(
        service.assign(created.id, { technicianId: onLeaveTech.id }, adminUser.id),
      ).rejects.toThrow(ConflictException);

      await expect(
        service.assign(created.id, { technicianId: csUser.id }, adminUser.id),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.assign(
          created.id,
          { technicianId: '99999999-9999-4999-8999-999999999999' },
          adminUser.id,
        ),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('transition', () => {
    it('supports ASSIGNED_TO_TECHNICIAN -> RETURNED -> AVAILABLE restoring custody and stock', async () => {
      const created = await service.create(
        {
          serialNumber: 'SN-RET-1',
          productId: routerProduct.id,
          warehouseId: whA.id,
          isNewReceipt: true,
        },
        adminUser.id,
      );
      await service.assign(created.id, { technicianId: activeTech.id }, adminUser.id);

      const returned = await service.transition(
        created.id,
        { status: 'RETURNED', targetWarehouseId: whB.id, reason: 'Job cancelled' },
        adminUser.id,
      );
      expect(returned.status).toBe('RETURNED');
      expect(returned.warehouseId).toBe(whB.id);
      expect(returned.currentHolderType).toBeNull();

      const available = await service.transition(
        created.id,
        { status: 'AVAILABLE', targetWarehouseId: whB.id, reason: 'Inspection passed' },
        adminUser.id,
      );
      expect(available.status).toBe('AVAILABLE');
      expect(available.currentHolderType).toBe('WAREHOUSE');
      expect(available.currentHolderId).toBe(whB.id);
      expect(available.currentHolderName).toBe('Alexandria Hub');

      const [stockB] = await db
        .select()
        .from(schema.warehouseInventory)
        .where(
          and(
            eq(schema.warehouseInventory.warehouseId, whB.id),
            eq(schema.warehouseInventory.productId, routerProduct.id),
          ),
        );
      expect(stockB?.quantity).toBe(1);

      const statusHistory = await service.getStatusHistory(created.id);
      expect(statusHistory).toHaveLength(2);
      expect(statusHistory.map((h) => `${h.fromStatus}->${h.toStatus}`).sort()).toEqual([
        'ASSIGNED_TO_TECHNICIAN->RETURNED',
        'RETURNED->AVAILABLE',
      ]);
      expect(statusHistory[0].changedByName).toBe('Admin User');
    });

    it('rejects disallowed transitions, missing reason, and missing customerId on INSTALLED_AT_CUSTOMER with 400', async () => {
      const created = await service.create(
        {
          serialNumber: 'SN-GATE-1',
          productId: routerProduct.id,
          warehouseId: whA.id,
          isNewReceipt: true,
        },
        adminUser.id,
      );

      await expect(
        service.transition(created.id, { status: 'DAMAGED', reason: 'Not allowed' }, adminUser.id),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.transition(created.id, { status: 'RETURNED', reason: '   ' }, adminUser.id),
      ).rejects.toThrow(BadRequestException);

      await service.assign(created.id, { technicianId: activeTech.id }, adminUser.id);

      await expect(
        service.transition(
          created.id,
          { status: 'INSTALLED_AT_CUSTOMER', reason: 'Customer install' },
          adminUser.id,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('transitions ASSIGNED_TO_TECHNICIAN -> INSTALLED_AT_CUSTOMER with customer custody and guards mismatch', async () => {
      const [customer] = await db
        .insert(schema.customers)
        .values({
          name: 'Nile Subscriber',
          phone: '+201001234567',
          address: 'Cairo',
          gpsLat: 30.0444,
          gpsLng: 31.2357,
          status: 'ACTIVE',
        })
        .returning();

      const created = await service.create(
        {
          serialNumber: 'SN-INSTALL-1',
          productId: routerProduct.id,
          warehouseId: whA.id,
          isNewReceipt: true,
        },
        adminUser.id,
      );
      await service.assign(created.id, { technicianId: activeTech.id }, adminUser.id);

      // Unknown customer -> 404
      await expect(
        service.transition(
          created.id,
          {
            status: 'INSTALLED_AT_CUSTOMER',
            customerId: '99999999-9999-4999-8999-999999999999',
            expectedTechnicianId: activeTech.id,
            reason: 'Missing customer',
          },
          adminUser.id,
        ),
      ).rejects.toThrow(NotFoundException);

      // Wrong expectedTechnicianId -> 409
      await expect(
        service.transition(
          created.id,
          {
            status: 'INSTALLED_AT_CUSTOMER',
            customerId: customer.id,
            expectedTechnicianId: csUser.id,
            reason: 'Wrong tech',
          },
          adminUser.id,
        ),
      ).rejects.toThrow(ConflictException);

      // Non-SERVICEABLE router -> 409 ROUTER_NOT_SERVICEABLE
      const damaged = await service.create(
        {
          serialNumber: 'SN-INSTALL-DMG',
          productId: routerProduct.id,
          warehouseId: whA.id,
          isNewReceipt: true,
        },
        adminUser.id,
      );
      await service.assign(damaged.id, { technicianId: activeTech.id }, adminUser.id);
      await service.updateCondition(
        damaged.id,
        { physicalCondition: 'DAMAGED', reason: 'Dropped in transit' },
        adminUser.id,
      );
      await expect(
        service.transition(
          damaged.id,
          {
            status: 'INSTALLED_AT_CUSTOMER',
            customerId: customer.id,
            expectedTechnicianId: activeTech.id,
            reason: 'Install damaged unit',
          },
          adminUser.id,
        ),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'ROUTER_NOT_SERVICEABLE' }),
      });

      const installed = await service.transition(
        created.id,
        {
          status: 'INSTALLED_AT_CUSTOMER',
          customerId: customer.id,
          expectedTechnicianId: activeTech.id,
          reason: 'Installed for TCK-1',
        },
        adminUser.id,
      );
      expect(installed.status).toBe('INSTALLED_AT_CUSTOMER');
      expect(installed.warehouseId).toBeNull();
      expect(installed.currentHolderType).toBe('CUSTOMER');
      expect(installed.currentHolderId).toBe(customer.id);
      expect(installed.currentHolderName).toBe('Nile Subscriber');

      const assignments = await service.getAssignments(created.id);
      const active = assignments.filter((a) => a.releasedAt === null);
      expect(active).toHaveLength(1);
      expect(active[0].holderType).toBe('CUSTOMER');
      expect(active[0].customerId).toBe(customer.id);
    });

    it('supports caller-supplied externalTx without independently committing', async () => {
      const created = await service.create(
        {
          serialNumber: 'SN-EXT-TX-1',
          productId: routerProduct.id,
          warehouseId: whA.id,
          isNewReceipt: true,
        },
        adminUser.id,
      );
      await service.assign(created.id, { technicianId: activeTech.id }, adminUser.id);

      await expect(
        db.transaction(async (tx) => {
          await service.transition(
            created.id,
            { status: 'LOST', reason: 'Lost in field' },
            adminUser.id,
            tx,
          );
          throw new Error('force rollback');
        }),
      ).rejects.toThrow('force rollback');

      const reloaded = await service.findById(created.id);
      expect(reloaded.status).toBe('ASSIGNED_TO_TECHNICIAN');
      expect(reloaded.currentHolderType).toBe('TECHNICIAN');
    });
  });

  describe('updateCondition', () => {
    it('handles inter-warehouse move A->B (-1/+1 and custody move), damage/restore, external location, and terminal guard', async () => {
      const created = await service.create(
        {
          serialNumber: 'SN-COND-1',
          productId: routerProduct.id,
          warehouseId: whA.id,
          isNewReceipt: true,
        },
        adminUser.id,
      );

      // Inter-warehouse move A -> B
      const moved = await service.updateCondition(
        created.id,
        {
          physicalCondition: 'SERVICEABLE',
          warehouseId: whB.id,
          reason: 'Rebalance stock',
        },
        adminUser.id,
      );
      expect(moved.warehouseId).toBe(whB.id);
      expect(moved.currentHolderType).toBe('WAREHOUSE');
      expect(moved.currentHolderId).toBe(whB.id);
      expect(moved.currentHolderName).toBe('Alexandria Hub');

      const [stockA] = await db
        .select()
        .from(schema.warehouseInventory)
        .where(
          and(
            eq(schema.warehouseInventory.warehouseId, whA.id),
            eq(schema.warehouseInventory.productId, routerProduct.id),
          ),
        );
      const [stockB] = await db
        .select()
        .from(schema.warehouseInventory)
        .where(
          and(
            eq(schema.warehouseInventory.warehouseId, whB.id),
            eq(schema.warehouseInventory.productId, routerProduct.id),
          ),
        );
      expect(stockA?.quantity).toBe(0);
      expect(stockB?.quantity).toBe(1);

      // Serviceable -> Damaged (-1, custody closed)
      const damaged = await service.updateCondition(
        created.id,
        { physicalCondition: 'DAMAGED', reason: 'Broken port' },
        adminUser.id,
      );
      expect(damaged.physicalCondition).toBe('DAMAGED');
      expect(damaged.currentHolderType).toBeNull();

      const [stockBAfterDmg] = await db
        .select()
        .from(schema.warehouseInventory)
        .where(
          and(
            eq(schema.warehouseInventory.warehouseId, whB.id),
            eq(schema.warehouseInventory.productId, routerProduct.id),
          ),
        );
      expect(stockBAfterDmg?.quantity).toBe(0);

      // Damaged -> Serviceable (+1, custody restored)
      const restored = await service.updateCondition(
        created.id,
        { physicalCondition: 'SERVICEABLE', reason: 'Replaced port' },
        adminUser.id,
      );
      expect(restored.physicalCondition).toBe('SERVICEABLE');
      expect(restored.currentHolderType).toBe('WAREHOUSE');
      expect(restored.currentHolderId).toBe(whB.id);

      const [stockBAfterRestore] = await db
        .select()
        .from(schema.warehouseInventory)
        .where(
          and(
            eq(schema.warehouseInventory.warehouseId, whB.id),
            eq(schema.warehouseInventory.productId, routerProduct.id),
          ),
        );
      expect(stockBAfterRestore?.quantity).toBe(1);

      // External location clears warehouse and closes custody
      const external = await service.updateCondition(
        created.id,
        {
          physicalCondition: 'UNDER_REPAIR',
          externalLocation: 'Vendor Repair Center',
          reason: 'Sent to OEM',
        },
        adminUser.id,
      );
      expect(external.warehouseId).toBeNull();
      expect(external.externalLocation).toBe('Vendor Repair Center');
      expect(external.currentHolderType).toBeNull();

      const activeAssignments = await db
        .select()
        .from(schema.routerAssignments)
        .where(
          and(
            eq(schema.routerAssignments.routerId, created.id),
            isNull(schema.routerAssignments.releasedAt),
          ),
        );
      expect(activeAssignments).toHaveLength(0);

      // Terminal status guard (AVAILABLE -> ASSIGNED_TO_TECHNICIAN -> LOST)
      await service.updateCondition(
        created.id,
        { physicalCondition: 'SERVICEABLE', warehouseId: whB.id, reason: 'Ready for dispatch' },
        adminUser.id,
      );
      await service.assign(created.id, { technicianId: activeTech.id }, adminUser.id);
      await service.transition(created.id, { status: 'LOST', reason: 'Lost unit' }, adminUser.id);

      await expect(
        service.updateCondition(
          created.id,
          { physicalCondition: 'SERVICEABLE', warehouseId: whB.id, reason: 'Should fail' },
          adminUser.id,
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('findAll N+1 regression', () => {
    it('loads 20 routers with accurate custody holders in <= 2 SQL queries', async () => {
      const baseTime = new Date('2026-01-01T00:00:00Z').getTime();
      const routersToInsert = Array.from({ length: 25 }, (_, i) => {
        const bucket = i % 3; // 0: warehouse, 1: technician, 2: empty custody
        return {
          serialNumber: `SN-N1-${String(i).padStart(2, '0')}`,
          productId: routerProduct.id,
          warehouseId: bucket === 0 ? whA.id : null,
          status:
            bucket === 0
              ? ('AVAILABLE' as const)
              : bucket === 1
                ? ('ASSIGNED_TO_TECHNICIAN' as const)
                : ('LOST' as const),
          physicalCondition: 'SERVICEABLE' as const,
          createdAt: new Date(baseTime + i * 1000),
          updatedAt: new Date(baseTime + i * 1000),
        };
      });

      const inserted = await db.insert(schema.routers).values(routersToInsert).returning();

      const assignmentsToInsert: schema.NewRouterAssignment[] = [];
      for (let i = 0; i < inserted.length; i++) {
        const bucket = i % 3;
        if (bucket === 0) {
          assignmentsToInsert.push({
            routerId: inserted[i].id,
            holderType: 'WAREHOUSE',
            warehouseId: whA.id,
            assignedBy: adminUser.id,
            notes: 'Warehouse custody',
          });
        } else if (bucket === 1) {
          assignmentsToInsert.push({
            routerId: inserted[i].id,
            holderType: 'TECHNICIAN',
            technicianId: activeTech.id,
            assignedBy: adminUser.id,
            notes: 'Technician custody',
          });
        }
      }
      await db.insert(schema.routerAssignments).values(assignmentsToInsert);

      const querySpy = vi.spyOn(harness.client, 'query');
      const result = await service.findAll({ page: 1, limit: 20 });
      const queryCount = querySpy.mock.calls.length;
      querySpy.mockRestore();

      expect(result.total).toBe(25);
      expect(result.items).toHaveLength(20);
      expect(queryCount).toBeLessThanOrEqual(2);

      for (const item of result.items) {
        const index = Number(item.serialNumber.replace('SN-N1-', ''));
        const bucket = index % 3;
        if (bucket === 0) {
          expect(item.currentHolderType).toBe('WAREHOUSE');
          expect(item.currentHolderId).toBe(whA.id);
          expect(item.currentHolderName).toBe('Cairo Hub');
        } else if (bucket === 1) {
          expect(item.currentHolderType).toBe('TECHNICIAN');
          expect(item.currentHolderId).toBe(activeTech.id);
          expect(item.currentHolderName).toBe('Ali Tech');
        } else {
          expect(item.currentHolderType).toBeNull();
          expect(item.currentHolderId).toBeNull();
          expect(item.currentHolderName).toBeNull();
        }
      }
    });
  });
});
