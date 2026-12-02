import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Role, type EmployeeLookupDto, type EmployeeLookupQueryDto } from '@alfahd/types';
import { setupTestApp, getAuthHeader } from './test-utils.js';
import { envelopeData } from './utils/supertest.util.js';
import { UsersService } from '../src/users/users.service.js';
import type { User } from '../src/database/schema/index.js';

describe('Employee Lookup (e2e)', () => {
  let app: INestApplication;
  let jwtService: JwtService;

  const WAREHOUSE_A = '11111111-1111-4111-8111-111111111111';
  const WAREHOUSE_B = '22222222-2222-4222-8222-222222222222';

  const makePiiUser = (overrides: Partial<User>): User => ({
    id: 'aaaa1111-1111-4111-8111-111111111111',
    name: 'Default User',
    email: 'secret-email@alfahd.local',
    passwordHash: '$argon2id$v=19$m=65536,t=3,p=1$secretHash',
    role: Role.TECHNICIAN,
    department: 'TECHNICAL',
    phone: '+201099999999',
    nationalId: '29001011234567',
    hireDate: '2025-05-01',
    profilePhotoKey: 'employees/photos/secret-photo.jpg',
    status: 'ACTIVE',
    assignedWarehouseId: WAREHOUSE_A,
    isActive: true,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
    ...overrides,
  });

  const usersStore: User[] = [
    makePiiUser({
      id: 'aaaa1111-1111-4111-8111-111111111111',
      name: 'Amira Admin',
      email: 'amira.admin@alfahd.local',
      role: Role.ADMIN,
      department: 'MANAGEMENT',
      phone: '+201011111111',
      nationalId: '28801011234561',
      status: 'ACTIVE',
      assignedWarehouseId: null,
    }),
    makePiiUser({
      id: 'bbbb2222-2222-4222-8222-222222222222',
      name: 'Basel Warehouse',
      email: 'basel.staff@alfahd.local',
      role: Role.WAREHOUSE_STAFF,
      department: 'WAREHOUSE',
      phone: '+201022222222',
      nationalId: '29101011234562',
      status: 'ACTIVE',
      assignedWarehouseId: WAREHOUSE_A,
    }),
    makePiiUser({
      id: 'cccc3333-3333-4333-8333-333333333333',
      name: 'Camelia Support',
      email: 'camelia.cs@alfahd.local',
      role: Role.CS,
      department: 'CUSTOMER_SERVICE',
      phone: '+201033333333',
      nationalId: '29201011234563',
      status: 'ACTIVE',
      assignedWarehouseId: null,
    }),
    makePiiUser({
      id: 'dddd4444-4444-4444-8444-444444444444',
      name: 'Dalia Tech Active',
      email: 'dalia.tech@alfahd.local',
      role: Role.TECHNICIAN,
      department: 'TECHNICAL',
      phone: '+201044444444',
      nationalId: '29301011234564',
      status: 'ACTIVE',
      assignedWarehouseId: WAREHOUSE_A,
    }),
    makePiiUser({
      id: 'eeee5555-5555-4555-8555-555555555555',
      name: 'Emad Tech Leave',
      email: 'emad.tech@alfahd.local',
      role: Role.TECHNICIAN,
      department: 'TECHNICAL',
      phone: '+201055555555',
      nationalId: '29401011234565',
      status: 'ON_LEAVE',
      assignedWarehouseId: WAREHOUSE_B,
      isActive: true,
    }),
    makePiiUser({
      id: 'ffff6666-6666-4666-8666-666666666666',
      name: 'Fady Tech Inactive',
      email: 'fady.tech@alfahd.local',
      role: Role.TECHNICIAN,
      department: 'TECHNICAL',
      phone: '+201066666666',
      nationalId: '29501011234566',
      status: 'INACTIVE',
      assignedWarehouseId: WAREHOUSE_B,
      isActive: false,
    }),
  ];

  const usersServiceStub: Partial<UsersService> = {
    findEmployeesForLookup: async (query: EmployeeLookupQueryDto): Promise<User[]> => {
      const targetWarehouseId = query.warehouseId ?? query.warehouse_id;
      const trimmedQ = query.q?.trim().toLowerCase();
      const limit = query.limit && query.limit > 0 ? Math.min(query.limit, 100) : 50;

      return usersStore
        .filter((user) => {
          if (query.role && user.role !== query.role) return false;
          if (targetWarehouseId && user.assignedWarehouseId !== targetWarehouseId) return false;
          if (query.status && user.status !== query.status) return false;
          if (trimmedQ && !user.name.toLowerCase().includes(trimmedQ)) return false;
          return true;
        })
        .sort((a, b) => a.name.localeCompare(b.name))
        .slice(0, limit);
    },
  };

  beforeAll(async () => {
    const testApp = await setupTestApp({
      overrideProviders: [
        {
          provide: UsersService,
          useValue: usersServiceStub,
        },
      ],
    });
    app = testApp.app;
    jwtService = testApp.moduleFixture.get<JwtService>(JwtService);
  });

  afterAll(async () => {
    await app?.close();
  });

  describe('RBAC & Authorization', () => {
    it('returns 401 Unauthorized when unauthenticated', async () => {
      await request(app.getHttpServer()).get('/employees/lookup').expect(401);
    });

    it('returns 200 OK for ADMIN and WAREHOUSE_STAFF querying all roles and statuses', async () => {
      for (const role of [Role.ADMIN, Role.WAREHOUSE_STAFF]) {
        const auth = getAuthHeader(jwtService, role);
        const res = await request(app.getHttpServer())
          .get('/employees/lookup')
          .set(auth)
          .expect(200);
        const items = envelopeData<EmployeeLookupDto[]>(res);
        expect(items).toHaveLength(6);
      }
    });

    it('returns 403 Forbidden for CS and TECHNICIAN', async () => {
      for (const role of [Role.CS, Role.TECHNICIAN]) {
        const auth = getAuthHeader(jwtService, role);
        await request(app.getHttpServer()).get('/employees/lookup').set(auth).expect(403);
      }
    });

    it('keeps GET /employees HR list restricted strictly to ADMIN (403 for WAREHOUSE_STAFF)', async () => {
      const auth = getAuthHeader(jwtService, Role.WAREHOUSE_STAFF);
      await request(app.getHttpServer()).get('/employees').set(auth).expect(403);
    });
  });

  describe('PII Minimization & Eligibility', () => {
    it('projects only approved minimal fields and omits all PII fields', async () => {
      const auth = getAuthHeader(jwtService, Role.WAREHOUSE_STAFF);
      const res = await request(app.getHttpServer()).get('/employees/lookup').set(auth).expect(200);
      const items = envelopeData<EmployeeLookupDto[]>(res);

      for (const item of items) {
        expect(Object.keys(item).sort()).toEqual(
          ['assignedWarehouseId', 'id', 'isEligible', 'name', 'role', 'status'].sort(),
        );
        const raw = item as unknown as Record<string, unknown>;
        expect(raw.email).toBeUndefined();
        expect(raw.phone).toBeUndefined();
        expect(raw.nationalId).toBeUndefined();
        expect(raw.hireDate).toBeUndefined();
        expect(raw.department).toBeUndefined();
        expect(raw.profilePhotoKey).toBeUndefined();
        expect(raw.photoUrl).toBeUndefined();
        expect(raw.passwordHash).toBeUndefined();
      }
    });

    it('sets isEligible=true ONLY for ACTIVE TECHNICIAN and false for all other roles/statuses', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      const res = await request(app.getHttpServer()).get('/employees/lookup').set(auth).expect(200);
      const items = envelopeData<EmployeeLookupDto[]>(res);

      const byName = new Map(items.map((item) => [item.name, item]));
      expect(byName.get('Dalia Tech Active')?.isEligible).toBe(true);
      expect(byName.get('Amira Admin')?.isEligible).toBe(false);
      expect(byName.get('Basel Warehouse')?.isEligible).toBe(false);
      expect(byName.get('Camelia Support')?.isEligible).toBe(false);
      expect(byName.get('Emad Tech Leave')?.isEligible).toBe(false);
      expect(byName.get('Fady Tech Inactive')?.isEligible).toBe(false);
    });
  });

  describe('Filtering, Search & Validation', () => {
    it('filters by role, status, warehouseId, legacy warehouse_id, and bounded limit', async () => {
      const auth = getAuthHeader(jwtService, Role.WAREHOUSE_STAFF);

      const techActiveRes = await request(app.getHttpServer())
        .get('/employees/lookup')
        .query({ role: Role.TECHNICIAN, status: 'ACTIVE' })
        .set(auth)
        .expect(200);
      const techActive = envelopeData<EmployeeLookupDto[]>(techActiveRes);
      expect(techActive).toHaveLength(1);
      expect(techActive[0].name).toBe('Dalia Tech Active');

      const whBRes = await request(app.getHttpServer())
        .get('/employees/lookup')
        .query({ warehouseId: WAREHOUSE_B })
        .set(auth)
        .expect(200);
      expect(envelopeData<EmployeeLookupDto[]>(whBRes)).toHaveLength(2);

      const legacyWhARes = await request(app.getHttpServer())
        .get('/employees/lookup')
        .query({ warehouse_id: WAREHOUSE_A })
        .set(auth)
        .expect(200);
      expect(envelopeData<EmployeeLookupDto[]>(legacyWhARes)).toHaveLength(2);

      const limitedRes = await request(app.getHttpServer())
        .get('/employees/lookup')
        .query({ limit: 2 })
        .set(auth)
        .expect(200);
      const limited = envelopeData<EmployeeLookupDto[]>(limitedRes);
      expect(limited).toHaveLength(2);
      expect(limited.map((i) => i.name)).toEqual(['Amira Admin', 'Basel Warehouse']);
    });

    it('matches q against name only and does not match email or phone PII', async () => {
      const auth = getAuthHeader(jwtService, Role.WAREHOUSE_STAFF);

      const nameRes = await request(app.getHttpServer())
        .get('/employees/lookup')
        .query({ q: 'Basel' })
        .set(auth)
        .expect(200);
      expect(envelopeData<EmployeeLookupDto[]>(nameRes)).toHaveLength(1);

      const emailRes = await request(app.getHttpServer())
        .get('/employees/lookup')
        .query({ q: 'basel.staff@alfahd.local' })
        .set(auth)
        .expect(200);
      expect(envelopeData<EmployeeLookupDto[]>(emailRes)).toHaveLength(0);

      const phoneRes = await request(app.getHttpServer())
        .get('/employees/lookup')
        .query({ q: '+201022222222' })
        .set(auth)
        .expect(200);
      expect(envelopeData<EmployeeLookupDto[]>(phoneRes)).toHaveLength(0);
    });

    it('rejects out-of-bounds limit and invalid enum/UUID query parameters with 400', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);

      await request(app.getHttpServer())
        .get('/employees/lookup')
        .query({ limit: 0 })
        .set(auth)
        .expect(400);

      await request(app.getHttpServer())
        .get('/employees/lookup')
        .query({ limit: 101 })
        .set(auth)
        .expect(400);

      await request(app.getHttpServer())
        .get('/employees/lookup')
        .query({ role: 'SUPERADMIN' })
        .set(auth)
        .expect(400);

      await request(app.getHttpServer())
        .get('/employees/lookup')
        .query({ status: 'TERMINATED' })
        .set(auth)
        .expect(400);

      await request(app.getHttpServer())
        .get('/employees/lookup')
        .query({ warehouseId: 'not-a-uuid' })
        .set(auth)
        .expect(400);
    });
  });
});
