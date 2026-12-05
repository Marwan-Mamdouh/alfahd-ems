import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Role } from '@alfahd/types';
import { setupTestApp, getAuthHeader, createAuthToken } from './test-utils.js';
import { makeInboundStockDto } from './fakers/index.js';
import { envelopeData } from './utils/supertest.util.js';
import { RepositoryService } from '../src/modules/repository/repository.service.js';
import { validateActiveTechnician } from '../src/modules/repository/repositories/users.repository.js';
import type {
  WarehouseInventory,
  StockMovement,
  NewStockMovement,
  User,
} from '../src/database/schema/index.js';

describe('Inventory (e2e)', () => {
  let app: INestApplication;
  let jwtService: JwtService;

  const WAREHOUSE_A_ID = '11111111-1111-4111-8111-111111111111';
  const WAREHOUSE_B_ID = '22222222-2222-4222-8222-222222222222';
  const PRODUCT_X_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const PRODUCT_ROUTER_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const PRODUCT_INACTIVE_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const TECHNICIAN_ID = '44444444-4444-4444-8444-444444444444';
  const STAFF_USER_ID = '55555555-5555-4555-8555-555555555555';
  const NON_EXISTENT_ID = '99999999-9999-4999-8999-999999999999';

  let stockStore: WarehouseInventory[] = [];
  let movementsStore: StockMovement[] = [];

  const mockRepositoryService = {
    transaction: async (cb: (tx: unknown) => Promise<unknown>) => cb({}),
    warehouses: {
      findById: async (id: string) => {
        if (id === WAREHOUSE_A_ID || id === WAREHOUSE_B_ID) {
          return { id, name: `Warehouse ${id.substring(0, 4)}`, isActive: true };
        }
        return undefined;
      },
      findByIdForUpdate: async (id: string) => {
        if (id === WAREHOUSE_A_ID || id === WAREHOUSE_B_ID) {
          return { id, name: `Warehouse ${id.substring(0, 4)}`, isActive: true };
        }
        return undefined;
      },
    },
    products: {
      findByIdForUpdate: async (id: string) => mockRepositoryService.products.findById(id),
      findById: async (id: string) => {
        if (id === PRODUCT_X_ID) {
          return { id, name: 'Optic Cable', sku: 'OPT-100', category: 'Cables', isActive: true };
        }
        if (id === PRODUCT_ROUTER_ID) {
          return {
            id,
            name: 'Wi-Fi 6 Router',
            sku: 'RTR-WIFI6-01',
            category: 'Routers',
            isSerialized: true,
            isActive: true,
          };
        }
        if (id === PRODUCT_INACTIVE_ID) {
          return {
            id,
            name: 'Archived Cable',
            sku: 'CAB-ARCH-01',
            category: 'Cables',
            isSerialized: false,
            isActive: false,
          };
        }
        return undefined;
      },
    },
    routers: {
      countByProductId: async (productId: string) => (productId === PRODUCT_ROUTER_ID ? 1 : 0),
    },
    users: {
      findById: async (id: string) => {
        if (id === TECHNICIAN_ID) {
          return { id, name: 'Tech 1', role: Role.TECHNICIAN, status: 'ACTIVE', isActive: true };
        }
        return undefined;
      },
      findByIdForUpdate: async (id: string) => {
        if (id === TECHNICIAN_ID) {
          return { id, name: 'Tech 1', role: Role.TECHNICIAN, status: 'ACTIVE', isActive: true };
        }
        return undefined;
      },
      ensureActiveTechnician: async (id: string, _tx?: unknown, action?: string) => {
        const user =
          id === TECHNICIAN_ID
            ? { id, name: 'Tech 1', role: Role.TECHNICIAN, status: 'ACTIVE', isActive: true }
            : null;
        return validateActiveTechnician(user as unknown as User, id, action);
      },
    },
    inventory: {
      getStock: async (warehouseId: string, productId: string) => {
        return stockStore.find((s) => s.warehouseId === warehouseId && s.productId === productId);
      },
      recordMovementInTransaction: async (movement: NewStockMovement, newQuantity: number) => {
        let stock = stockStore.find(
          (s) => s.warehouseId === movement.warehouseId && s.productId === movement.productId,
        );
        if (!stock) {
          stock = {
            id: 'inv-' + Math.random().toString(36).substring(2, 9),
            warehouseId: movement.warehouseId,
            productId: movement.productId,
            quantity: newQuantity,
            updatedAt: new Date(),
          };
          stockStore.push(stock);
        } else {
          stock.quantity = newQuantity;
          stock.updatedAt = new Date();
        }

        const createdMovement: StockMovement = {
          id: 'mov-' + Math.random().toString(36).substring(2, 9),
          warehouseId: movement.warehouseId,
          productId: movement.productId,
          movementType: movement.movementType,
          quantity: movement.quantity,
          technicianId: movement.technicianId ?? null,
          supplierName: movement.supplierName ?? null,
          responsibleUserId: movement.responsibleUserId,
          notes: movement.notes ?? null,
          createdAt: new Date(),
        };
        movementsStore.push(createdMovement);

        return { inventory: stock, movement: createdMovement };
      },
      executeTransferInTransaction: async (
        fromWarehouseId: string,
        toWarehouseId: string,
        productId: string,
        _quantity: number,
        sourceNewQty: number,
        destNewQty: number,
        movementOut: NewStockMovement,
        movementIn: NewStockMovement,
      ) => {
        const source = stockStore.find(
          (s) => s.warehouseId === fromWarehouseId && s.productId === productId,
        )!;
        source.quantity = sourceNewQty;

        let dest = stockStore.find(
          (s) => s.warehouseId === toWarehouseId && s.productId === productId,
        );
        if (!dest) {
          dest = {
            id: 'inv-' + Math.random().toString(36).substring(2, 9),
            warehouseId: toWarehouseId,
            productId,
            quantity: destNewQty,
            updatedAt: new Date(),
          };
          stockStore.push(dest);
        } else {
          dest.quantity = destNewQty;
        }

        const movOut: StockMovement = {
          id: 'mov-' + Math.random().toString(36).substring(2, 9),
          warehouseId: movementOut.warehouseId,
          productId: movementOut.productId,
          movementType: movementOut.movementType,
          quantity: movementOut.quantity,
          technicianId: null,
          supplierName: null,
          responsibleUserId: movementOut.responsibleUserId,
          notes: movementOut.notes ?? null,
          createdAt: new Date(),
        };
        const movIn: StockMovement = {
          id: 'mov-' + Math.random().toString(36).substring(2, 9),
          warehouseId: movementIn.warehouseId,
          productId: movementIn.productId,
          movementType: movementIn.movementType,
          quantity: movementIn.quantity,
          technicianId: null,
          supplierName: null,
          responsibleUserId: movementIn.responsibleUserId,
          notes: movementIn.notes ?? null,
          createdAt: new Date(),
        };
        movementsStore.push(movOut, movIn);

        return { sourceInventory: source, destInventory: dest };
      },
      findManyInventory: async () => {
        return {
          items: stockStore.map((s) => ({
            ...s,
            productName: 'Optic Cable',
            sku: 'OPT-100',
            warehouseName: 'Warehouse 1111',
          })),
          total: stockStore.length,
        };
      },
      findManyMovements: async (query?: { productId?: string }) => {
        const items = query?.productId
          ? movementsStore.filter((m) => m.productId === query.productId)
          : movementsStore;
        return {
          items,
          total: items.length,
        };
      },
      findMovementById: async (id: string) => {
        return movementsStore.find((m) => m.id === id);
      },
    },
  };

  beforeAll(async () => {
    stockStore = [
      {
        id: 'inv-init-1',
        warehouseId: WAREHOUSE_A_ID,
        productId: PRODUCT_X_ID,
        quantity: 100,
        updatedAt: new Date(),
      },
    ];
    movementsStore = [];

    const testApp = await setupTestApp({
      overrideProviders: [
        {
          provide: RepositoryService,
          useValue: mockRepositoryService,
        },
      ],
    });

    app = testApp.app;
    jwtService = testApp.moduleFixture.get<JwtService>(JwtService);
  });

  afterAll(async () => {
    await app?.close();
  });

  describe('Authentication & Authorization (RBAC)', () => {
    it('returns 401 Unauthorized when request lacks JWT token', async () => {
      await request(app.getHttpServer()).get('/inventory').expect(401);
    });

    it('returns 403 Forbidden when TECHNICIAN attempts to query inventory', async () => {
      const auth = getAuthHeader(jwtService, Role.TECHNICIAN);
      await request(app.getHttpServer()).get('/inventory').set(auth).expect(403);
    });

    it('returns 200 OK when CS queries inventory', async () => {
      const auth = getAuthHeader(jwtService, Role.CS);
      const res = await request(app.getHttpServer()).get('/inventory').set(auth).expect(200);

      expect(res.body).toHaveProperty('data');
      expect(res.body.data.items).toBeDefined();
    });

    it('returns 200 OK when WAREHOUSE_STAFF queries warehouse stock', async () => {
      const auth = getAuthHeader(jwtService, Role.WAREHOUSE_STAFF);
      const res = await request(app.getHttpServer())
        .get(`/inventory/warehouses/${WAREHOUSE_A_ID}`)
        .set(auth)
        .expect(200);

      expect(res.body.data.items).toBeDefined();
    });

    it('returns 403 Forbidden when CS attempts inbound stock receipt', async () => {
      const auth = getAuthHeader(jwtService, Role.CS);
      await request(app.getHttpServer())
        .post('/inventory/inbound')
        .set(auth)
        .send({
          warehouseId: WAREHOUSE_A_ID,
          productId: PRODUCT_X_ID,
          quantity: 10,
          supplierName: 'FastOptics',
        })
        .expect(403);
    });

    it('returns 403 Forbidden when WAREHOUSE_STAFF attempts stock adjust', async () => {
      const auth = getAuthHeader(jwtService, Role.WAREHOUSE_STAFF);
      await request(app.getHttpServer())
        .post('/inventory/adjust')
        .set(auth)
        .send({
          warehouseId: WAREHOUSE_A_ID,
          productId: PRODUCT_X_ID,
          newQuantity: 80,
          notes: 'Routine audit discrepancy correction',
        })
        .expect(403);
    });

    it('allows ADMIN to perform stock adjust with 200 OK', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      const res = await request(app.getHttpServer())
        .post('/inventory/adjust')
        .set(auth)
        .send({
          warehouseId: WAREHOUSE_A_ID,
          productId: PRODUCT_X_ID,
          newQuantity: 95,
          notes: 'Annual inventory audit adjustment',
        })
        .expect(200);

      expect(res.body.data.inventory.quantity).toBe(95);
    });
  });

  describe('User Context Injection (@CurrentUser)', () => {
    it('automatically binds authenticated user id as responsibleUserId', async () => {
      const token = createAuthToken(jwtService, {
        role: Role.WAREHOUSE_STAFF,
        userId: STAFF_USER_ID,
      });

      const payload = makeInboundStockDto({
        warehouseId: WAREHOUSE_A_ID,
        productId: PRODUCT_X_ID,
        quantity: 20,
        supplierName: 'Global Telecom Supplies',
      });

      const res = await request(app.getHttpServer())
        .post('/inventory/inbound')
        .set({ Authorization: `Bearer ${token}` })
        .send(payload)
        .expect(201);

      const data = envelopeData<{ movement: StockMovement }>(res);
      expect(data.movement.responsibleUserId).toBe(STAFF_USER_ID);
    });
  });

  describe('Validation & Edge Cases', () => {
    it('returns 400 Bad Request when inbound quantity is zero or negative', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      await request(app.getHttpServer())
        .post('/inventory/inbound')
        .set(auth)
        .send({
          warehouseId: WAREHOUSE_A_ID,
          productId: PRODUCT_X_ID,
          quantity: 0,
          supplierName: 'Test Supplier',
        })
        .expect(400);
    });

    it('returns 404 Not Found when inbound targets non-existent warehouse', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      await request(app.getHttpServer())
        .post('/inventory/inbound')
        .set(auth)
        .send({
          warehouseId: NON_EXISTENT_ID,
          productId: PRODUCT_X_ID,
          quantity: 10,
          supplierName: 'Test Supplier',
        })
        .expect(404);
    });

    it('returns 400 Bad Request when outbound exceeds available stock', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      const res = await request(app.getHttpServer())
        .post('/inventory/outbound')
        .set(auth)
        .send({
          warehouseId: WAREHOUSE_A_ID,
          productId: PRODUCT_X_ID,
          technicianId: TECHNICIAN_ID,
          quantity: 99999,
        })
        .expect(400);

      expect(res.body.message).toContain('Insufficient stock');
    });

    it('returns 400 Bad Request when transfer specifies same source and destination warehouse', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      const res = await request(app.getHttpServer())
        .post('/inventory/transfer')
        .set(auth)
        .send({
          fromWarehouseId: WAREHOUSE_A_ID,
          toWarehouseId: WAREHOUSE_A_ID,
          productId: PRODUCT_X_ID,
          quantity: 5,
        })
        .expect(400);

      expect(res.body.message).toContain('same warehouse');
    });

    it('successfully processes stock transfer between warehouses with 200 OK', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      const res = await request(app.getHttpServer())
        .post('/inventory/transfer')
        .set(auth)
        .send({
          fromWarehouseId: WAREHOUSE_A_ID,
          toWarehouseId: WAREHOUSE_B_ID,
          productId: PRODUCT_X_ID,
          quantity: 15,
        })
        .expect(200);

      expect(res.body.data.destInventory.quantity).toBe(15);
    });
  });

  describe('Protection of Serialized SKUs from Quantity-Only Operations', () => {
    it('returns 400 Bad Request when attempting quantity-only inbound on serialized SKU', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      const res = await request(app.getHttpServer())
        .post('/inventory/inbound')
        .set(auth)
        .send({
          warehouseId: WAREHOUSE_A_ID,
          productId: PRODUCT_ROUTER_ID,
          quantity: 10,
          supplierName: 'Direct Import',
        })
        .expect(400);

      expect(res.body.message).toContain('serialized SKU');
    });

    it('returns 400 Bad Request when attempting quantity-only outbound on serialized SKU', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      const res = await request(app.getHttpServer())
        .post('/inventory/outbound')
        .set(auth)
        .send({
          warehouseId: WAREHOUSE_A_ID,
          productId: PRODUCT_ROUTER_ID,
          technicianId: TECHNICIAN_ID,
          quantity: 1,
        })
        .expect(400);

      expect(res.body.message).toContain('serialized SKU');
    });

    it('returns 400 Bad Request when attempting quantity-only return on serialized SKU', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      const res = await request(app.getHttpServer())
        .post('/inventory/returns')
        .set(auth)
        .send({
          warehouseId: WAREHOUSE_A_ID,
          productId: PRODUCT_ROUTER_ID,
          technicianId: TECHNICIAN_ID,
          quantity: 1,
        })
        .expect(400);

      expect(res.body.message).toContain('serialized SKU');
    });

    it('returns 400 Bad Request when attempting quantity-only transfer on serialized SKU', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      const res = await request(app.getHttpServer())
        .post('/inventory/transfer')
        .set(auth)
        .send({
          fromWarehouseId: WAREHOUSE_A_ID,
          toWarehouseId: WAREHOUSE_B_ID,
          productId: PRODUCT_ROUTER_ID,
          quantity: 2,
        })
        .expect(400);

      expect(res.body.message).toContain('serialized SKU');
    });

    it('returns 400 Bad Request when attempting adjustStock on serialized SKU (prevents zero-stock bypass)', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      const res = await request(app.getHttpServer())
        .post('/inventory/adjust')
        .set(auth)
        .send({
          warehouseId: WAREHOUSE_A_ID,
          productId: PRODUCT_ROUTER_ID,
          newQuantity: 0,
          notes: 'Attempting to zero stock of serialized router',
        })
        .expect(400);

      expect(res.body.message).toContain('serialized SKU');
    });
  });

  describe('Protection of Deactivated Products from Stock-Creating Writes', () => {
    it('returns 400 Bad Request when attempting inbound on a deactivated product', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      await request(app.getHttpServer())
        .post('/inventory/inbound')
        .set(auth)
        .send({
          warehouseId: WAREHOUSE_A_ID,
          productId: PRODUCT_INACTIVE_ID,
          quantity: 10,
          supplierName: 'Test Supplier',
        })
        .expect(400);
    });

    it('returns 400 Bad Request when attempting technician return on a deactivated product', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      await request(app.getHttpServer())
        .post('/inventory/returns')
        .set(auth)
        .send({
          warehouseId: WAREHOUSE_A_ID,
          productId: PRODUCT_INACTIVE_ID,
          technicianId: TECHNICIAN_ID,
          quantity: 2,
        })
        .expect(400);
    });

    it('returns 400 Bad Request when attempting upward adjustStock on a deactivated product', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      await request(app.getHttpServer())
        .post('/inventory/adjust')
        .set(auth)
        .send({
          warehouseId: WAREHOUSE_A_ID,
          productId: PRODUCT_INACTIVE_ID,
          newQuantity: 5,
          notes: 'Attempting to add stock to deactivated product',
        })
        .expect(400);
    });

    it('keeps movement history readable for deactivated products via GET /inventory/movements', async () => {
      movementsStore.push({
        id: 'mov-inactive-hist-1',
        warehouseId: WAREHOUSE_A_ID,
        productId: PRODUCT_INACTIVE_ID,
        movementType: 'INBOUND_SUPPLIER',
        quantity: 12,
        technicianId: null,
        supplierName: 'Legacy Supplier',
        responsibleUserId: STAFF_USER_ID,
        notes: 'Historical movement before deactivation',
        createdAt: new Date(),
      });

      const auth = getAuthHeader(jwtService, Role.WAREHOUSE_STAFF);
      const res = await request(app.getHttpServer())
        .get('/inventory/movements')
        .query({ productId: PRODUCT_INACTIVE_ID })
        .set(auth)
        .expect(200);

      expect(res.body.data.total).toBeGreaterThanOrEqual(1);
      expect(res.body.data.items).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: 'mov-inactive-hist-1',
            productId: PRODUCT_INACTIVE_ID,
          }),
        ]),
      );
    });
  });
});
