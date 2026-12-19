import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Role } from '@alfahd/types';
import { DRIZZLE, DRIZZLE_POOL, type Db } from '../src/database/database.module.js';
import * as schema from '../src/database/schema/index.js';
import type { StockMovement } from '../src/database/schema/index.js';
import { createPgliteTestDb, type PgliteTestDb } from './helpers/pglite-db.js';
import { setupTestApp, getAuthHeader, createAuthToken } from './test-utils.js';
import { makeInboundStockDto } from './fakers/index.js';
import { envelopeData } from './utils/supertest.util.js';

describe('Inventory (e2e)', () => {
  let harness: PgliteTestDb;
  let db: Db;
  let app: INestApplication;
  let jwtService: JwtService;

  const WAREHOUSE_A_ID = '11111111-1111-4111-8111-111111111111';
  const WAREHOUSE_B_ID = '22222222-2222-4222-8222-222222222222';
  const PRODUCT_X_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const PRODUCT_ROUTER_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const PRODUCT_INACTIVE_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const TECHNICIAN_ID = '44444444-4444-4444-8444-444444444444';
  const STAFF_USER_ID = '55555555-5555-4555-8555-555555555555';
  const ADMIN_USER_ID = '11111111-1111-4111-8111-111111111111';
  const INACTIVE_STAFF_ID = '66666666-6666-4666-8666-666666666666';
  const INACTIVE_TECH_ID = '77777777-7777-4777-8777-777777777777';
  const BLANK_NAME_USER_ID = '88888888-8888-4888-8888-888888888888';
  const NON_EXISTENT_ID = '99999999-9999-4999-8999-999999999999';

  beforeAll(async () => {
    harness = await createPgliteTestDb();

    const testApp = await setupTestApp({
      overrideProviders: [
        { provide: DRIZZLE, useValue: harness.db },
        { provide: DRIZZLE_POOL, useValue: { end: async () => {} } },
      ],
    });

    app = testApp.app;
    jwtService = testApp.moduleFixture.get<JwtService>(JwtService);
    db = testApp.moduleFixture.get<Db>(DRIZZLE);

    await db.insert(schema.warehouses).values([
      {
        id: WAREHOUSE_A_ID,
        name: 'Warehouse 1111',
        address: 'Cairo',
        gpsLat: 30.0444,
        gpsLng: 31.2357,
        isActive: true,
      },
      {
        id: WAREHOUSE_B_ID,
        name: 'Warehouse 2222',
        address: 'Alexandria',
        gpsLat: 31.2001,
        gpsLng: 29.9187,
        isActive: true,
      },
    ]);

    await db.insert(schema.users).values([
      {
        id: ADMIN_USER_ID,
        name: 'Admin User',
        email: 'admin@fahdgroup.com',
        passwordHash: 'hash',
        role: Role.ADMIN,
        status: 'ACTIVE',
        isActive: true,
      },
      {
        id: TECHNICIAN_ID,
        name: 'Tech 1',
        email: 'tech1@fahdgroup.com',
        passwordHash: 'hash',
        role: Role.TECHNICIAN,
        status: 'ACTIVE',
        assignedWarehouseId: WAREHOUSE_A_ID,
        isActive: true,
      },
      {
        id: STAFF_USER_ID,
        name: 'Active Staff',
        email: 'staff@fahdgroup.com',
        passwordHash: 'hash',
        role: Role.WAREHOUSE_STAFF,
        status: 'ACTIVE',
        isActive: true,
      },
      {
        id: INACTIVE_STAFF_ID,
        name: 'Former Warehouse Staff',
        email: 'former.staff@fahdgroup.com',
        passwordHash: 'hash',
        role: Role.WAREHOUSE_STAFF,
        status: 'INACTIVE',
        isActive: false,
      },
      {
        id: INACTIVE_TECH_ID,
        name: 'Former Field Tech',
        email: 'former.tech@fahdgroup.com',
        passwordHash: 'hash',
        role: Role.TECHNICIAN,
        status: 'INACTIVE',
        assignedWarehouseId: WAREHOUSE_A_ID,
        isActive: false,
      },
      {
        id: BLANK_NAME_USER_ID,
        name: '   ',
        email: 'blank@fahdgroup.com',
        passwordHash: 'hash',
        role: Role.ADMIN,
        status: 'INACTIVE',
        isActive: false,
      },
    ]);

    await db.insert(schema.products).values([
      {
        id: PRODUCT_X_ID,
        name: 'Optic Cable',
        sku: 'OPT-100',
        model: 'Standard',
        category: 'Cables',
        lowStockThreshold: 10,
        isSerialized: false,
        isActive: true,
      },
      {
        id: PRODUCT_ROUTER_ID,
        name: 'Wi-Fi 6 Router',
        sku: 'RTR-WIFI6-01',
        model: 'AX3000',
        category: 'Routers',
        lowStockThreshold: 5,
        isSerialized: true,
        isActive: true,
      },
      {
        id: PRODUCT_INACTIVE_ID,
        name: 'Archived Cable',
        sku: 'CAB-ARCH-01',
        model: 'Legacy',
        category: 'Cables',
        lowStockThreshold: 5,
        isSerialized: false,
        isActive: false,
      },
    ]);

    await db.insert(schema.warehouseInventory).values({
      warehouseId: WAREHOUSE_A_ID,
      productId: PRODUCT_X_ID,
      quantity: 100,
    });
  }, 30_000);

  afterAll(async () => {
    await app?.close();
    await harness?.close();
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

    it('overrides client-supplied responsibleUserId with the authenticated JWT user', async () => {
      const token = createAuthToken(jwtService, {
        role: Role.WAREHOUSE_STAFF,
        userId: STAFF_USER_ID,
      });

      const res = await request(app.getHttpServer())
        .post('/inventory/inbound')
        .set({ Authorization: `Bearer ${token}` })
        .send({
          warehouseId: WAREHOUSE_A_ID,
          productId: PRODUCT_X_ID,
          quantity: 5,
          supplierName: 'Global Telecom Supplies',
          responsibleUserId: TECHNICIAN_ID,
        })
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

    it('returns 400 Bad Request when attempting adjustStock on serialized SKU', async () => {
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
      const INACTIVE_HIST_ID = '14141414-1414-4141-8141-141414141414';
      await db.insert(schema.stockMovements).values({
        id: INACTIVE_HIST_ID,
        warehouseId: WAREHOUSE_A_ID,
        productId: PRODUCT_INACTIVE_ID,
        movementType: 'INBOUND_SUPPLIER',
        quantity: 12,
        technicianId: null,
        supplierName: 'Legacy Supplier',
        responsibleUserId: STAFF_USER_ID,
        notes: 'Historical movement before deactivation',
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
            id: INACTIVE_HIST_ID,
            productId: PRODUCT_INACTIVE_ID,
            responsibleUserName: 'Active Staff',
          }),
        ]),
      );
    });
  });

  describe('Movement History & Detail Name Resolution and RBAC', () => {
    const INACTIVE_MOVEMENT_ID = '12121212-1212-4121-8121-121212121212';
    const BLANK_NAME_MOVEMENT_ID = '13131313-1313-4131-8131-131313131313';

    it('resolves inactive employee names on GET /inventory/movements and GET /inventory/movements/:id with null fallback for blank names', async () => {
      await db.insert(schema.stockMovements).values([
        {
          id: INACTIVE_MOVEMENT_ID,
          warehouseId: WAREHOUSE_A_ID,
          productId: PRODUCT_X_ID,
          movementType: 'OUTBOUND_TECHNICIAN',
          quantity: 3,
          technicianId: INACTIVE_TECH_ID,
          supplierName: null,
          responsibleUserId: INACTIVE_STAFF_ID,
          notes: 'Issued by former staff to former tech',
        },
        {
          id: BLANK_NAME_MOVEMENT_ID,
          warehouseId: WAREHOUSE_A_ID,
          productId: PRODUCT_X_ID,
          movementType: 'ADJUSTMENT',
          quantity: -1,
          technicianId: null,
          supplierName: null,
          responsibleUserId: BLANK_NAME_USER_ID,
          notes: 'Blank actor name record',
        },
      ]);

      const staffAuth = getAuthHeader(jwtService, Role.WAREHOUSE_STAFF);
      const listRes = await request(app.getHttpServer())
        .get('/inventory/movements')
        .set(staffAuth)
        .expect(200);

      expect(listRes.body.data.items).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: INACTIVE_MOVEMENT_ID,
            responsibleUserName: 'Former Warehouse Staff',
            technicianName: 'Former Field Tech',
            product: expect.objectContaining({ id: PRODUCT_X_ID, name: 'Optic Cable' }),
            warehouse: expect.objectContaining({ id: WAREHOUSE_A_ID }),
          }),
          expect.objectContaining({
            id: BLANK_NAME_MOVEMENT_ID,
            responsibleUserName: null,
            technicianName: null,
          }),
        ]),
      );

      const adminAuth = getAuthHeader(jwtService, Role.ADMIN);
      const detailRes = await request(app.getHttpServer())
        .get(`/inventory/movements/${INACTIVE_MOVEMENT_ID}`)
        .set(adminAuth)
        .expect(200);

      expect(detailRes.body.data).toEqual(
        expect.objectContaining({
          id: INACTIVE_MOVEMENT_ID,
          responsibleUserName: 'Former Warehouse Staff',
          technicianName: 'Former Field Tech',
        }),
      );
    });

    it('denies CS and TECHNICIAN access to GET /inventory/movements and GET /inventory/movements/:id with 403', async () => {
      const csAuth = getAuthHeader(jwtService, Role.CS);
      const techAuth = getAuthHeader(jwtService, Role.TECHNICIAN);

      await request(app.getHttpServer()).get('/inventory/movements').set(csAuth).expect(403);
      await request(app.getHttpServer()).get('/inventory/movements').set(techAuth).expect(403);
      await request(app.getHttpServer())
        .get(`/inventory/movements/${INACTIVE_MOVEMENT_ID}`)
        .set(csAuth)
        .expect(403);
      await request(app.getHttpServer())
        .get(`/inventory/movements/${INACTIVE_MOVEMENT_ID}`)
        .set(techAuth)
        .expect(403);
    });
  });
});
