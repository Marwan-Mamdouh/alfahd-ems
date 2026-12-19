import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { Test, type TestingModule } from '@nestjs/testing';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Role } from '@alfahd/types';
import { eq } from 'drizzle-orm';
import { createPgliteTestDb, type PgliteTestDb } from '../../../test/helpers/pglite-db.js';
import { DRIZZLE, type Db } from '../../database/database.module.js';
import * as schema from '../../database/schema/index.js';
import { EmailService } from '../../email/email.service.js';
import { SessionService } from '../../redis/session.service.js';
import { UsersService } from '../../users/users.service.js';
import { InventoryService } from './inventory.service.js';

describe('InventoryService (PGLite)', () => {
  let harness: PgliteTestDb;
  let moduleRef: TestingModule;
  let service: InventoryService;
  let db: Db;

  let whA: typeof schema.warehouses.$inferSelect;
  let whB: typeof schema.warehouses.$inferSelect;
  let whInactive: typeof schema.warehouses.$inferSelect;
  let cableProduct: typeof schema.products.$inferSelect;
  let routerProduct: typeof schema.products.$inferSelect;
  let inactiveProduct: typeof schema.products.$inferSelect;
  let adminUser: typeof schema.users.$inferSelect;
  let activeTech: typeof schema.users.$inferSelect;
  let onLeaveTech: typeof schema.users.$inferSelect;
  let inactiveTech: typeof schema.users.$inferSelect;

  beforeAll(async () => {
    harness = await createPgliteTestDb();
    moduleRef = await Test.createTestingModule({
      providers: [
        { provide: DRIZZLE, useValue: harness.db },
        InventoryService,
        UsersService,
        { provide: EmailService, useValue: {} },
        { provide: SessionService, useValue: {} },
      ],
    }).compile();

    service = moduleRef.get(InventoryService);
    db = moduleRef.get<Db>(DRIZZLE);
  });

  afterAll(async () => {
    await moduleRef?.close();
    await harness?.close();
  });

  beforeEach(async () => {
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
          name: 'Alexandria Branch',
          address: 'Alexandria',
          gpsLat: 31.2001,
          gpsLng: 29.9187,
          isActive: true,
        },
        {
          name: 'Closed Depot',
          address: 'Giza',
          gpsLat: 30.0131,
          gpsLng: 31.2089,
          isActive: false,
        },
      ])
      .returning();

    [adminUser, activeTech, onLeaveTech, inactiveTech] = await db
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
          name: 'Omar Tech',
          email: 'omar.tech@alfahd.local',
          passwordHash: 'hash',
          role: Role.TECHNICIAN,
          status: 'ON_LEAVE',
          assignedWarehouseId: whA.id,
          isActive: true,
        },
        {
          name: 'Former Tech',
          email: 'former.tech@alfahd.local',
          passwordHash: 'hash',
          role: Role.TECHNICIAN,
          status: 'INACTIVE',
          assignedWarehouseId: whA.id,
          isActive: false,
        },
      ])
      .returning();

    [cableProduct, routerProduct, inactiveProduct] = await db
      .insert(schema.products)
      .values([
        {
          name: 'Drop Cable 1-Core',
          sku: 'CAB-DROP-1C',
          model: 'Standard',
          category: 'Cables',
          lowStockThreshold: 10,
          isSerialized: false,
          isActive: true,
        },
        {
          name: 'Wi-Fi 6 Router',
          sku: 'RTR-WIFI6-01',
          model: 'AX3000',
          category: 'Routers',
          lowStockThreshold: 5,
          isSerialized: true,
          isActive: true,
        },
        {
          name: 'Legacy Cable',
          sku: 'CAB-LEG-01',
          model: 'Old',
          category: 'Cables',
          lowStockThreshold: 5,
          isSerialized: false,
          isActive: false,
        },
      ])
      .returning();
  });

  describe('receiveInbound', () => {
    it('creates warehouse_inventory and INBOUND_SUPPLIER movement and accumulates delta', async () => {
      const first = await service.receiveInbound({
        warehouseId: whA.id,
        productId: cableProduct.id,
        quantity: 50,
        supplierName: '  El-Sewedy Electric  ',
        responsibleUserId: adminUser.id,
        notes: '  Morning shipment  ',
      });

      expect(first.inventory.quantity).toBe(50);
      expect(first.movement.movementType).toBe('INBOUND_SUPPLIER');
      expect(first.movement.quantity).toBe(50);
      expect(first.movement.supplierName).toBe('El-Sewedy Electric');
      expect(first.movement.notes).toBe('Morning shipment');

      const second = await service.receiveInbound({
        warehouseId: whA.id,
        productId: cableProduct.id,
        quantity: 25,
        supplierName: 'El-Sewedy Electric',
        responsibleUserId: adminUser.id,
      });

      expect(second.inventory.id).toBe(first.inventory.id);
      expect(second.inventory.quantity).toBe(75);
    });

    it('rejects inactive warehouse, inactive product, and serialized product', async () => {
      await expect(
        service.receiveInbound({
          warehouseId: whInactive.id,
          productId: cableProduct.id,
          quantity: 10,
          supplierName: 'Supplier',
          responsibleUserId: adminUser.id,
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.receiveInbound({
          warehouseId: whA.id,
          productId: inactiveProduct.id,
          quantity: 10,
          supplierName: 'Supplier',
          responsibleUserId: adminUser.id,
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.receiveInbound({
          warehouseId: whA.id,
          productId: routerProduct.id,
          quantity: 10,
          supplierName: 'Supplier',
          responsibleUserId: adminUser.id,
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('issueOutbound', () => {
    it('debits stock for an eligible technician and rejects insufficient stock', async () => {
      await service.receiveInbound({
        warehouseId: whA.id,
        productId: cableProduct.id,
        quantity: 40,
        supplierName: 'Supplier',
        responsibleUserId: adminUser.id,
      });

      const issued = await service.issueOutbound({
        warehouseId: whA.id,
        productId: cableProduct.id,
        technicianId: activeTech.id,
        quantity: 15,
        responsibleUserId: adminUser.id,
      });

      expect(issued.inventory.quantity).toBe(25);
      expect(issued.movement.movementType).toBe('OUTBOUND_TECHNICIAN');
      expect(issued.movement.quantity).toBe(15);
      expect(issued.movement.technicianId).toBe(activeTech.id);

      await expect(
        service.issueOutbound({
          warehouseId: whA.id,
          productId: cableProduct.id,
          technicianId: activeTech.id,
          quantity: 30,
          responsibleUserId: adminUser.id,
        }),
      ).rejects.toThrow(BadRequestException);

      const [row] = await db
        .select()
        .from(schema.warehouseInventory)
        .where(eq(schema.warehouseInventory.productId, cableProduct.id));
      expect(row.quantity).toBe(25);
    });

    it('rejects ineligible or non-existent technician', async () => {
      await service.receiveInbound({
        warehouseId: whA.id,
        productId: cableProduct.id,
        quantity: 20,
        supplierName: 'Supplier',
        responsibleUserId: adminUser.id,
      });

      await expect(
        service.issueOutbound({
          warehouseId: whA.id,
          productId: cableProduct.id,
          technicianId: adminUser.id,
          quantity: 5,
          responsibleUserId: adminUser.id,
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.issueOutbound({
          warehouseId: whA.id,
          productId: cableProduct.id,
          technicianId: onLeaveTech.id,
          quantity: 5,
          responsibleUserId: adminUser.id,
        }),
      ).rejects.toThrow(ConflictException);

      await expect(
        service.issueOutbound({
          warehouseId: whA.id,
          productId: cableProduct.id,
          technicianId: inactiveTech.id,
          quantity: 5,
          responsibleUserId: adminUser.id,
        }),
      ).rejects.toThrow(ConflictException);

      await expect(
        service.issueOutbound({
          warehouseId: whA.id,
          productId: cableProduct.id,
          technicianId: '99999999-9999-4999-8999-999999999999',
          quantity: 5,
          responsibleUserId: adminUser.id,
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('receiveReturn', () => {
    it('credits stock from an eligible technician and rejects ineligible technician', async () => {
      const returned = await service.receiveReturn({
        warehouseId: whA.id,
        productId: cableProduct.id,
        technicianId: activeTech.id,
        quantity: 12,
        responsibleUserId: adminUser.id,
      });

      expect(returned.inventory.quantity).toBe(12);
      expect(returned.movement.movementType).toBe('RETURN_TECHNICIAN');

      await expect(
        service.receiveReturn({
          warehouseId: whA.id,
          productId: cableProduct.id,
          technicianId: onLeaveTech.id,
          quantity: 3,
          responsibleUserId: adminUser.id,
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('transferStock', () => {
    it('atomically transfers stock between warehouses and logs debit/credit movements', async () => {
      await service.receiveInbound({
        warehouseId: whA.id,
        productId: cableProduct.id,
        quantity: 100,
        supplierName: 'Supplier',
        responsibleUserId: adminUser.id,
      });

      const result = await service.transferStock({
        fromWarehouseId: whA.id,
        toWarehouseId: whB.id,
        productId: cableProduct.id,
        quantity: 35,
        responsibleUserId: adminUser.id,
      });

      expect(result.sourceInventory.quantity).toBe(65);
      expect(result.destInventory.quantity).toBe(35);

      const movements = await service.findMovements({
        movementType: 'TRANSFER_WAREHOUSE',
        limit: 10,
        offset: 0,
      });
      expect(movements.total).toBe(2);
      expect(movements.items.map((m) => m.quantity).sort((a, b) => a - b)).toEqual([-35, 35]);
    });

    it('rejects same-warehouse transfer and rolls back on insufficient stock', async () => {
      await expect(
        service.transferStock({
          fromWarehouseId: whA.id,
          toWarehouseId: whA.id,
          productId: cableProduct.id,
          quantity: 10,
          responsibleUserId: adminUser.id,
        }),
      ).rejects.toThrow(BadRequestException);

      await service.receiveInbound({
        warehouseId: whA.id,
        productId: cableProduct.id,
        quantity: 10,
        supplierName: 'Supplier',
        responsibleUserId: adminUser.id,
      });

      await expect(
        service.transferStock({
          fromWarehouseId: whA.id,
          toWarehouseId: whB.id,
          productId: cableProduct.id,
          quantity: 25,
          responsibleUserId: adminUser.id,
        }),
      ).rejects.toThrow(BadRequestException);

      const allStock = await service.findAllStock({ limit: 10, offset: 0 });
      expect(allStock.total).toBe(1);
      expect(allStock.items[0].warehouseId).toBe(whA.id);
      expect(allStock.items[0].quantity).toBe(10);
    });
  });

  describe('adjustStock', () => {
    it('supports upward/downward adjustments, blocks negative quantity, and guards inactive products', async () => {
      const created = await service.adjustStock({
        warehouseId: whA.id,
        productId: cableProduct.id,
        newQuantity: 20,
        notes: 'Initial count',
        responsibleUserId: adminUser.id,
      });
      expect(created.inventory.quantity).toBe(20);
      expect(created.movement.quantity).toBe(20);

      const decreased = await service.adjustStock({
        warehouseId: whA.id,
        productId: cableProduct.id,
        newQuantity: 12,
        notes: 'Damaged 8 units',
        responsibleUserId: adminUser.id,
      });
      expect(decreased.inventory.quantity).toBe(12);
      expect(decreased.movement.quantity).toBe(-8);

      await expect(
        service.adjustStock({
          warehouseId: whA.id,
          productId: cableProduct.id,
          newQuantity: -1,
          notes: 'Invalid negative stock',
          responsibleUserId: adminUser.id,
        }),
      ).rejects.toThrow(BadRequestException);

      // Seed existing stock on inactive product to test upward vs downward adjustment
      await db.insert(schema.warehouseInventory).values({
        warehouseId: whA.id,
        productId: inactiveProduct.id,
        quantity: 5,
      });

      await expect(
        service.adjustStock({
          warehouseId: whA.id,
          productId: inactiveProduct.id,
          newQuantity: 10,
          notes: 'Cannot increase inactive product',
          responsibleUserId: adminUser.id,
        }),
      ).rejects.toThrow(BadRequestException);

      const cleanup = await service.adjustStock({
        warehouseId: whA.id,
        productId: inactiveProduct.id,
        newQuantity: 0,
        notes: 'Cleanup legacy stock',
        responsibleUserId: adminUser.id,
      });
      expect(cleanup.inventory.quantity).toBe(0);
      expect(cleanup.movement.quantity).toBe(-5);
    });
  });

  describe('applyStockDelta', () => {
    it('applies positive, zero, and negative deltas inside a caller-owned transaction', async () => {
      await db.transaction(async (tx) => {
        const added = await service.applyStockDelta(
          {
            warehouseId: whA.id,
            productId: cableProduct.id,
            movementType: 'INBOUND_SUPPLIER',
            quantity: 10,
            supplierName: 'Direct Tx Supplier',
            responsibleUserId: adminUser.id,
          },
          10,
          tx,
        );
        expect(added.inventory?.quantity).toBe(10);

        const unchanged = await service.applyStockDelta(
          {
            warehouseId: whA.id,
            productId: cableProduct.id,
            movementType: 'ADJUSTMENT',
            quantity: 0,
            responsibleUserId: adminUser.id,
            notes: 'Audit check',
          },
          0,
          tx,
        );
        expect(unchanged.inventory?.quantity).toBe(10);

        const deducted = await service.applyStockDelta(
          {
            warehouseId: whA.id,
            productId: cableProduct.id,
            movementType: 'OUTBOUND_TECHNICIAN',
            quantity: 4,
            technicianId: activeTech.id,
            responsibleUserId: adminUser.id,
          },
          -4,
          tx,
        );
        expect(deducted.inventory?.quantity).toBe(6);
      });

      const stock = await service.findAllStock({ warehouseId: whA.id, limit: 10, offset: 0 });
      expect(stock.items[0].quantity).toBe(6);

      await expect(
        db.transaction(async (tx) => {
          await service.applyStockDelta(
            {
              warehouseId: whA.id,
              productId: cableProduct.id,
              movementType: 'OUTBOUND_TECHNICIAN',
              quantity: 10,
              technicianId: activeTech.id,
              responsibleUserId: adminUser.id,
            },
            -10,
            tx,
          );
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('read queries', () => {
    it('returns joined stock items and movement details including user/product/warehouse names', async () => {
      await service.receiveInbound({
        warehouseId: whA.id,
        productId: cableProduct.id,
        quantity: 30,
        supplierName: 'Supplier',
        responsibleUserId: adminUser.id,
      });

      const { movement } = await service.issueOutbound({
        warehouseId: whA.id,
        productId: cableProduct.id,
        technicianId: activeTech.id,
        quantity: 5,
        responsibleUserId: adminUser.id,
      });

      const stockPage = await service.findAllStock({ limit: 10, offset: 0 });
      expect(stockPage.total).toBe(1);
      expect(stockPage.items[0].quantity).toBe(25);
      expect(stockPage.items[0].product.sku).toBe('CAB-DROP-1C');
      expect(stockPage.items[0].warehouse.name).toBe('Cairo Hub');

      const found = await service.findMovementById(movement.id);
      expect(found.responsibleUserName).toBe('Admin User');
      expect(found.technicianName).toBe('Ali Tech');
      expect(found.product?.name).toBe('Drop Cable 1-Core');
      expect(found.warehouse?.name).toBe('Cairo Hub');

      await expect(
        service.findMovementById('99999999-9999-4999-8999-999999999999'),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
