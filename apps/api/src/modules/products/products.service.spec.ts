import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { Test, type TestingModule } from '@nestjs/testing';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { ProductsService } from './products.service.js';
import {
  createPgliteTestDb,
  overridePgliteDatabase,
  type PgliteTestDb,
} from '../../../test/helpers/pglite-db.js';
import { DRIZZLE } from '../../database/database.module.js';
import { products, routers, warehouseInventory, warehouses } from '../../database/schema/index.js';
import type { CreateProductDto } from './dto/index.js';

describe('ProductsService (PGLite)', () => {
  let harness: PgliteTestDb;
  let moduleRef: TestingModule;
  let service: ProductsService;

  const baseDto: CreateProductDto = {
    name: 'Drop Cable 1-Core',
    sku: '  cab-drop-1c  ',
    model: 'DC-1C-100M',
    category: 'Cables',
    description: 'Outdoor FTTH drop cable 100m',
    lowStockThreshold: 10,
  };

  async function createWarehouse(name = 'Main Hub'): Promise<string> {
    const [wh] = await harness.db.insert(warehouses).values({ name }).returning();
    return wh.id;
  }

  beforeAll(async () => {
    harness = await createPgliteTestDb();
    const builder = Test.createTestingModule({
      providers: [ProductsService, { provide: DRIZZLE, useValue: harness.db }],
    });
    moduleRef = await overridePgliteDatabase(builder, harness).compile();
    service = moduleRef.get<ProductsService>(ProductsService);
  });

  afterAll(async () => {
    await moduleRef?.close();
    await harness?.close();
  });

  beforeEach(async () => {
    await harness.reset();
  });

  describe('createProduct', () => {
    it('creates a new product and normalizes SKU to trimmed uppercase', async () => {
      const created = await service.createProduct(baseDto);

      expect(created.id).toBeDefined();
      expect(created.sku).toBe('CAB-DROP-1C');
      expect(created.name).toBe('Drop Cable 1-Core');
      expect(created.lowStockThreshold).toBe(10);
      expect(created.isActive).toBe(true);
    });

    it('throws ConflictException when SKU already exists (case-insensitive)', async () => {
      await service.createProduct(baseDto);

      await expect(
        service.createProduct({ ...baseDto, name: 'Duplicate Cable', sku: 'CAB-DROP-1C' }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('findAll', () => {
    it('supports search, category, activeOnly/isActive, isLowStock (including 0-stock), and pagination', async () => {
      const whId = await createWarehouse();
      const cable = await service.createProduct({
        name: 'Drop Cable 1-Core',
        sku: 'CAB-1C',
        model: 'DC-1C',
        category: 'Cables',
        lowStockThreshold: 10,
      });
      const router = await service.createProduct({
        name: 'Fiber Router XR-500',
        sku: 'RTR-XR500',
        model: 'XR-500',
        category: 'Routers',
        lowStockThreshold: 5,
      });
      const inactive = await service.createProduct({
        name: 'Legacy Splitter',
        sku: 'SPL-OLD',
        model: 'OLD-1',
        category: 'Optics',
        lowStockThreshold: 2,
      });
      await service.remove(inactive.id);

      await harness.db.insert(warehouseInventory).values([
        { warehouseId: whId, productId: cable.id, quantity: 4 },
        { warehouseId: whId, productId: router.id, quantity: 50 },
      ]);

      const searchRes = await service.findAll({ search: 'Cable', limit: 10, offset: 0 });
      expect(searchRes.total).toBe(1);
      expect(searchRes.items[0]).toMatchObject({ id: cable.id, totalStock: 4, isLowStock: true });

      const activeRes = await service.findAll({ activeOnly: true, limit: 10, offset: 0 });
      expect(activeRes.total).toBe(2);

      const inactiveRes = await service.findAll({ isActive: false, limit: 10, offset: 0 });
      expect(inactiveRes.total).toBe(1);
      expect(inactiveRes.items[0].id).toBe(inactive.id);

      const lowStockRes = await service.findAll({ isLowStock: true, limit: 10, offset: 0 });
      expect(lowStockRes.items.map((p) => p.id).sort()).toEqual([cable.id, inactive.id].sort());
      expect(lowStockRes.items.find((p) => p.id === inactive.id)?.totalStock).toBe(0);

      const categoryRes = await service.findAll({ category: 'Routers', limit: 10, offset: 0 });
      expect(categoryRes.total).toBe(1);
      expect(categoryRes.items[0].totalStock).toBe(50);
    });
  });

  describe('findById', () => {
    it('returns product with aggregated stock across warehouses', async () => {
      const wh1 = await createWarehouse('Hub 1');
      const wh2 = await createWarehouse('Hub 2');
      const created = await service.createProduct(baseDto);

      await harness.db.insert(warehouseInventory).values([
        { warehouseId: wh1, productId: created.id, quantity: 3 },
        { warehouseId: wh2, productId: created.id, quantity: 4 },
      ]);

      const found = await service.findById(created.id);
      expect(found.totalStock).toBe(7);
      expect(found.isLowStock).toBe(true);
    });

    it('throws NotFoundException when product does not exist', async () => {
      await expect(service.findById('99999999-9999-4999-8999-999999999999')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('update', () => {
    it('updates fields and normalizes SKU', async () => {
      const created = await service.createProduct(baseDto);
      const updated = await service.update(created.id, {
        name: 'Updated Name',
        sku: ' new-sku ',
      });

      expect(updated.name).toBe('Updated Name');
      expect(updated.sku).toBe('NEW-SKU');
    });

    it('throws NotFoundException when product does not exist', async () => {
      await expect(
        service.update('99999999-9999-4999-8999-999999999999', { name: 'X' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws ConflictException when updated SKU belongs to another product', async () => {
      const p1 = await service.createProduct(baseDto);
      await service.createProduct({ ...baseDto, name: 'Other', sku: 'OTHER-SKU' });

      await expect(service.update(p1.id, { sku: 'other-sku' })).rejects.toThrow(ConflictException);
    });

    it('throws BadRequestException when lowStockThreshold is negative', async () => {
      const p1 = await service.createProduct(baseDto);
      await expect(service.update(p1.id, { lowStockThreshold: -1 })).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('remove', () => {
    it('soft-deactivates product when no active stock or active routers exist', async () => {
      const created = await service.createProduct(baseDto);
      await service.remove(created.id);

      const [row] = await harness.db.select().from(products).where(eq(products.id, created.id));
      expect(row.isActive).toBe(false);
    });

    it('is idempotent when product is already inactive', async () => {
      const created = await service.createProduct(baseDto);
      await service.remove(created.id);
      const [first] = await harness.db.select().from(products).where(eq(products.id, created.id));

      await service.remove(created.id);
      const [second] = await harness.db.select().from(products).where(eq(products.id, created.id));
      expect(second.updatedAt.getTime()).toBe(first.updatedAt.getTime());
    });

    it('throws NotFoundException when product does not exist', async () => {
      await expect(service.remove('99999999-9999-4999-8999-999999999999')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('throws ConflictException when product holds active inventory stock', async () => {
      const whId = await createWarehouse();
      const created = await service.createProduct(baseDto);
      await harness.db
        .insert(warehouseInventory)
        .values({ warehouseId: whId, productId: created.id, quantity: 10 });

      await expect(service.remove(created.id)).rejects.toThrow(ConflictException);
      await expect(service.remove(created.id)).rejects.toThrow(/active inventory/i);
    });

    it('throws ConflictException when product has active router hardware assets', async () => {
      const whId = await createWarehouse();
      const created = await service.createProduct(baseDto);
      await harness.db.insert(routers).values({
        serialNumber: 'SN-ACT-001',
        productId: created.id,
        warehouseId: whId,
        status: 'AVAILABLE',
      });

      await expect(service.remove(created.id)).rejects.toThrow(ConflictException);
      await expect(service.remove(created.id)).rejects.toThrow(/active router hardware assets/i);
    });
  });

  describe('reactivate', () => {
    it('reactivates an inactive product and is idempotent on repeat', async () => {
      const created = await service.createProduct(baseDto);
      await service.remove(created.id);

      await service.reactivate(created.id);
      const [afterReactivate] = await harness.db
        .select()
        .from(products)
        .where(eq(products.id, created.id));
      expect(afterReactivate.isActive).toBe(true);

      await service.reactivate(created.id);
      const [afterRepeat] = await harness.db
        .select()
        .from(products)
        .where(eq(products.id, created.id));
      expect(afterRepeat.updatedAt.getTime()).toBe(afterReactivate.updatedAt.getTime());
    });

    it('throws NotFoundException when product does not exist', async () => {
      await expect(service.reactivate('99999999-9999-4999-8999-999999999999')).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
