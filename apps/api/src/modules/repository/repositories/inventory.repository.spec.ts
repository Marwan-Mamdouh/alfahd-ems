import { describe, it, expect, vi } from 'vitest';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type * as schema from '../../../database/schema/index.js';
import type { StockMovement, WarehouseInventory } from '../../../database/schema/index.js';
import { InventoryRepository } from './inventory.repository.js';

function makeMovement(overrides: Partial<StockMovement> = {}): StockMovement {
  return {
    id: '77777777-7777-4777-8777-777777777777',
    productId: '33333333-3333-4333-8333-333333333333',
    warehouseId: '11111111-1111-4111-8111-111111111111',
    movementType: 'OUTBOUND_TECHNICIAN',
    quantity: 5,
    supplierName: null,
    technicianId: '44444444-4444-4444-8444-444444444444',
    responsibleUserId: '55555555-5555-4555-8555-555555555555',
    notes: 'Field dispatch',
    createdAt: new Date('2026-01-10T10:00:00Z'),
    ...overrides,
  };
}

function makeInventory(overrides: Partial<WarehouseInventory> = {}): WarehouseInventory {
  return {
    id: '66666666-6666-4666-8666-666666666666',
    warehouseId: '11111111-1111-4111-8111-111111111111',
    productId: '33333333-3333-4333-8333-333333333333',
    quantity: 25,
    updatedAt: new Date('2026-01-10T10:00:00Z'),
    ...overrides,
  };
}

interface MockMovementSelectRow {
  movement: StockMovement;
  responsibleUserName: string | null;
  technicianName: string | null;
  product: { id: string; name: string; sku: string } | null;
  warehouse: { id: string; name: string } | null;
}

interface MockInventorySelectRow {
  inventory: WarehouseInventory;
  product: {
    id: string;
    name: string;
    sku: string;
    model: string;
    category: string;
    lowStockThreshold: number;
    isSerialized: boolean;
  };
  warehouse: { id: string; name: string };
}

function createMovementsDbMock(rows: MockMovementSelectRow[], total: number) {
  const selectChain = {
    from: vi.fn().mockReturnThis(),
    leftJoin: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
    limit: vi.fn().mockImplementation(async () => rows),
    offset: vi.fn().mockImplementation(async () => rows),
  };

  // When orderBy().limit().offset() is awaited on findManyMovements, limit() returns `this`
  // and offset() resolves; on findMovementById, where().limit(1) resolves directly.
  let hasOrderBy = false;
  selectChain.orderBy.mockImplementation(() => {
    hasOrderBy = true;
    return selectChain;
  });
  selectChain.limit.mockImplementation(() => (hasOrderBy ? selectChain : Promise.resolve(rows)));

  const countChain = {
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockResolvedValue([{ total }]),
  };

  let selectCall = 0;
  const db = {
    select: vi.fn().mockImplementation(() => {
      selectCall += 1;
      return selectCall === 1 ? selectChain : countChain;
    }),
  };

  return { db: db as unknown as NodePgDatabase<typeof schema>, selectChain };
}

function createInventoryDbMock(rows: MockInventorySelectRow[], total: number) {
  const selectChain = {
    from: vi.fn().mockReturnThis(),
    innerJoin: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    offset: vi.fn().mockResolvedValue(rows),
  };
  const countChain = {
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockResolvedValue([{ total }]),
  };

  let selectCall = 0;
  const db = {
    select: vi.fn().mockImplementation(() => {
      selectCall += 1;
      return selectCall === 1 ? selectChain : countChain;
    }),
  };

  return db as unknown as NodePgDatabase<typeof schema>;
}

describe('InventoryRepository', () => {
  describe('findManyMovements', () => {
    it('resolves active and inactive employee names along with product and warehouse summaries', async () => {
      const movement = makeMovement();
      const { db, selectChain } = createMovementsDbMock(
        [
          {
            movement,
            responsibleUserName: '  Former Staff Member  ',
            technicianName: 'Inactive Field Tech',
            product: { id: movement.productId, name: 'Drop Cable', sku: 'CAB-100' },
            warehouse: { id: movement.warehouseId, name: 'Cairo Hub' },
          },
        ],
        1,
      );
      const repo = new InventoryRepository(db);

      const result = await repo.findManyMovements({ limit: 20, offset: 0 });

      expect(selectChain.leftJoin).toHaveBeenCalledTimes(4);
      expect(result.total).toBe(1);
      expect(result.items).toEqual([
        {
          ...movement,
          responsibleUserName: 'Former Staff Member',
          technicianName: 'Inactive Field Tech',
          product: { id: movement.productId, name: 'Drop Cable', sku: 'CAB-100' },
          warehouse: { id: movement.warehouseId, name: 'Cairo Hub' },
        },
      ]);
    });

    it('returns null for missing or whitespace-only employee names and omits null product/warehouse joins', async () => {
      const movement = makeMovement({ technicianId: null });
      const { db } = createMovementsDbMock(
        [
          {
            movement,
            responsibleUserName: '   ',
            technicianName: null,
            product: null,
            warehouse: null,
          },
        ],
        1,
      );
      const repo = new InventoryRepository(db);

      const result = await repo.findManyMovements({ limit: 20, offset: 0 });

      expect(result.items).toHaveLength(1);
      expect(result.items[0]?.responsibleUserName).toBeNull();
      expect(result.items[0]?.technicianName).toBeNull();
      expect(result.items[0]).not.toHaveProperty('product');
      expect(result.items[0]).not.toHaveProperty('warehouse');
    });
  });

  describe('findMovementById', () => {
    it('resolves historical employee names and returns undefined when movement does not exist', async () => {
      const movement = makeMovement();
      const { db } = createMovementsDbMock(
        [
          {
            movement,
            responsibleUserName: 'Archived Admin',
            technicianName: '   ',
            product: { id: movement.productId, name: 'Patch Cord', sku: 'PAT-01' },
            warehouse: { id: movement.warehouseId, name: 'Alex Depot' },
          },
        ],
        1,
      );
      const repo = new InventoryRepository(db);

      const found = await repo.findMovementById(movement.id);
      expect(found).toEqual({
        ...movement,
        responsibleUserName: 'Archived Admin',
        technicianName: null,
        product: { id: movement.productId, name: 'Patch Cord', sku: 'PAT-01' },
        warehouse: { id: movement.warehouseId, name: 'Alex Depot' },
      });

      const { db: emptyDb } = createMovementsDbMock([], 0);
      const emptyRepo = new InventoryRepository(emptyDb);
      await expect(emptyRepo.findMovementById(movement.id)).resolves.toBeUndefined();
    });
  });

  describe('findManyInventory', () => {
    it('includes product.isSerialized in returned inventory rows', async () => {
      const inventory = makeInventory();
      const db = createInventoryDbMock(
        [
          {
            inventory,
            product: {
              id: inventory.productId,
              name: 'Router X',
              sku: 'RTR-X',
              model: 'AX3000',
              category: 'Routers',
              lowStockThreshold: 5,
              isSerialized: true,
            },
            warehouse: { id: inventory.warehouseId, name: 'Cairo Hub' },
          },
        ],
        1,
      );
      const repo = new InventoryRepository(db);

      const result = await repo.findManyInventory({ limit: 20, offset: 0 });

      expect(result.total).toBe(1);
      expect(result.items[0]?.product.isSerialized).toBe(true);
    });
  });
});
