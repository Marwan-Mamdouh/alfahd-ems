import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Role, type CustomerStatus } from '@alfahd/types';
import { setupTestApp, getAuthHeader } from './test-utils.js';
import { envelopeData } from './utils/supertest.util.js';
import { RepositoryService } from '../src/modules/repository/repository.service.js';
import type { Customer, NewCustomer } from '../src/database/schema/index.js';
import type {
  QueryCustomersParams,
  UpdateCustomerData,
} from '../src/modules/repository/repositories/customers.repository.js';

describe('Customers (e2e)', () => {
  let app: INestApplication;
  let jwtService: JwtService;

  const NON_EXISTENT_ID = '99999999-9999-4999-8999-999999999999';
  let customerStore: Customer[] = [];

  const mockRepositoryService = {
    transaction: async (cb: (tx: unknown) => Promise<unknown>) => cb({}),
    customers: {
      create: async (data: Omit<NewCustomer, 'id'> & Partial<Pick<NewCustomer, 'id'>>) => {
        const now = new Date('2026-12-19T10:00:00.000Z');
        const created: Customer = {
          id: data.id ?? randomUUID(),
          name: data.name,
          phone: data.phone,
          address: data.address,
          gpsLat: data.gpsLat ?? null,
          gpsLng: data.gpsLng ?? null,
          status: (data.status as CustomerStatus) ?? 'ACTIVE',
          createdAt: now,
          updatedAt: now,
        };
        customerStore.unshift(created);
        return created;
      },
      findById: async (id: string) => {
        return customerStore.find((c) => c.id === id) ?? null;
      },
      updateCustomer: async (id: string, data: UpdateCustomerData) => {
        const idx = customerStore.findIndex((c) => c.id === id);
        if (idx === -1) return undefined;
        const updated: Customer = {
          ...customerStore[idx],
          ...data,
          updatedAt: new Date('2026-12-19T12:00:00.000Z'),
        };
        customerStore[idx] = updated;
        return updated;
      },
      findManyWithPagination: async (params: QueryCustomersParams) => {
        let items = [...customerStore];
        if (params.status) {
          items = items.filter((c) => c.status === params.status);
        }
        if (params.search && params.search.trim().length > 0) {
          const s = params.search.trim().toLowerCase();
          items = items.filter(
            (c) => c.name.toLowerCase().includes(s) || c.phone.toLowerCase().includes(s),
          );
        }
        return {
          items: items.slice(params.offset, params.offset + params.limit),
          total: items.length,
        };
      },
    },
  };

  beforeAll(async () => {
    const setup = await setupTestApp({
      overrideProviders: [{ provide: RepositoryService, useValue: mockRepositoryService }],
    });
    app = setup.app;
    jwtService = setup.moduleFixture.get(JwtService);
  });

  beforeEach(() => {
    customerStore = [];
  });

  afterAll(async () => {
    await app.close();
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
    it('allows ADMIN and CS to create customer stubs', async () => {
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

      const created1 = envelopeData<Customer>(res1);
      expect(created1.name).toBe('Ahmed Hassan');
      expect(created1.status).toBe('ACTIVE');

      const res2 = await request(app.getHttpServer())
        .post('/customers')
        .set(csHeader)
        .send({
          name: 'Mona Ali',
          phone: '+201009876543',
          address: 'Maadi, Cairo',
        })
        .expect(201);

      const created2 = envelopeData<Customer>(res2);
      expect(created2.gpsLat).toBeNull();
      expect(created2.gpsLng).toBeNull();
    });

    it('returns 400 for missing required fields or out-of-range GPS', async () => {
      const csHeader = getAuthHeader(jwtService, Role.CS);

      await request(app.getHttpServer())
        .post('/customers')
        .set(csHeader)
        .send({ name: '', phone: '0100', address: 'Cairo' })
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
    it('allows TECHNICIAN read-only access with pagination and filtering', async () => {
      const csHeader = getAuthHeader(jwtService, Role.CS);
      const techHeader = getAuthHeader(jwtService, Role.TECHNICIAN);

      const c1Res = await request(app.getHttpServer())
        .post('/customers')
        .set(csHeader)
        .send({ name: 'Ahmed One', phone: '01001111111', address: 'Giza' })
        .expect(201);
      const c1 = envelopeData<Customer>(c1Res);

      await request(app.getHttpServer())
        .post('/customers')
        .set(csHeader)
        .send({ name: 'Sara Two', phone: '01002222222', address: 'Alex' })
        .expect(201);

      const listRes = await request(app.getHttpServer())
        .get('/customers?search=Ahmed&page=1&limit=10')
        .set(techHeader)
        .expect(200);
      const listData = envelopeData<{ items: Customer[]; total: number }>(listRes);
      expect(listData.total).toBe(1);
      expect(listData.items[0].id).toBe(c1.id);

      const detailRes = await request(app.getHttpServer())
        .get(`/customers/${c1.id}`)
        .set(techHeader)
        .expect(200);
      expect(envelopeData<Customer>(detailRes).phone).toBe('01001111111');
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
    it('updates profile and soft status without hard delete', async () => {
      const csHeader = getAuthHeader(jwtService, Role.CS);
      const createRes = await request(app.getHttpServer())
        .post('/customers')
        .set(csHeader)
        .send({ name: 'Omar', phone: '01003333333', address: 'Nasr City' })
        .expect(201);
      const created = envelopeData<Customer>(createRes);

      const patchRes = await request(app.getHttpServer())
        .patch(`/customers/${created.id}`)
        .set(csHeader)
        .send({ status: 'SUSPENDED', address: 'Heliopolis' })
        .expect(200);
      const updated = envelopeData<Customer>(patchRes);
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
      expect([404, 405]).toContain(res.status);
    });
  });
});
