import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Role } from '@alfahd/types';
import { setupTestApp, getAuthHeader } from './test-utils.js';
import { createPgliteTestDb, type PgliteTestDb } from './helpers/pglite-db.js';
import { makeCreateProductDto } from './fakers/index.js';
import { envelopeData } from './utils/supertest.util.js';
import { DRIZZLE, DRIZZLE_POOL } from '../src/database/database.module.js';
import {
  products,
  warehouseInventory,
  warehouses,
  type Product,
} from '../src/database/schema/index.js';

describe('Products (e2e, PGLite)', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let harness: PgliteTestDb;

  const PRODUCT_1_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const PRODUCT_2_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const WAREHOUSE_1_ID = '11111111-1111-4111-8111-111111111111';
  const NON_EXISTENT_ID = '99999999-9999-4999-8999-999999999999';

  beforeAll(async () => {
    harness = await createPgliteTestDb();

    await harness.db.insert(warehouses).values({
      id: WAREHOUSE_1_ID,
      name: 'Main Hub',
      address: 'Cairo',
    });

    await harness.db.insert(products).values([
      {
        id: PRODUCT_1_ID,
        name: 'Fiber Router XR-500',
        sku: 'RTR-XR500',
        model: 'XR-500',
        category: 'Routers',
        description: 'Gigabit dual-band wireless router',
        lowStockThreshold: 10,
        isSerialized: false,
        isActive: true,
      },
      {
        id: PRODUCT_2_ID,
        name: 'Cat6 Ethernet Cable 100m',
        sku: 'CBL-CAT6-100',
        model: 'CAT6-100M',
        category: 'Cables',
        description: 'Shielded high-speed ethernet cable roll',
        lowStockThreshold: 5,
        isSerialized: false,
        isActive: true,
      },
    ]);

    await harness.db.insert(warehouseInventory).values({
      warehouseId: WAREHOUSE_1_ID,
      productId: PRODUCT_2_ID,
      quantity: 10,
    });

    const testApp = await setupTestApp({
      overrideProviders: [
        { provide: DRIZZLE, useValue: harness.db },
        { provide: DRIZZLE_POOL, useValue: { end: async () => {} } },
      ],
    });

    app = testApp.app;
    jwtService = testApp.moduleFixture.get<JwtService>(JwtService);
  });

  afterAll(async () => {
    await app?.close();
    await harness?.close();
  });

  describe('Authentication & Authorization (RBAC)', () => {
    it('returns 401 Unauthorized when request lacks JWT token', async () => {
      await request(app.getHttpServer()).get('/products').expect(401);
    });

    it('returns 200 OK when TECHNICIAN reads products list', async () => {
      const auth = getAuthHeader(jwtService, Role.TECHNICIAN);
      const res = await request(app.getHttpServer()).get('/products').set(auth).expect(200);

      expect(res.body).toHaveProperty('data');
      expect(res.body.data.items).toBeDefined();
    });

    it('returns 200 OK when CS reads product details by ID', async () => {
      const auth = getAuthHeader(jwtService, Role.CS);
      const res = await request(app.getHttpServer())
        .get(`/products/${PRODUCT_1_ID}`)
        .set(auth)
        .expect(200);

      expect(res.body.data).toMatchObject({
        id: PRODUCT_1_ID,
        sku: 'RTR-XR500',
      });
    });

    it('returns 403 Forbidden when CS attempts to create a product', async () => {
      const auth = getAuthHeader(jwtService, Role.CS);
      await request(app.getHttpServer())
        .post('/products')
        .set(auth)
        .send({
          name: 'Optical Receiver',
          sku: 'OPT-RCV-01',
          model: 'RCV-01',
          category: 'Optics',
        })
        .expect(403);
    });

    it('returns 403 Forbidden when TECHNICIAN attempts to create a product', async () => {
      const auth = getAuthHeader(jwtService, Role.TECHNICIAN);
      await request(app.getHttpServer())
        .post('/products')
        .set(auth)
        .send({
          name: 'Optical Receiver',
          sku: 'OPT-RCV-01',
          model: 'RCV-01',
          category: 'Optics',
        })
        .expect(403);
    });

    it('allows WAREHOUSE_STAFF to create a product with 201 Created', async () => {
      const auth = getAuthHeader(jwtService, Role.WAREHOUSE_STAFF);
      const payload = makeCreateProductDto({
        name: 'SFP+ Transceiver 10G',
        sku: 'SFP-10G-SR',
        model: '10G-SR',
        category: 'Optics',
        description: '10G Multimode SFP+ Module',
        lowStockThreshold: 15,
      });

      const res = await request(app.getHttpServer())
        .post('/products')
        .set(auth)
        .send(payload)
        .expect(201);

      const data = envelopeData<Product>(res);
      expect(data).toMatchObject({
        name: 'SFP+ Transceiver 10G',
        sku: 'SFP-10G-SR',
        lowStockThreshold: 15,
      });
    });

    it('allows WAREHOUSE_STAFF to patch a product', async () => {
      const auth = getAuthHeader(jwtService, Role.WAREHOUSE_STAFF);
      const res = await request(app.getHttpServer())
        .patch(`/products/${PRODUCT_1_ID}`)
        .set(auth)
        .send({
          name: 'Fiber Router XR-500 v2',
        })
        .expect(200);

      expect(res.body.data.name).toBe('Fiber Router XR-500 v2');
    });

    it('returns 403 Forbidden when WAREHOUSE_STAFF attempts to delete a product', async () => {
      const auth = getAuthHeader(jwtService, Role.WAREHOUSE_STAFF);
      await request(app.getHttpServer()).delete(`/products/${PRODUCT_1_ID}`).set(auth).expect(403);
    });

    it('allows ADMIN to delete (soft-deactivate) a product', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      await request(app.getHttpServer()).delete(`/products/${PRODUCT_1_ID}`).set(auth).expect(204);
      const [prod] = await harness.db.select().from(products).where(eq(products.id, PRODUCT_1_ID));
      expect(prod).toBeDefined();
      expect(prod?.isActive).toBe(false);
    });
  });

  describe('Validation & Edge Cases', () => {
    it('returns 400 Bad Request when creating product with missing required fields', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      const res = await request(app.getHttpServer())
        .post('/products')
        .set(auth)
        .send({ name: 'Incomplete' })
        .expect(400);

      expect(res.body).toHaveProperty('message');
    });

    it('returns 400 Bad Request when product ID is not a valid UUID', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      await request(app.getHttpServer()).get('/products/not-a-valid-uuid').set(auth).expect(400);
    });

    it('returns 409 Conflict when creating a product with duplicate SKU', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      const res = await request(app.getHttpServer())
        .post('/products')
        .set(auth)
        .send({
          name: 'Duplicate SKU Item',
          sku: 'CBL-CAT6-100',
          model: 'M-1',
          category: 'Cables',
        })
        .expect(409);

      expect(res.body.message).toContain('already exists');
    });

    it('returns 404 Not Found when requesting non-existent product', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      await request(app.getHttpServer()).get(`/products/${NON_EXISTENT_ID}`).set(auth).expect(404);
    });

    it('returns 409 Conflict when deleting a product that has active stock', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      const res = await request(app.getHttpServer())
        .delete(`/products/${PRODUCT_2_ID}`)
        .set(auth)
        .expect(409);

      expect(res.body.message).toContain('active inventory');
    });
  });

  describe('POST /products/:id/reactivate', () => {
    it('returns 401 Unauthorized when request lacks JWT token', async () => {
      await request(app.getHttpServer()).post(`/products/${PRODUCT_1_ID}/reactivate`).expect(401);
    });

    it.each([Role.WAREHOUSE_STAFF, Role.CS, Role.TECHNICIAN])(
      'returns 403 Forbidden for non-ADMIN role %s',
      async (role) => {
        const auth = getAuthHeader(jwtService, role);
        await request(app.getHttpServer())
          .post(`/products/${PRODUCT_1_ID}/reactivate`)
          .set(auth)
          .expect(403);
      },
    );

    it('returns 400 Bad Request when product ID is not a valid UUID', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      await request(app.getHttpServer())
        .post('/products/not-a-valid-uuid/reactivate')
        .set(auth)
        .expect(400);
    });

    it('returns 404 Not Found when reactivating a non-existent product', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      await request(app.getHttpServer())
        .post(`/products/${NON_EXISTENT_ID}/reactivate`)
        .set(auth)
        .expect(404);
    });

    it('reactivates an inactive product for ADMIN with 204 empty body and preserves id/sku and updatedAt on repeat', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      const [target] = await harness.db
        .update(products)
        .set({ isActive: false })
        .where(eq(products.id, PRODUCT_1_ID))
        .returning();
      const originalSku = target.sku;

      const firstRes = await request(app.getHttpServer())
        .post(`/products/${PRODUCT_1_ID}/reactivate`)
        .set(auth)
        .expect(204);

      const [reactivated] = await harness.db
        .select()
        .from(products)
        .where(eq(products.id, PRODUCT_1_ID));
      expect(firstRes.text).toBe('');
      expect(reactivated.id).toBe(PRODUCT_1_ID);
      expect(reactivated.sku).toBe(originalSku);
      expect(reactivated.isActive).toBe(true);

      const updatedAtAfterReactivate = reactivated.updatedAt.getTime();

      const repeatRes = await request(app.getHttpServer())
        .post(`/products/${PRODUCT_1_ID}/reactivate`)
        .set(auth)
        .expect(204);

      const [afterRepeat] = await harness.db
        .select()
        .from(products)
        .where(eq(products.id, PRODUCT_1_ID));
      expect(repeatRes.text).toBe('');
      expect(afterRepeat.isActive).toBe(true);
      expect(afterRepeat.updatedAt.getTime()).toBe(updatedAtAfterReactivate);
    });
  });
});
