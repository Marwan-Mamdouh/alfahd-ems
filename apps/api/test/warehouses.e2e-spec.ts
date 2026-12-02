import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Role } from '@alfahd/types';
import { setupTestApp, getAuthHeader } from './test-utils.js';
import { makeCreateWarehouseDto } from './fakers/index.js';
import { envelopeData } from './utils/supertest.util.js';
import { RepositoryService } from '../src/modules/repository/repository.service.js';
import { validateActiveWarehouseManager } from '../src/modules/repository/repositories/users.repository.js';
import type { User } from '../src/database/schema/index.js';
import type { Warehouse } from '../src/modules/warehouses/warehouse.types.js';

describe('Warehouses (e2e)', () => {
  let app: INestApplication;
  let jwtService: JwtService;

  const WAREHOUSE_1_ID = '11111111-1111-4111-8111-111111111111';
  const WAREHOUSE_2_ID = '22222222-2222-4222-8222-222222222222';
  const WAREHOUSE_INACTIVE_MGR_ID = '44444444-4444-4444-8444-444444444444';
  const WAREHOUSE_UNKNOWN_MGR_ID = '55555555-5555-4555-8555-555555555555';
  const NON_EXISTENT_ID = '99999999-9999-4999-8999-999999999999';

  const ACTIVE_ADMIN_ID = 'aaaa1111-1111-4111-8111-111111111111';
  const ACTIVE_STAFF_ID = 'bbbb2222-2222-4222-8222-222222222222';
  const ACTIVE_CS_ID = 'cccc3333-3333-4333-8333-333333333333';
  const ACTIVE_TECH_ID = 'dddd4444-4444-4444-8444-444444444444';
  const ON_LEAVE_ADMIN_ID = 'eeee5555-5555-4555-8555-555555555555';
  const INACTIVE_STAFF_ID = 'ffff6666-6666-4666-8666-666666666666';
  const DISABLED_ACTIVE_ADMIN_ID = 'aaaa7777-7777-4777-8777-777777777777';
  const UNKNOWN_USER_ID = '88888888-8888-4888-8888-888888888888';

  const makeMockUser = (id: string, overrides: Partial<User>): User => ({
    id,
    name: 'Mock Employee',
    email: `${id}@alfahd.local`,
    passwordHash: 'hash',
    role: Role.ADMIN,
    department: 'MANAGEMENT',
    phone: null,
    nationalId: null,
    hireDate: null,
    profilePhotoKey: null,
    status: 'ACTIVE',
    assignedWarehouseId: null,
    isActive: true,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
    ...overrides,
  });

  let warehouseStore: Warehouse[] = [];
  let usersStore: User[] = [];

  const mockRepositoryService = {
    transaction: async (cb: (tx: unknown) => Promise<unknown>) => cb({}),
    users: {
      ensureActiveWarehouseManager: async (managerId: string) => {
        const user = usersStore.find((u) => u.id === managerId) ?? null;
        return validateActiveWarehouseManager(user, managerId);
      },
    },
    warehouses: {
      findByName: async (name: string) => {
        return warehouseStore.find(
          (w) => w.name.trim().toLowerCase() === name.trim().toLowerCase(),
        );
      },
      findById: async (id: string) => {
        return warehouseStore.find((w) => w.id === id);
      },
      findByIdForUpdate: async (id: string) => {
        return warehouseStore.find((w) => w.id === id);
      },
      findManyWithPagination: async (params: {
        search?: string;
        limit: number;
        offset: number;
      }) => {
        let items = [...warehouseStore];
        if (params.search) {
          const s = params.search.toLowerCase();
          items = items.filter(
            (w) => w.name.toLowerCase().includes(s) || w.address.toLowerCase().includes(s),
          );
        }
        return {
          items: items.slice(params.offset, params.offset + params.limit),
          total: items.length,
        };
      },
      create: async (data: Partial<Warehouse>) => {
        const created: Warehouse = {
          id: randomUUID(),
          name: data.name!,
          address: data.address!,
          latitude: data.latitude ?? 0,
          longitude: data.longitude ?? 0,
          geofenceRadiusMeters: data.geofenceRadiusMeters ?? 150,
          managerId: data.managerId ?? null,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        warehouseStore.push(created);
        return created;
      },
      updateWarehouse: async (id: string, updates: Partial<Warehouse>) => {
        const index = warehouseStore.findIndex((w) => w.id === id);
        if (index === -1) return undefined;
        warehouseStore[index] = {
          ...warehouseStore[index],
          ...updates,
          updatedAt: new Date(),
        };
        return warehouseStore[index];
      },
      canDeleteWarehouse: async (id: string) => {
        if (id === WAREHOUSE_2_ID) {
          return { canDelete: false, reason: 'Warehouse has active inventory' };
        }
        return { canDelete: true };
      },
      softDeactivate: async (id: string) => {
        const index = warehouseStore.findIndex((w) => w.id === id);
        if (index === -1) return undefined;
        warehouseStore[index].isActive = false;
        return warehouseStore[index];
      },
      deleteById: async (id: string) => {
        warehouseStore = warehouseStore.filter((w) => w.id !== id);
      },
    },
    products: {},
    inventory: {},
  };

  beforeAll(async () => {
    usersStore = [
      makeMockUser(ACTIVE_ADMIN_ID, { name: 'Active Admin', role: Role.ADMIN }),
      makeMockUser(ACTIVE_STAFF_ID, {
        name: 'Active Staff',
        role: Role.WAREHOUSE_STAFF,
        department: 'WAREHOUSE',
      }),
      makeMockUser(ACTIVE_CS_ID, {
        name: 'Active CS',
        role: Role.CS,
        department: 'CUSTOMER_SERVICE',
      }),
      makeMockUser(ACTIVE_TECH_ID, {
        name: 'Active Tech',
        role: Role.TECHNICIAN,
        department: 'TECHNICAL',
      }),
      makeMockUser(ON_LEAVE_ADMIN_ID, {
        name: 'On Leave Admin',
        role: Role.ADMIN,
        status: 'ON_LEAVE',
      }),
      makeMockUser(INACTIVE_STAFF_ID, {
        name: 'Inactive Staff',
        role: Role.WAREHOUSE_STAFF,
        status: 'INACTIVE',
        isActive: false,
      }),
      makeMockUser(DISABLED_ACTIVE_ADMIN_ID, {
        name: 'Disabled Active Admin',
        role: Role.ADMIN,
        status: 'ACTIVE',
        isActive: false,
      }),
    ];

    warehouseStore = [
      {
        id: WAREHOUSE_1_ID,
        name: 'Main Hub',
        address: '123 Nile St, Cairo',
        latitude: 30.0444,
        longitude: 31.2357,
        geofenceRadiusMeters: 200,
        managerId: null,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: WAREHOUSE_2_ID,
        name: 'Alexandria Hub',
        address: '45 Corniche, Alex',
        latitude: 31.2001,
        longitude: 29.9187,
        geofenceRadiusMeters: 150,
        managerId: null,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ];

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
    beforeAll(() => {
      warehouseStore.push(
        {
          id: WAREHOUSE_INACTIVE_MGR_ID,
          name: 'Legacy Inactive Manager Hub',
          address: 'Legacy Rd 1',
          latitude: 30.1,
          longitude: 31.2,
          geofenceRadiusMeters: 150,
          managerId: INACTIVE_STAFF_ID,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        {
          id: WAREHOUSE_UNKNOWN_MGR_ID,
          name: 'Legacy Unknown Manager Hub',
          address: 'Legacy Rd 2',
          latitude: 30.2,
          longitude: 31.3,
          geofenceRadiusMeters: 150,
          managerId: UNKNOWN_USER_ID,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      );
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
