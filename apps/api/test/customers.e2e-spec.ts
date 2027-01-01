import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Role, type CustomerDto } from '@alfahd/types';
import { setupTestApp, getAuthHeader } from './test-utils.js';
import { envelopeData } from './utils/supertest.util.js';
import { createPgliteTestDb, type PgliteTestDb } from './helpers/pglite-db.js';
import { DRIZZLE, DRIZZLE_POOL } from '../src/database/database.module.js';

describe('Customers (e2e, PGLite)', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let testDb: PgliteTestDb;

  const NON_EXISTENT_ID = '99999999-9999-4999-8999-999999999999';

  beforeAll(async () => {
    testDb = await createPgliteTestDb();
    const setup = await setupTestApp({
      overrideProviders: [
        { provide: DRIZZLE, useValue: testDb.db },
        { provide: DRIZZLE_POOL, useValue: { end: async () => undefined } },
      ],
    });
    app = setup.app;
    jwtService = setup.moduleFixture.get(JwtService);
  });

  beforeEach(async () => {
    await testDb.reset();
  });

  afterAll(async () => {
    await app.close();
    await testDb.close();
  });

  describe('Authentication & RBAC', () => {
    it('returns 401 without JWT token', async () => {
      await request(app.getHttpServer()).get('/customers').expect(401);
    });

    it('returns 403 for WAREHOUSE_STAFF on GET and POST', async () => {
      const header = getAuthHeader(jwtService, Role.WAREHOUSE_STAFF);
      await request(app.getHttpServer()).get('/customers').set(header).expect(403);
      await request(app.getHttpServer())
        .post('/customers')
        .set(header)
        .send({ name: 'Test', phone: '0100', address: 'Cairo' })
        .expect(403);
    });

    it('returns 403 for TECHNICIAN on POST and PATCH', async () => {
      const header = getAuthHeader(jwtService, Role.TECHNICIAN);
      await request(app.getHttpServer())
        .post('/customers')
        .set(header)
        .send({ name: 'Test', phone: '0100', address: 'Cairo' })
        .expect(403);
      await request(app.getHttpServer())
        .patch(`/customers/${NON_EXISTENT_ID}`)
        .set(header)
        .send({ status: 'INACTIVE' })
        .expect(403);
    });
  });

  describe('POST /customers', () => {
    it('allows ADMIN and CS to create ACTIVE customers with GPS coordinates', async () => {
      const adminHeader = getAuthHeader(jwtService, Role.ADMIN);
      const csHeader = getAuthHeader(jwtService, Role.CS);

      const res1 = await request(app.getHttpServer())
        .post('/customers')
        .set(adminHeader)
        .send({
          name: 'Ahmed Hassan',
          phone: '+201001234567',
          address: '15 Tahrir St, Cairo',
          gpsLat: 30.0444,
          gpsLng: 31.2357,
        })
        .expect(201);

      const created1 = envelopeData<CustomerDto>(res1);
      expect(created1.name).toBe('Ahmed Hassan');
      expect(created1.status).toBe('ACTIVE');

      const res2 = await request(app.getHttpServer())
        .post('/customers')
        .set(csHeader)
        .send({
          name: 'Mona Ali',
          phone: '+201009876543',
          address: 'Maadi, Cairo',
          gpsLat: 29.9602,
          gpsLng: 31.2569,
        })
        .expect(201);

      const created2 = envelopeData<CustomerDto>(res2);
      expect(created2.gpsLat).toBe(29.9602);
      expect(created2.gpsLng).toBe(31.2569);
    });

    it('returns 400 for empty, whitespace-only, or out-of-range GPS values', async () => {
      const csHeader = getAuthHeader(jwtService, Role.CS);

      await request(app.getHttpServer())
        .post('/customers')
        .set(csHeader)
        .send({ name: '', phone: '0100', address: 'Cairo' })
        .expect(400);

      await request(app.getHttpServer())
        .post('/customers')
        .set(csHeader)
        .send({ name: '   ', phone: '0100', address: 'Cairo' })
        .expect(400);

      await request(app.getHttpServer())
        .post('/customers')
        .set(csHeader)
        .send({ name: 'Bad Lat', phone: '0100', address: 'Cairo', gpsLat: 95 })
        .expect(400);

      await request(app.getHttpServer())
        .post('/customers')
        .set(csHeader)
        .send({ name: 'Bad Lng', phone: '0100', address: 'Cairo', gpsLng: -181 })
        .expect(400);
    });
  });

  describe('GET /customers and GET /customers/:id', () => {
    it('allows TECHNICIAN read-only access with pagination and escaped search', async () => {
      const csHeader = getAuthHeader(jwtService, Role.CS);
      const techHeader = getAuthHeader(jwtService, Role.TECHNICIAN);

      const c1Res = await request(app.getHttpServer())
        .post('/customers')
        .set(csHeader)
        .send({
          name: '100% Fiber',
          phone: '01001111111',
          address: 'Giza',
          gpsLat: 30.0609,
          gpsLng: 31.2001,
        })
        .expect(201);
      const c1 = envelopeData<CustomerDto>(c1Res);

      await request(app.getHttpServer())
        .post('/customers')
        .set(csHeader)
        .send({
          name: 'Sara Two',
          phone: '01002222222',
          address: 'Alex',
          gpsLat: 31.2156,
          gpsLng: 29.9461,
        })
        .expect(201);

      const listRes = await request(app.getHttpServer())
        .get('/customers?search=%25&page=1&limit=10')
        .set(techHeader)
        .expect(200);
      const listData = envelopeData<{ items: CustomerDto[]; total: number }>(listRes);
      expect(listData.total).toBe(1);
      expect(listData.items[0].id).toBe(c1.id);

      const detailRes = await request(app.getHttpServer())
        .get(`/customers/${c1.id}`)
        .set(techHeader)
        .expect(200);
      expect(envelopeData<CustomerDto>(detailRes).phone).toBe('01001111111');

      // Multi-page pagination (page > 1)
      const page2Res = await request(app.getHttpServer())
        .get('/customers?page=2&limit=1')
        .set(techHeader)
        .expect(200);
      const page2Data = envelopeData<{ items: CustomerDto[]; total: number }>(page2Res);
      expect(page2Data.total).toBe(2);
      expect(page2Data.items).toHaveLength(1);

      // Status filtering
      await request(app.getHttpServer())
        .patch(`/customers/${c1.id}`)
        .set(csHeader)
        .send({ status: 'SUSPENDED' })
        .expect(200);
      const suspendedRes = await request(app.getHttpServer())
        .get('/customers?status=SUSPENDED')
        .set(techHeader)
        .expect(200);
      const suspendedData = envelopeData<{ items: CustomerDto[]; total: number }>(suspendedRes);
      expect(suspendedData.total).toBe(1);
      expect(suspendedData.items[0].id).toBe(c1.id);
    });

    it('rejects page values exceeding maximum with 400', async () => {
      const adminHeader = getAuthHeader(jwtService, Role.ADMIN);
      await request(app.getHttpServer())
        .get('/customers?page=99999999999&limit=100')
        .set(adminHeader)
        .expect(400);
    });

    it('returns 404 when customer does not exist', async () => {
      const adminHeader = getAuthHeader(jwtService, Role.ADMIN);
      await request(app.getHttpServer())
        .get(`/customers/${NON_EXISTENT_ID}`)
        .set(adminHeader)
        .expect(404);
    });
  });

  describe('PATCH /customers/:id', () => {
    it('updates profile and soft status, rejects whitespace-only name', async () => {
      const csHeader = getAuthHeader(jwtService, Role.CS);
      const createRes = await request(app.getHttpServer())
        .post('/customers')
        .set(csHeader)
        .send({
          name: 'Omar',
          phone: '01003333333',
          address: 'Nasr City',
          gpsLat: 30.0561,
          gpsLng: 31.3301,
        })
        .expect(201);
      const created = envelopeData<CustomerDto>(createRes);

      await request(app.getHttpServer())
        .patch(`/customers/${created.id}`)
        .set(csHeader)
        .send({ name: '   ' })
        .expect(400);

      await request(app.getHttpServer())
        .patch(`/customers/${created.id}`)
        .set(csHeader)
        .send({ name: null })
        .expect(400);

      await request(app.getHttpServer())
        .patch(`/customers/${created.id}`)
        .set(csHeader)
        .send({ status: null })
        .expect(400);

      const patchRes = await request(app.getHttpServer())
        .patch(`/customers/${created.id}`)
        .set(csHeader)
        .send({ status: 'SUSPENDED', address: 'Heliopolis' })
        .expect(200);
      const updated = envelopeData<CustomerDto>(patchRes);
      expect(updated.status).toBe('SUSPENDED');
      expect(updated.address).toBe('Heliopolis');
    });

    it('returns 404 when updating a missing customer', async () => {
      const adminHeader = getAuthHeader(jwtService, Role.ADMIN);
      await request(app.getHttpServer())
        .patch(`/customers/${NON_EXISTENT_ID}`)
        .set(adminHeader)
        .send({ status: 'INACTIVE' })
        .expect(404);
    });
  });

  describe('No hard-delete endpoint', () => {
    it('does not expose DELETE /customers/:id', async () => {
      const adminHeader = getAuthHeader(jwtService, Role.ADMIN);
      const res = await request(app.getHttpServer())
        .delete(`/customers/${NON_EXISTENT_ID}`)
        .set(adminHeader);
      expect(res.status).toBe(404);
    });
  });
});
