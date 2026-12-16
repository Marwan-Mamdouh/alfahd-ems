import { describe, it, expect, vi } from 'vitest';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type * as schema from '../../../database/schema/index.js';
import type {
  Router,
  RouterAssignment,
  RouterConditionHistory,
  RouterStatusHistory,
} from '../../../database/schema/index.js';
import { RoutersRepository } from './routers.repository.js';

function makeRouter(overrides: Partial<Router> = {}): Router {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    serialNumber: 'SN-RTR-001',
    productId: '22222222-2222-4222-8222-222222222222',
    status: 'AVAILABLE',
    physicalCondition: 'SERVICEABLE',
    warehouseId: '33333333-3333-4333-8333-333333333333',
    externalLocation: null,
    notes: 'Test router',
    createdAt: new Date('2026-01-10T10:00:00Z'),
    updatedAt: new Date('2026-01-10T10:00:00Z'),
    ...overrides,
  };
}

function makeAssignment(overrides: Partial<RouterAssignment> = {}): RouterAssignment {
  return {
    id: '44444444-4444-4444-8444-444444444444',
    routerId: '11111111-1111-4111-8111-111111111111',
    holderType: 'TECHNICIAN',
    warehouseId: null,
    technicianId: '55555555-5555-4555-8555-555555555555',
    customerId: null,
    assignedAt: new Date('2026-01-11T10:00:00Z'),
    releasedAt: null,
    assignedBy: '66666666-6666-4666-8666-666666666666',
    notes: 'Field custody',
    ...overrides,
  };
}

function makeConditionHistory(
  overrides: Partial<RouterConditionHistory> = {},
): RouterConditionHistory {
  return {
    id: '77777777-7777-4777-8777-777777777777',
    routerId: '11111111-1111-4111-8111-111111111111',
    fromCondition: 'SERVICEABLE',
    toCondition: 'UNDER_REPAIR',
    fromWarehouseId: '33333333-3333-4333-8333-333333333333',
    toWarehouseId: null,
    externalLocation: 'Vendor Lab A',
    reason: 'Sent for warranty repair',
    changedBy: '66666666-6666-4666-8666-666666666666',
    createdAt: new Date('2026-01-12T10:00:00Z'),
    ...overrides,
  };
}

function makeStatusHistory(overrides: Partial<RouterStatusHistory> = {}): RouterStatusHistory {
  return {
    id: '88888888-8888-4888-8888-888888888888',
    routerId: '11111111-1111-4111-8111-111111111111',
    fromStatus: 'ASSIGNED_TO_TECHNICIAN',
    toStatus: 'RETURNED',
    reason: 'Returned from field',
    changedBy: '66666666-6666-4666-8666-666666666666',
    createdAt: new Date('2026-01-13T10:00:00Z'),
    ...overrides,
  };
}

function createSelectDbMock<T>(rows: T[]) {
  const selectChain = {
    from: vi.fn().mockReturnThis(),
    innerJoin: vi.fn().mockReturnThis(),
    leftJoin: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockResolvedValue(rows),
    limit: vi.fn().mockResolvedValue(rows),
  };

  const db = {
    select: vi.fn().mockReturnValue(selectChain),
  };

  return { db: db as unknown as NodePgDatabase<typeof schema>, selectChain };
}

describe('RoutersRepository', () => {
  describe('findById', () => {
    it('resolves product and warehouse details without filtering out inactive entities', async () => {
      const router = makeRouter();
      const { db, selectChain } = createSelectDbMock([
        {
          router,
          product: {
            id: router.productId,
            name: 'Legacy Router',
            sku: 'RTR-LEG-1',
            model: 'LEG-1',
          },
          warehouse: {
            id: router.warehouseId!,
            name: 'Archived Depot',
          },
        },
      ]);
      const repo = new RoutersRepository(db);

      const found = await repo.findById(router.id);

      expect(selectChain.innerJoin).toHaveBeenCalledTimes(1);
      expect(selectChain.leftJoin).toHaveBeenCalledTimes(1);
      expect(found).toEqual({
        ...router,
        product: {
          id: router.productId,
          name: 'Legacy Router',
          sku: 'RTR-LEG-1',
          model: 'LEG-1',
        },
        warehouse: {
          id: router.warehouseId!,
          name: 'Archived Depot',
        },
      });
    });

    it('returns null when router does not exist and normalizes missing warehouse to null', async () => {
      const router = makeRouter({ warehouseId: null });
      const { db } = createSelectDbMock([
        {
          router,
          product: { id: router.productId, name: 'Router X', sku: 'RTR-X', model: 'X' },
          warehouse: null,
        },
      ]);
      const repo = new RoutersRepository(db);
      const found = await repo.findById(router.id);
      expect(found?.warehouse).toBeNull();

      const { db: emptyDb } = createSelectDbMock([]);
      const emptyRepo = new RoutersRepository(emptyDb);
      await expect(emptyRepo.findById(router.id)).resolves.toBeNull();
    });
  });

  describe('findActiveAssignment', () => {
    it('resolves inactive technician, actor, and warehouse names and trims whitespace', async () => {
      const assignment = makeAssignment();
      const { db, selectChain } = createSelectDbMock([
        {
          assignment,
          warehouseName: null,
          technicianName: '  Inactive Field Tech  ',
          assignedByName: 'Former Warehouse Lead ',
        },
      ]);
      const repo = new RoutersRepository(db);

      const active = await repo.findActiveAssignment(assignment.routerId);

      expect(selectChain.leftJoin).toHaveBeenCalledTimes(3);
      expect(active).toEqual({
        ...assignment,
        warehouseName: null,
        technicianName: 'Inactive Field Tech',
        assignedByName: 'Former Warehouse Lead',
      });
    });

    it('normalizes blank names to null when user rows are missing or empty', async () => {
      const assignment = makeAssignment({ holderType: 'WAREHOUSE', technicianId: null });
      const { db } = createSelectDbMock([
        {
          assignment,
          warehouseName: '   ',
          technicianName: null,
          assignedByName: '',
        },
      ]);
      const repo = new RoutersRepository(db);

      const active = await repo.findActiveAssignment(assignment.routerId);
      expect(active?.warehouseName).toBeNull();
      expect(active?.technicianName).toBeNull();
      expect(active?.assignedByName).toBeNull();
    });
  });

  describe('findAssignmentsByRouter', () => {
    it('resolves historical technician, warehouse, and assignedBy names across records', async () => {
      const assignment = makeAssignment();
      const { db, selectChain } = createSelectDbMock([
        {
          assignment,
          warehouseName: 'Old Hub',
          technicianName: 'Retired Technician',
          assignedByName: 'Retired Admin',
        },
      ]);
      const repo = new RoutersRepository(db);

      const history = await repo.findAssignmentsByRouter(assignment.routerId);

      expect(selectChain.leftJoin).toHaveBeenCalledTimes(3);
      expect(history).toEqual([
        {
          ...assignment,
          warehouseName: 'Old Hub',
          technicianName: 'Retired Technician',
          assignedByName: 'Retired Admin',
        },
      ]);
    });
  });

  describe('findConditionHistory', () => {
    it('resolves from/to warehouse names and inactive changedBy actor names', async () => {
      const row = makeConditionHistory();
      const { db, selectChain } = createSelectDbMock([
        {
          history: row,
          fromWarehouseName: '  Deactivated Warehouse ',
          toWarehouseName: null,
          changedByName: 'Inactive Staff Member',
        },
      ]);
      const repo = new RoutersRepository(db);

      const result = await repo.findConditionHistory(row.routerId);

      expect(selectChain.leftJoin).toHaveBeenCalledTimes(3);
      expect(result).toEqual([
        {
          ...row,
          fromWarehouseName: 'Deactivated Warehouse',
          toWarehouseName: null,
          changedByName: 'Inactive Staff Member',
        },
      ]);
    });

    it('falls back to null when warehouse or actor references cannot be resolved', async () => {
      const row = makeConditionHistory();
      const { db } = createSelectDbMock([
        {
          history: row,
          fromWarehouseName: null,
          toWarehouseName: '   ',
          changedByName: null,
        },
      ]);
      const repo = new RoutersRepository(db);

      const result = await repo.findConditionHistory(row.routerId);
      expect(result[0]?.fromWarehouseName).toBeNull();
      expect(result[0]?.toWarehouseName).toBeNull();
      expect(result[0]?.changedByName).toBeNull();
    });
  });

  describe('findStatusHistory', () => {
    it('resolves inactive changedBy actor names and normalizes missing names to null', async () => {
      const row1 = makeStatusHistory();
      const row2 = makeStatusHistory({ id: '99999999-9999-4999-8999-999999999999' });
      const { db, selectChain } = createSelectDbMock([
        { history: row1, changedByName: '  Archived Admin  ' },
        { history: row2, changedByName: null },
      ]);
      const repo = new RoutersRepository(db);

      const result = await repo.findStatusHistory(row1.routerId);

      expect(selectChain.leftJoin).toHaveBeenCalledTimes(1);
      expect(result).toEqual([
        { ...row1, changedByName: 'Archived Admin' },
        { ...row2, changedByName: null },
      ]);
    });
  });
});
