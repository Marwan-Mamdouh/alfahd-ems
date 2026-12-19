import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Role } from '@alfahd/types';
import { setupTestApp, getAuthHeader } from './test-utils.js';
import { createPgliteTestDb, type PgliteTestDb } from './helpers/pglite-db.js';
import { makeCreateWarehouseDto } from './fakers/index.js';
import { envelopeData } from './utils/supertest.util.js';
import { DRIZZLE, DRIZZLE_POOL } from '../src/database/database.module.js';
import {
  products,
  users,
  warehouseInventory,
  warehouses,
  type User,
} from '../src/database/schema/index.js';
import type { Warehouse } from '../src/modules/warehouses/warehouse.types.js';

describe('Warehouses (e2e, PGLite)', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let harness: PgliteTestDb;

  const WAREHOUSE_1_ID = '11111111-1111-4111-8111-111111111111';
  const WAREHOUSE_2_ID = '22222222-2222-4222-8222-222222222222';
  const WAREHOUSE_INACTIVE_MGR_ID = '44444444-4444-4444-8444-444444444444';
  const WAREHOUSE_UNKNOWN_MGR_ID = '55555555-5555-4555-8555-555555555555';
  const PRODUCT_1_ID = '77777777-7777-4777-8777-777777777777';
  const NON_EXISTENT_ID = '99999999-9999-4999-8999-999999999999';

  const ACTIVE_ADMIN_ID = 'aaaa1111-1111-4111-8111-111111111111';
  const ACTIVE_STAFF_ID = 'bbbb2222-2222-4222-8222-222222222222';
  const ACTIVE_CS_ID = 'cccc3333-3333-4333-8333-333333333333';
  const ACTIVE_TECH_ID = 'dddd4444-4444-4444-8444-444444444444';
  const ON_LEAVE_ADMIN_ID = 'eeee5555-5555-4555-8555-555555555555';
  const INACTIVE_STAFF_ID = 'ffff6666-6666-4666-8666-666666666666';
  const DISABLED_ACTIVE_ADMIN_ID = 'aaaa7777-7777-4777-8777-777777777777';
  const UNKNOWN_USER_ID = '88888888-8888-4888-8888-888888888888';

  const makeUser = (id: string, overrides: Partial<User>): typeof users.$inferInsert => ({
    id,
    name: 'Mock Employee',
    email: `${id}@alfahd.local`,
    passwordHash: 'hash',
    role: Role.ADMIN,
    department: 'MANAGEMENT',
    status: 'ACTIVE',
    isActive: true,
    ...overrides,
  });

  beforeAll(async () => {
    harness = await createPgliteTestDb();

    await harness.db.insert(users).values([
      makeUser(ACTIVE_ADMIN_ID, { name: 'Active Admin', role: Role.ADMIN }),
      makeUser(ACTIVE_STAFF_ID, {
        name: 'Active Staff',
        role: Role.WAREHOUSE_STAFF,
        department: 'WAREHOUSE',
      }),
      makeUser(ACTIVE_CS_ID, {
        name: 'Active CS',
        role: Role.CS,
        department: 'CUSTOMER_SERVICE',
      }),
      makeUser(ACTIVE_TECH_ID, {
        name: 'Active Tech',
        role: Role.TECHNICIAN,
        department: 'TECHNICAL',
      }),
      makeUser(ON_LEAVE_ADMIN_ID, {
        name: 'On Leave Admin',
        role: Role.ADMIN,
        status: 'ON_LEAVE',
      }),
      makeUser(INACTIVE_STAFF_ID, {
        name: 'Inactive Staff',
        role: Role.WAREHOUSE_STAFF,
        status: 'INACTIVE',
        isActive: false,
      }),
      makeUser(DISABLED_ACTIVE_ADMIN_ID, {
        name: 'Disabled Active Admin',
        role: Role.ADMIN,
        status: 'ACTIVE',
        isActive: false,
      }),
    ]);

    await harness.db.insert(warehouses).values([
      {
        id: WAREHOUSE_1_ID,
        name: 'Main Hub',
        address: '123 Nile St, Cairo',
        gpsLat: 30.0444,
        gpsLng: 31.2357,
        geofenceRadiusMeters: 200,
        managerId: null,
        isActive: true,
      },
      {
        id: WAREHOUSE_2_ID,
        name: 'Alexandria Hub',
        address: '45 Corniche, Alex',
        gpsLat: 31.2001,
        gpsLng: 29.9187,
        geofenceRadiusMeters: 150,
        managerId: null,
        isActive: true,
      },
    ]);

    await harness.db.insert(products).values({
      id: PRODUCT_1_ID,
      name: 'Cable',
      sku: 'CBL-E2E-1',
      model: 'M1',
      category: 'Cables',
    });

    await harness.db.insert(warehouseInventory).values({
      warehouseId: WAREHOUSE_2_ID,
      productId: PRODUCT_1_ID,
      quantity: 25,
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
      await request(app.getHttpServer()).get('/warehouses').expect(401);
    });

    it('returns 403 Forbidden when TECHNICIAN attempts to list warehouses', async () => {
      const auth = getAuthHeader(jwtService, Role.TECHNICIAN);
      await request(app.getHttpServer()).get('/warehouses').set(auth).expect(403);
    });

    it('returns 200 OK when WAREHOUSE_STAFF lists warehouses', async () => {
      const auth = getAuthHeader(jwtService, Role.WAREHOUSE_STAFF);
      const res = await request(app.getHttpServer()).get('/warehouses').set(auth).expect(200);

      expect(res.body).toHaveProperty('data');
      expect(res.body.data.items).toHaveLength(2);
    });

    it('returns 200 OK when CS lists warehouses', async () => {
      const auth = getAuthHeader(jwtService, Role.CS);
      const res = await request(app.getHttpServer()).get('/warehouses').set(auth).expect(200);

      expect(res.body).toHaveProperty('data');
      expect(res.body.data.items).toBeDefined();
    });

    it('returns 403 Forbidden when WAREHOUSE_STAFF attempts to create a warehouse', async () => {
      const auth = getAuthHeader(jwtService, Role.WAREHOUSE_STAFF);
      await request(app.getHttpServer())
        .post('/warehouses')
        .set(auth)
        .send({ name: 'Giza Hub', address: 'Pyramids Rd' })
        .expect(403);
    });

    it('returns 403 Forbidden when CS attempts to create a warehouse', async () => {
      const auth = getAuthHeader(jwtService, Role.CS);
      await request(app.getHttpServer())
        .post('/warehouses')
        .set(auth)
        .send({ name: 'Giza Hub', address: 'Pyramids Rd' })
        .expect(403);
    });

    it('allows ADMIN to create a warehouse with 201 Created', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      const payload = makeCreateWarehouseDto({
        name: 'Giza Distribution Center',
        address: '45 Pyramids Rd, Giza',
        latitude: 29.9792,
        longitude: 31.1342,
        geofenceRadiusMeters: 300,
      });

      const res = await request(app.getHttpServer())
        .post('/warehouses')
        .set(auth)
        .send(payload)
        .expect(201);

      const data = envelopeData<Warehouse>(res);
      expect(data).toMatchObject({
        name: 'Giza Distribution Center',
        address: '45 Pyramids Rd, Giza',
        geofenceRadiusMeters: 300,
        isActive: true,
      });
    });

    it('returns 403 Forbidden when non-ADMIN attempts to patch a warehouse', async () => {
      const auth = getAuthHeader(jwtService, Role.WAREHOUSE_STAFF);
      await request(app.getHttpServer())
        .patch(`/warehouses/${WAREHOUSE_1_ID}`)
        .set(auth)
        .send({ name: 'Renamed Hub' })
        .expect(403);
    });

    it('returns 403 Forbidden when non-ADMIN attempts to delete a warehouse', async () => {
      const auth = getAuthHeader(jwtService, Role.WAREHOUSE_STAFF);
      await request(app.getHttpServer())
        .delete(`/warehouses/${WAREHOUSE_1_ID}`)
        .set(auth)
        .expect(403);
    });
  });

  describe('Validation & Edge Cases', () => {
    it('returns 400 Bad Request when creating warehouse with missing fields', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      const res = await request(app.getHttpServer())
        .post('/warehouses')
        .set(auth)
        .send({ name: '' })
        .expect(400);

      expect(res.body).toHaveProperty('message');
    });

    it('returns 400 Bad Request when warehouse ID param is not a valid UUID', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      await request(app.getHttpServer()).get('/warehouses/not-a-valid-uuid').set(auth).expect(400);
    });

    it('returns 409 Conflict when creating a warehouse with existing name', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      const res = await request(app.getHttpServer())
        .post('/warehouses')
        .set(auth)
        .send({
          name: 'Main Hub',
          address: 'Another Street, Cairo',
          latitude: 30.0444,
          longitude: 31.2357,
        })
        .expect(409);

      expect(res.body.message).toContain('already exists');
    });

    it('returns 404 Not Found when requesting non-existent warehouse', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      await request(app.getHttpServer())
        .get(`/warehouses/${NON_EXISTENT_ID}`)
        .set(auth)
        .expect(404);
    });

    it('returns 409 Conflict when deleting a warehouse with active inventory', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      const res = await request(app.getHttpServer())
        .delete(`/warehouses/${WAREHOUSE_2_ID}`)
        .set(auth)
        .expect(409);

      expect(res.body.message).toContain('active inventory');
    });

    it('returns 204 No Content when deleting a warehouse with no active inventory', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      await request(app.getHttpServer())
        .delete(`/warehouses/${WAREHOUSE_1_ID}`)
        .set(auth)
        .expect(204);
    });
  });

  describe('Warehouse Manager Assignment Validation', () => {
    beforeAll(async () => {
      await harness.db.insert(warehouses).values([
        {
          id: WAREHOUSE_INACTIVE_MGR_ID,
          name: 'Legacy Inactive Manager Hub',
          address: 'Legacy Rd 1',
          gpsLat: 30.1,
          gpsLng: 31.2,
          geofenceRadiusMeters: 150,
          managerId: INACTIVE_STAFF_ID,
          isActive: true,
        },
        {
          id: WAREHOUSE_UNKNOWN_MGR_ID,
          name: 'Legacy Unknown Manager Hub',
          address: 'Legacy Rd 2',
          gpsLat: 30.2,
          gpsLng: 31.3,
          geofenceRadiusMeters: 150,
          managerId: UNKNOWN_USER_ID,
          isActive: true,
        },
      ]);
    });

    it('allows ADMIN to create a warehouse with ACTIVE ADMIN or WAREHOUSE_STAFF manager', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);

      const adminRes = await request(app.getHttpServer())
        .post('/warehouses')
        .set(auth)
        .send(
          makeCreateWarehouseDto({
            name: 'Admin Managed Hub',
            managerId: ACTIVE_ADMIN_ID,
          }),
        )
        .expect(201);
      expect(envelopeData<Warehouse>(adminRes).managerId).toBe(ACTIVE_ADMIN_ID);

      const staffRes = await request(app.getHttpServer())
        .post('/warehouses')
        .set(auth)
        .send(
          makeCreateWarehouseDto({
            name: 'Staff Managed Hub',
            managerId: ACTIVE_STAFF_ID,
          }),
        )
        .expect(201);
      expect(envelopeData<Warehouse>(staffRes).managerId).toBe(ACTIVE_STAFF_ID);
    });

    it('allows ADMIN to create a warehouse with null managerId', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);

      const res = await request(app.getHttpServer())
        .post('/warehouses')
        .set(auth)
        .send(
          makeCreateWarehouseDto({
            name: 'Unassigned Hub',
            managerId: null,
          }),
        )
        .expect(201);

      expect(envelopeData<Warehouse>(res).managerId).toBeNull();
    });

    it('rejects ineligible roles (TECHNICIAN, CS) on POST /warehouses with 400', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);

      await request(app.getHttpServer())
        .post('/warehouses')
        .set(auth)
        .send(makeCreateWarehouseDto({ name: 'Tech Manager Hub', managerId: ACTIVE_TECH_ID }))
        .expect(400);

      await request(app.getHttpServer())
        .post('/warehouses')
        .set(auth)
        .send(makeCreateWarehouseDto({ name: 'CS Manager Hub', managerId: ACTIVE_CS_ID }))
        .expect(400);
    });

    it('rejects ON_LEAVE, INACTIVE, or isActive=false managers on POST /warehouses with 409', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);

      await request(app.getHttpServer())
        .post('/warehouses')
        .set(auth)
        .send(makeCreateWarehouseDto({ name: 'Leave Manager Hub', managerId: ON_LEAVE_ADMIN_ID }))
        .expect(409);

      await request(app.getHttpServer())
        .post('/warehouses')
        .set(auth)
        .send(
          makeCreateWarehouseDto({ name: 'Inactive Manager Hub', managerId: INACTIVE_STAFF_ID }),
        )
        .expect(409);

      await request(app.getHttpServer())
        .post('/warehouses')
        .set(auth)
        .send(
          makeCreateWarehouseDto({
            name: 'Disabled Admin Hub',
            managerId: DISABLED_ACTIVE_ADMIN_ID,
          }),
        )
        .expect(409);
    });

    it('rejects non-existent UUID (404) and invalid UUID (400) managerId on POST /warehouses', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);

      await request(app.getHttpServer())
        .post('/warehouses')
        .set(auth)
        .send(makeCreateWarehouseDto({ name: 'Missing Manager Hub', managerId: UNKNOWN_USER_ID }))
        .expect(404);

      await request(app.getHttpServer())
        .post('/warehouses')
        .set(auth)
        .send({ ...makeCreateWarehouseDto({ name: 'Invalid UUID Hub' }), managerId: 'not-a-uuid' })
        .expect(400);
    });

    it('validates new managerId on PATCH /warehouses/:id', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);

      const okAdmin = await request(app.getHttpServer())
        .patch(`/warehouses/${WAREHOUSE_2_ID}`)
        .set(auth)
        .send({ managerId: ACTIVE_ADMIN_ID })
        .expect(200);
      expect(envelopeData<Warehouse>(okAdmin).managerId).toBe(ACTIVE_ADMIN_ID);

      const okStaff = await request(app.getHttpServer())
        .patch(`/warehouses/${WAREHOUSE_2_ID}`)
        .set(auth)
        .send({ managerId: ACTIVE_STAFF_ID })
        .expect(200);
      expect(envelopeData<Warehouse>(okStaff).managerId).toBe(ACTIVE_STAFF_ID);

      await request(app.getHttpServer())
        .patch(`/warehouses/${WAREHOUSE_2_ID}`)
        .set(auth)
        .send({ managerId: ACTIVE_TECH_ID })
        .expect(400);

      await request(app.getHttpServer())
        .patch(`/warehouses/${WAREHOUSE_2_ID}`)
        .set(auth)
        .send({ managerId: ACTIVE_CS_ID })
        .expect(400);

      await request(app.getHttpServer())
        .patch(`/warehouses/${WAREHOUSE_2_ID}`)
        .set(auth)
        .send({ managerId: ON_LEAVE_ADMIN_ID })
        .expect(409);

      await request(app.getHttpServer())
        .patch(`/warehouses/${WAREHOUSE_2_ID}`)
        .set(auth)
        .send({ managerId: INACTIVE_STAFF_ID })
        .expect(409);

      await request(app.getHttpServer())
        .patch(`/warehouses/${WAREHOUSE_2_ID}`)
        .set(auth)
        .send({ managerId: DISABLED_ACTIVE_ADMIN_ID })
        .expect(409);

      await request(app.getHttpServer())
        .patch(`/warehouses/${WAREHOUSE_2_ID}`)
        .set(auth)
        .send({ managerId: UNKNOWN_USER_ID })
        .expect(404);

      await request(app.getHttpServer())
        .patch(`/warehouses/${WAREHOUSE_2_ID}`)
        .set(auth)
        .send({ managerId: 'invalid-uuid' })
        .expect(400);
    });

    it('preserves existing inactive or unknown managerId on unrelated edits', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);

      const resInactive = await request(app.getHttpServer())
        .patch(`/warehouses/${WAREHOUSE_INACTIVE_MGR_ID}`)
        .set(auth)
        .send({ address: 'Updated Legacy Rd 1' })
        .expect(200);
      expect(envelopeData<Warehouse>(resInactive).managerId).toBe(INACTIVE_STAFF_ID);
      expect(envelopeData<Warehouse>(resInactive).address).toBe('Updated Legacy Rd 1');

      const resUnknown = await request(app.getHttpServer())
        .patch(`/warehouses/${WAREHOUSE_UNKNOWN_MGR_ID}`)
        .set(auth)
        .send({ address: 'Updated Legacy Rd 2' })
        .expect(200);
      expect(envelopeData<Warehouse>(resUnknown).managerId).toBe(UNKNOWN_USER_ID);
      expect(envelopeData<Warehouse>(resUnknown).address).toBe('Updated Legacy Rd 2');
    });

    it('preserves existing inactive or unknown managerId when re-submitted unchanged alongside other edits', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);

      const resInactive = await request(app.getHttpServer())
        .patch(`/warehouses/${WAREHOUSE_INACTIVE_MGR_ID}`)
        .set(auth)
        .send({ address: 'Re-submitted Legacy Rd 1', managerId: INACTIVE_STAFF_ID })
        .expect(200);
      expect(envelopeData<Warehouse>(resInactive).managerId).toBe(INACTIVE_STAFF_ID);
      expect(envelopeData<Warehouse>(resInactive).address).toBe('Re-submitted Legacy Rd 1');

      const resUnknown = await request(app.getHttpServer())
        .patch(`/warehouses/${WAREHOUSE_UNKNOWN_MGR_ID}`)
        .set(auth)
        .send({ address: 'Re-submitted Legacy Rd 2', managerId: UNKNOWN_USER_ID })
        .expect(200);
      expect(envelopeData<Warehouse>(resUnknown).managerId).toBe(UNKNOWN_USER_ID);
      expect(envelopeData<Warehouse>(resUnknown).address).toBe('Re-submitted Legacy Rd 2');

      const resUppercase = await request(app.getHttpServer())
        .patch(`/warehouses/${WAREHOUSE_INACTIVE_MGR_ID}`)
        .set(auth)
        .send({
          address: 'Uppercase UUID Legacy Rd',
          managerId: INACTIVE_STAFF_ID.toUpperCase(),
        })
        .expect(200);
      expect(envelopeData<Warehouse>(resUppercase).managerId).toBe(INACTIVE_STAFF_ID);
      expect(envelopeData<Warehouse>(resUppercase).address).toBe('Uppercase UUID Legacy Rd');
    });

    it('allows clearing managerId to null on PATCH /warehouses/:id', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);

      const res = await request(app.getHttpServer())
        .patch(`/warehouses/${WAREHOUSE_INACTIVE_MGR_ID}`)
        .set(auth)
        .send({ managerId: null })
        .expect(200);

      expect(envelopeData<Warehouse>(res).managerId).toBeNull();
    });

    it('keeps warehouse writes ADMIN-only even when supplying an eligible managerId', async () => {
      for (const role of [Role.WAREHOUSE_STAFF, Role.CS, Role.TECHNICIAN]) {
        const auth = getAuthHeader(jwtService, role);

        await request(app.getHttpServer())
          .post('/warehouses')
          .set(auth)
          .send(makeCreateWarehouseDto({ name: `Forbidden ${role}`, managerId: ACTIVE_ADMIN_ID }))
          .expect(403);

        await request(app.getHttpServer())
          .patch(`/warehouses/${WAREHOUSE_2_ID}`)
          .set(auth)
          .send({ managerId: ACTIVE_ADMIN_ID })
          .expect(403);
      }
    });
  });
});
