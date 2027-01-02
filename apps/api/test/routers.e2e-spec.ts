import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { getQueueToken } from '@nestjs/bullmq';
import request from 'supertest';
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import ExcelJS from 'exceljs';
import { and, eq } from 'drizzle-orm';
import {
  Role,
  type RouterDto,
  type RouterAssignmentDto,
  type RouterConditionHistoryDto,
  type RouterStatusHistoryDto,
} from '@alfahd/types';
import { setupTestApp, getAuthHeader } from './test-utils.js';
import { createPgliteTestDb, type PgliteTestDb } from './helpers/pglite-db.js';
import {
  makeCreateRouterDto,
  makeAssignRouterDto,
  makeUpdateRouterConditionDto,
  makeTransitionRouterDto,
} from './fakers/index.js';
import { envelopeData } from './utils/supertest.util.js';
import { StorageService } from '../src/storage/storage.interface.js';
import { FakeStorageService } from '../src/storage/fake-storage.service.js';
import { AttendanceReportService } from '../src/attendance/attendance-report.service.js';
import { ReportsWorker } from '../src/jobs/reports.worker.js';
import { RouterInventoryReportService } from '../src/modules/routers/router-inventory-report.service.js';
import { DRIZZLE, DRIZZLE_POOL, type Db } from '../src/database/database.module.js';
import * as schema from '../src/database/schema/index.js';
import type { Router } from '../src/database/schema/index.js';

describe('Routers (e2e)', () => {
  let harness: PgliteTestDb;
  let db: Db;
  let app: INestApplication;
  let jwtService: JwtService;

  const ADMIN_USER_ID = '11111111-1111-4111-8111-111111111111';
  const STAFF_USER_ID = '22222222-2222-4222-8222-222222222299';
  const TECH_USER_ID = '44444444-4444-4444-8444-444444444444';
  const WAREHOUSE_ACTIVE_ID = '11111111-1111-4111-8111-111111111111';
  const WAREHOUSE_SECONDARY_ID = '33332222-1111-4444-8888-999900001111';
  const WAREHOUSE_INACTIVE_ID = '22222222-2222-4222-8222-222222222222';
  const PRODUCT_ROUTER_ID = '33333333-3333-4333-8333-333333333333';
  const ZERO_STOCK_PRODUCT_ID = '00000000-0000-4000-8000-000000000099';
  const LIMITED_PRODUCT_ID = '11112222-3333-4444-8555-666677778888';
  const RECONCILE_PRODUCT_ID = '77778888-9999-4444-8888-111122223333';
  const INACTIVE_PRODUCT_ID = '33333333-3333-4333-8333-333333333399';
  const ROUTER_1_ID = '55555555-5555-4555-8555-555555555555';
  const ROUTER_ASSIGNED_ID = '66666666-6666-4666-8666-666666666666';
  const ROUTER_FOR_INSTALL_ID = '66667777-6666-4666-8666-666677778888';
  const NON_EXISTENT_ID = '99999999-9999-4999-8999-999999999999';

  const fakeStorage = new FakeStorageService();
  let latestReportJobResult: {
    downloadUrl: string;
    totalRows: number;
    completedAt: string;
  } | null = null;

  const mockReportsQueue = {
    add: vi.fn(async (_name: string, data: unknown) => ({
      id: 'mock-report-job-id',
      data,
    })),
    getJob: vi.fn(async (id: string) => {
      if (id === 'mock-report-job-id') {
        return {
          id,
          data: {
            requestedBy: ADMIN_USER_ID,
            type: 'ROUTER_INVENTORY_REPORT',
          },
          getState: async () => 'completed',
          returnvalue: latestReportJobResult ?? {
            downloadUrl: 'https://fake-storage.local/reports/mock_report.xlsx',
            totalRows: 1,
            completedAt: new Date().toISOString(),
          },
          failedReason: null,
        };
      }
      return null;
    }),
  };

  async function getStockQuantity(warehouseId: string, productId: string): Promise<number> {
    const [row] = await db
      .select({ quantity: schema.warehouseInventory.quantity })
      .from(schema.warehouseInventory)
      .where(
        and(
          eq(schema.warehouseInventory.warehouseId, warehouseId),
          eq(schema.warehouseInventory.productId, productId),
        ),
      );
    return row?.quantity ?? 0;
  }

  beforeAll(async () => {
    harness = await createPgliteTestDb();

    const testApp = await setupTestApp({
      overrideProviders: [
        { provide: DRIZZLE, useValue: harness.db },
        { provide: DRIZZLE_POOL, useValue: { end: async () => {} } },
        { provide: getQueueToken('reports'), useValue: mockReportsQueue },
        { provide: StorageService, useValue: fakeStorage },
      ],
    });

    app = testApp.app;
    jwtService = testApp.moduleFixture.get<JwtService>(JwtService);
    db = testApp.moduleFixture.get<Db>(DRIZZLE);

    await db.insert(schema.warehouses).values([
      {
        id: WAREHOUSE_ACTIVE_ID,
        name: 'Main Hub',
        address: 'Cairo',
        gpsLat: 30.0444,
        gpsLng: 31.2357,
        isActive: true,
      },
      {
        id: WAREHOUSE_SECONDARY_ID,
        name: 'Secondary Hub',
        address: 'Alexandria',
        gpsLat: 31.2001,
        gpsLng: 29.9187,
        isActive: true,
      },
      {
        id: WAREHOUSE_INACTIVE_ID,
        name: 'Old Hub',
        address: 'Giza',
        gpsLat: 30.0131,
        gpsLng: 31.2089,
        isActive: false,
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
        id: STAFF_USER_ID,
        name: 'Warehouse Staff',
        email: 'staff@fahdgroup.com',
        passwordHash: 'hash',
        role: Role.WAREHOUSE_STAFF,
        status: 'ACTIVE',
        isActive: true,
      },
      {
        id: TECH_USER_ID,
        name: 'Tech User',
        email: 'tech@fahdgroup.com',
        passwordHash: 'hash',
        role: Role.TECHNICIAN,
        status: 'ACTIVE',
        assignedWarehouseId: WAREHOUSE_ACTIVE_ID,
        isActive: true,
      },
    ]);

    await db.insert(schema.products).values([
      {
        id: PRODUCT_ROUTER_ID,
        name: 'Standard Router',
        sku: 'RTR-STD-01',
        model: 'STD-1',
        category: 'ROUTER',
        isSerialized: true,
        isActive: true,
      },
      {
        id: ZERO_STOCK_PRODUCT_ID,
        name: 'Zero Stock Router',
        sku: 'RTR-ZERO-01',
        model: 'Z-1',
        category: 'ROUTER',
        isSerialized: true,
        isActive: true,
      },
      {
        id: LIMITED_PRODUCT_ID,
        name: 'Limited Router',
        sku: 'RTR-LIM-01',
        model: 'L-1',
        category: 'ROUTER',
        isSerialized: true,
        isActive: true,
      },
      {
        id: RECONCILE_PRODUCT_ID,
        name: 'Reconcile Router',
        sku: 'RTR-REC-01',
        model: 'R-1',
        category: 'ROUTER',
        isSerialized: true,
        isActive: true,
      },
      {
        id: INACTIVE_PRODUCT_ID,
        name: 'Discontinued Router',
        sku: 'RTR-OLD-01',
        model: 'OLD-1',
        category: 'ROUTER',
        isSerialized: true,
        isActive: false,
      },
    ]);

    await db.insert(schema.warehouseInventory).values([
      {
        warehouseId: WAREHOUSE_ACTIVE_ID,
        productId: PRODUCT_ROUTER_ID,
        quantity: 15,
      },
      {
        warehouseId: WAREHOUSE_SECONDARY_ID,
        productId: PRODUCT_ROUTER_ID,
        quantity: 5,
      },
    ]);

    await db.insert(schema.routers).values([
      {
        id: ROUTER_1_ID,
        serialNumber: 'SN-AVAILABLE-001',
        productId: PRODUCT_ROUTER_ID,
        status: 'AVAILABLE',
        physicalCondition: 'SERVICEABLE',
        warehouseId: WAREHOUSE_ACTIVE_ID,
      },
      {
        id: ROUTER_ASSIGNED_ID,
        serialNumber: 'SN-ASSIGNED-002',
        productId: PRODUCT_ROUTER_ID,
        status: 'ASSIGNED_TO_TECHNICIAN',
        physicalCondition: 'SERVICEABLE',
        warehouseId: null,
      },
      {
        id: ROUTER_FOR_INSTALL_ID,
        serialNumber: 'SN-FOR-INSTALL-003',
        productId: PRODUCT_ROUTER_ID,
        status: 'ASSIGNED_TO_TECHNICIAN',
        physicalCondition: 'SERVICEABLE',
        warehouseId: null,
      },
    ]);

    await db.insert(schema.routerAssignments).values([
      {
        routerId: ROUTER_1_ID,
        holderType: 'WAREHOUSE',
        warehouseId: WAREHOUSE_ACTIVE_ID,
        assignedBy: ADMIN_USER_ID,
        notes: 'Initial warehouse receipt',
      },
      {
        routerId: ROUTER_ASSIGNED_ID,
        holderType: 'TECHNICIAN',
        technicianId: TECH_USER_ID,
        assignedBy: ADMIN_USER_ID,
        notes: 'Initial tech assignment',
      },
      {
        routerId: ROUTER_FOR_INSTALL_ID,
        holderType: 'TECHNICIAN',
        technicianId: TECH_USER_ID,
        assignedBy: ADMIN_USER_ID,
        notes: 'Technician assignment for customer install test',
      },
    ]);
  });

  afterAll(async () => {
    await app?.close();
    await harness?.close();
  });

  describe('Authentication & RBAC', () => {
    it('returns 401 Unauthorized when request lacks JWT token', async () => {
      await request(app.getHttpServer()).get('/routers').expect(401);
    });

    it('returns 200 OK with empty custody-scoped list when TECHNICIAN holds no routers', async () => {
      const auth = getAuthHeader(jwtService, Role.TECHNICIAN);
      const res = await request(app.getHttpServer()).get('/routers').set(auth).expect(200);

      expect(res.body.data.items).toEqual([]);
      expect(res.body.data.total).toBe(0);
    });

    it('returns 200 OK when CS reads router details by ID with custody holder name', async () => {
      const auth = getAuthHeader(jwtService, Role.CS);
      const res = await request(app.getHttpServer())
        .get(`/routers/${ROUTER_1_ID}`)
        .set(auth)
        .expect(200);

      expect(res.body.data).toMatchObject({
        id: ROUTER_1_ID,
        serialNumber: 'SN-AVAILABLE-001',
        currentHolderType: 'WAREHOUSE',
        currentHolderId: WAREHOUSE_ACTIVE_ID,
        currentHolderName: 'Main Hub',
      });
    });

    it('returns 403 Forbidden when CS or TECHNICIAN attempts to register a router', async () => {
      const csAuth = getAuthHeader(jwtService, Role.CS);
      await request(app.getHttpServer())
        .post('/routers')
        .set(csAuth)
        .send(
          makeCreateRouterDto({
            productId: PRODUCT_ROUTER_ID,
            warehouseId: WAREHOUSE_ACTIVE_ID,
          }),
        )
        .expect(403);

      const techAuth = getAuthHeader(jwtService, Role.TECHNICIAN);
      await request(app.getHttpServer())
        .post('/routers')
        .set(techAuth)
        .send(
          makeCreateRouterDto({
            productId: PRODUCT_ROUTER_ID,
            warehouseId: WAREHOUSE_ACTIVE_ID,
          }),
        )
        .expect(403);
    });

    it('returns 403 Forbidden when WAREHOUSE_STAFF attempts to export router report', async () => {
      const auth = getAuthHeader(jwtService, Role.WAREHOUSE_STAFF);
      await request(app.getHttpServer())
        .post('/routers/export')
        .set(auth)
        .send({ warehouseId: WAREHOUSE_ACTIVE_ID })
        .expect(403);
    });

    it('allows ADMIN to export router report', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      const res = await request(app.getHttpServer())
        .post('/routers/export')
        .set(auth)
        .send({ warehouseId: WAREHOUSE_ACTIVE_ID })
        .expect(200);

      expect(res.body.data).toHaveProperty('jobId');
      expect(mockReportsQueue.add).toHaveBeenCalled();
    });

    it('enforces requester/admin-scoped job access on GET /jobs/:id', async () => {
      const adminAuth = getAuthHeader(jwtService, Role.ADMIN);
      const res = await request(app.getHttpServer())
        .get('/jobs/mock-report-job-id')
        .set(adminAuth)
        .expect(200);

      expect(res.body.data.id).toBe('mock-report-job-id');
      expect(res.body.data.status).toBe('COMPLETED');
      expect(res.body.data.downloadUrl).toContain('.xlsx');

      const foreignUserAuth = getAuthHeader(
        jwtService,
        Role.TECHNICIAN,
        '99999999-8888-7777-6666-555544443333',
      );
      await request(app.getHttpServer())
        .get('/jobs/mock-report-job-id')
        .set(foreignUserAuth)
        .expect(404);
    });

    it('verifies generated Excel report bytes through FakeStorageService', async () => {
      const worker = new ReportsWorker(
        new AttendanceReportService(db, fakeStorage),
        new RouterInventoryReportService(db, fakeStorage),
      );
      const jobResult = await worker.process({
        data: {
          type: 'ROUTER_INVENTORY_REPORT',
          params: {},
        },
      } as unknown as Parameters<typeof worker.process>[0]);

      expect(jobResult.downloadUrl).toBeDefined();
      expect(jobResult.totalRows).toBe(3);

      const publicId = jobResult.downloadUrl.replace('https://fake-storage.local/', '');
      const storedFile = fakeStorage.getFile(publicId);
      expect(storedFile).toBeDefined();

      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(storedFile!.buffer as unknown as ArrayBuffer);
      expect(workbook.getWorksheet('Warehouse Summary')).toBeDefined();
      expect(workbook.getWorksheet('Router Inventory Details')).toBeDefined();

      latestReportJobResult = jobResult;
    });
  });

  describe('Router Registration (Creation)', () => {
    it('allows WAREHOUSE_STAFF to register a router with 201 Created', async () => {
      const auth = getAuthHeader(jwtService, Role.WAREHOUSE_STAFF, STAFF_USER_ID);
      const res = await request(app.getHttpServer())
        .post('/routers')
        .set(auth)
        .send(
          makeCreateRouterDto({
            serialNumber: 'SN-NEW-999',
            productId: PRODUCT_ROUTER_ID,
            warehouseId: WAREHOUSE_ACTIVE_ID,
            isNewReceipt: true,
          }),
        )
        .expect(201);

      const data = envelopeData<Router>(res);
      expect(data).toMatchObject({
        serialNumber: 'SN-NEW-999',
        status: 'AVAILABLE',
        physicalCondition: 'SERVICEABLE',
        warehouseId: WAREHOUSE_ACTIVE_ID,
      });
    });

    it('returns 409 Conflict when serial number already exists', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      const res = await request(app.getHttpServer())
        .post('/routers')
        .set(auth)
        .send(
          makeCreateRouterDto({
            serialNumber: 'SN-AVAILABLE-001',
            productId: PRODUCT_ROUTER_ID,
            warehouseId: WAREHOUSE_ACTIVE_ID,
          }),
        )
        .expect(409);

      expect(res.body.message).toContain('already exists');
    });

    it('returns 400 Bad Request when warehouse or product is inactive', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);

      const whRes = await request(app.getHttpServer())
        .post('/routers')
        .set(auth)
        .send(
          makeCreateRouterDto({
            serialNumber: 'SN-UNIQUE-987',
            productId: PRODUCT_ROUTER_ID,
            warehouseId: WAREHOUSE_INACTIVE_ID,
          }),
        )
        .expect(400);
      expect(whRes.body.message).toContain('deactivated');

      const prodRes = await request(app.getHttpServer())
        .post('/routers')
        .set(auth)
        .send(
          makeCreateRouterDto({
            serialNumber: 'SN-INACTIVE-PROD',
            productId: INACTIVE_PRODUCT_ID,
            warehouseId: WAREHOUSE_ACTIVE_ID,
            isNewReceipt: true,
          }),
        )
        .expect(400);
      expect(prodRes.body.message).toContain('deactivated');
    });

    it('returns 409 Conflict when onboarding existing stock with zero stock or exhausted capacity', async () => {
      const auth = getAuthHeader(jwtService, Role.WAREHOUSE_STAFF, STAFF_USER_ID);

      await db.insert(schema.warehouseInventory).values({
        warehouseId: WAREHOUSE_ACTIVE_ID,
        productId: ZERO_STOCK_PRODUCT_ID,
        quantity: 0,
      });

      const zeroRes = await request(app.getHttpServer())
        .post('/routers')
        .set(auth)
        .send(
          makeCreateRouterDto({
            serialNumber: 'SN-ZERO-STOCK-TEST',
            productId: ZERO_STOCK_PRODUCT_ID,
            warehouseId: WAREHOUSE_ACTIVE_ID,
            isNewReceipt: false,
          }),
        )
        .expect(409);
      expect(zeroRes.body.message).toContain('0 recorded stock');

      await db.insert(schema.warehouseInventory).values({
        warehouseId: WAREHOUSE_ACTIVE_ID,
        productId: LIMITED_PRODUCT_ID,
        quantity: 1,
      });
      await db.insert(schema.routers).values({
        serialNumber: 'SN-ALREADY-TAKEN',
        productId: LIMITED_PRODUCT_ID,
        warehouseId: WAREHOUSE_ACTIVE_ID,
        status: 'AVAILABLE',
        physicalCondition: 'SERVICEABLE',
      });

      const capRes = await request(app.getHttpServer())
        .post('/routers')
        .set(auth)
        .send(
          makeCreateRouterDto({
            serialNumber: 'SN-EXCEED-CAPACITY',
            productId: LIMITED_PRODUCT_ID,
            warehouseId: WAREHOUSE_ACTIVE_ID,
            isNewReceipt: false,
          }),
        )
        .expect(409);
      expect(capRes.body.message).toContain('already have registered serial numbers');
    });

    it('reconciles a damaged opening unit with -1 stock', async () => {
      const auth = getAuthHeader(jwtService, Role.WAREHOUSE_STAFF, STAFF_USER_ID);
      await db.insert(schema.warehouseInventory).values({
        warehouseId: WAREHOUSE_ACTIVE_ID,
        productId: RECONCILE_PRODUCT_ID,
        quantity: 5,
      });

      const res = await request(app.getHttpServer())
        .post('/routers')
        .set(auth)
        .send(
          makeCreateRouterDto({
            serialNumber: 'SN-DAMAGED-RECONCILE',
            productId: RECONCILE_PRODUCT_ID,
            warehouseId: WAREHOUSE_ACTIVE_ID,
            isNewReceipt: false,
            physicalCondition: 'DAMAGED',
            notes: 'Damaged opening stock inspection',
          }),
        )
        .expect(201);

      expect(envelopeData<Router>(res).physicalCondition).toBe('DAMAGED');
      expect(await getStockQuantity(WAREHOUSE_ACTIVE_ID, RECONCILE_PRODUCT_ID)).toBe(4);
    });
  });

  describe('Custody Assignment & Lifecycle Transitions', () => {
    it('assigns an AVAILABLE router to a technician and retrieves joined assignment history', async () => {
      const auth = getAuthHeader(jwtService, Role.WAREHOUSE_STAFF, STAFF_USER_ID);
      const res = await request(app.getHttpServer())
        .post(`/routers/${ROUTER_1_ID}/assign`)
        .set(auth)
        .send(makeAssignRouterDto({ technicianId: TECH_USER_ID, notes: 'Field deploy' }))
        .expect(200);

      expect(res.body.data).toMatchObject({
        id: ROUTER_1_ID,
        status: 'ASSIGNED_TO_TECHNICIAN',
        currentHolderType: 'TECHNICIAN',
        currentHolderId: TECH_USER_ID,
        currentHolderName: 'Tech User',
      });

      const assignmentsRes = await request(app.getHttpServer())
        .get(`/routers/${ROUTER_1_ID}/assignments`)
        .set(auth)
        .expect(200);
      const assignments = envelopeData<RouterAssignmentDto[]>(assignmentsRes);
      expect(assignments.length).toBeGreaterThanOrEqual(2);
      expect(assignments.some((a) => a.technicianName === 'Tech User')).toBe(true);
    });

    it('returns 409 Conflict when attempting to assign an already assigned router', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      await request(app.getHttpServer())
        .post(`/routers/${ROUTER_ASSIGNED_ID}/assign`)
        .set(auth)
        .send(makeAssignRouterDto({ technicianId: TECH_USER_ID }))
        .expect(409);
    });

    it('enforces transition reason, ADMIN-only INSTALLED_AT_CUSTOMER with customer custody, and records status history', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      const staffAuth = getAuthHeader(jwtService, Role.WAREHOUSE_STAFF, STAFF_USER_ID);
      const [customer] = await db
        .insert(schema.customers)
        .values({
          name: 'Delta Fiber Customer',
          phone: '+201001112233',
          address: 'Giza',
          gpsLat: 30.0609,
          gpsLng: 31.2001,
          status: 'ACTIVE',
        })
        .returning();

      await request(app.getHttpServer())
        .patch(`/routers/${ROUTER_ASSIGNED_ID}/transition`)
        .set(auth)
        .send({ status: 'RETURNED', targetWarehouseId: WAREHOUSE_ACTIVE_ID, reason: '   ' })
        .expect(400);

      // Missing customerId -> 400
      await request(app.getHttpServer())
        .patch(`/routers/${ROUTER_FOR_INSTALL_ID}/transition`)
        .set(auth)
        .send(
          makeTransitionRouterDto({
            status: 'INSTALLED_AT_CUSTOMER',
            reason: 'Customer installation verified',
          }),
        )
        .expect(400);

      // WAREHOUSE_STAFF direct REST INSTALLED_AT_CUSTOMER -> 403
      await request(app.getHttpServer())
        .patch(`/routers/${ROUTER_FOR_INSTALL_ID}/transition`)
        .set(staffAuth)
        .send(
          makeTransitionRouterDto({
            status: 'INSTALLED_AT_CUSTOMER',
            customerId: customer.id,
            reason: 'Unauthorized direct install',
          }),
        )
        .expect(403);

      // ADMIN direct REST INSTALLED_AT_CUSTOMER with valid customerId -> 200
      const installRes = await request(app.getHttpServer())
        .patch(`/routers/${ROUTER_FOR_INSTALL_ID}/transition`)
        .set(auth)
        .send(
          makeTransitionRouterDto({
            status: 'INSTALLED_AT_CUSTOMER',
            customerId: customer.id,
            reason: 'Customer installation verified',
          }),
        )
        .expect(200);
      expect(installRes.body.data).toMatchObject({
        status: 'INSTALLED_AT_CUSTOMER',
        warehouseId: null,
        currentHolderType: 'CUSTOMER',
        currentHolderId: customer.id,
        currentHolderName: 'Delta Fiber Customer',
      });

      const assignmentsRes = await request(app.getHttpServer())
        .get(`/routers/${ROUTER_FOR_INSTALL_ID}/assignments`)
        .set(auth)
        .expect(200);
      const assignments = envelopeData<RouterAssignmentDto[]>(assignmentsRes);
      const activeAssignment = assignments.find((a) => a.releasedAt === null);
      expect(activeAssignment).toMatchObject({
        holderType: 'CUSTOMER',
        customerId: customer.id,
      });

      const retRes = await request(app.getHttpServer())
        .patch(`/routers/${ROUTER_FOR_INSTALL_ID}/transition`)
        .set(auth)
        .send(
          makeTransitionRouterDto({
            status: 'RETURNED',
            targetWarehouseId: WAREHOUSE_ACTIVE_ID,
            reason: 'Customer uninstallation completed',
          }),
        )
        .expect(200);
      expect(retRes.body.data.status).toBe('RETURNED');

      const historyRes = await request(app.getHttpServer())
        .get(`/routers/${ROUTER_FOR_INSTALL_ID}/status-history`)
        .set(auth)
        .expect(200);
      const history = envelopeData<RouterStatusHistoryDto[]>(historyRes);
      expect(history[0]).toMatchObject({
        routerId: ROUTER_FOR_INSTALL_ID,
        toStatus: 'RETURNED',
        reason: 'Customer uninstallation completed',
        changedByName: 'Admin User',
      });
    });

    it('handles condition updates, inter-warehouse moves, and condition history', async () => {
      const auth = getAuthHeader(jwtService, Role.WAREHOUSE_STAFF, STAFF_USER_ID);
      const [moveRouter] = await db
        .insert(schema.routers)
        .values({
          serialNumber: 'SN-MOVE-A-B',
          productId: PRODUCT_ROUTER_ID,
          warehouseId: WAREHOUSE_ACTIVE_ID,
          status: 'AVAILABLE',
          physicalCondition: 'SERVICEABLE',
        })
        .returning();
      await db.insert(schema.routerAssignments).values({
        routerId: moveRouter.id,
        holderType: 'WAREHOUSE',
        warehouseId: WAREHOUSE_ACTIVE_ID,
        assignedBy: ADMIN_USER_ID,
      });

      const qtyABefore = await getStockQuantity(WAREHOUSE_ACTIVE_ID, PRODUCT_ROUTER_ID);
      const qtyBBefore = await getStockQuantity(WAREHOUSE_SECONDARY_ID, PRODUCT_ROUTER_ID);

      const moveRes = await request(app.getHttpServer())
        .patch(`/routers/${moveRouter.id}/condition`)
        .set(auth)
        .send(
          makeUpdateRouterConditionDto({
            physicalCondition: 'SERVICEABLE',
            warehouseId: WAREHOUSE_SECONDARY_ID,
            reason: 'Inter-warehouse transfer',
          }),
        )
        .expect(200);

      expect(envelopeData<RouterDto>(moveRes)).toMatchObject({
        warehouseId: WAREHOUSE_SECONDARY_ID,
        currentHolderType: 'WAREHOUSE',
        currentHolderId: WAREHOUSE_SECONDARY_ID,
        currentHolderName: 'Secondary Hub',
      });

      expect(await getStockQuantity(WAREHOUSE_ACTIVE_ID, PRODUCT_ROUTER_ID)).toBe(qtyABefore - 1);
      expect(await getStockQuantity(WAREHOUSE_SECONDARY_ID, PRODUCT_ROUTER_ID)).toBe(
        qtyBBefore + 1,
      );

      const condRes = await request(app.getHttpServer())
        .get(`/routers/${moveRouter.id}/condition-history`)
        .set(auth)
        .expect(200);
      const condHistory = envelopeData<RouterConditionHistoryDto[]>(condRes);
      expect(condHistory[0]).toMatchObject({
        fromWarehouseName: 'Main Hub',
        toWarehouseName: 'Secondary Hub',
        changedByName: 'Warehouse Staff',
      });
    });

    it('keeps audit history endpoints restricted for CS and TECHNICIAN', async () => {
      const csAuth = getAuthHeader(jwtService, Role.CS);
      const techAuth = getAuthHeader(jwtService, Role.TECHNICIAN);

      await request(app.getHttpServer())
        .get(`/routers/${ROUTER_1_ID}/assignments`)
        .set(csAuth)
        .expect(403);
      await request(app.getHttpServer())
        .get(`/routers/${ROUTER_1_ID}/condition-history`)
        .set(techAuth)
        .expect(403);
      await request(app.getHttpServer())
        .get(`/routers/${ROUTER_1_ID}/status-history`)
        .set(techAuth)
        .expect(403);
    });
  });

  describe('Technician custody scoping on GET /routers', () => {
    it('isolates TECHNICIAN callers to routers currently in their own custody while leaving other roles unchanged', async () => {
      const otherTechId = '44444444-4444-4444-8444-444444444499';
      await db
        .insert(schema.users)
        .values({
          id: otherTechId,
          name: 'Other Tech',
          email: 'other-tech-e2e@alfahd.local',
          passwordHash: 'hash',
          role: Role.TECHNICIAN,
          status: 'ACTIVE',
          isActive: true,
          assignedWarehouseId: WAREHOUSE_ACTIVE_ID,
        })
        .onConflictDoNothing();

      await db
        .insert(schema.warehouseInventory)
        .values({
          warehouseId: WAREHOUSE_ACTIVE_ID,
          productId: PRODUCT_ROUTER_ID,
          quantity: 20,
        })
        .onConflictDoNothing();

      const adminAuth = getAuthHeader(jwtService, Role.ADMIN, ADMIN_USER_ID);
      const csAuth = getAuthHeader(jwtService, Role.CS, STAFF_USER_ID);
      const tech1Auth = getAuthHeader(jwtService, Role.TECHNICIAN, TECH_USER_ID);
      const tech2Auth = getAuthHeader(jwtService, Role.TECHNICIAN, otherTechId);

      const mineRes = await request(app.getHttpServer())
        .post('/routers')
        .set(adminAuth)
        .send(
          makeCreateRouterDto({
            serialNumber: 'SN-SCOPE-TECH1',
            productId: PRODUCT_ROUTER_ID,
            warehouseId: WAREHOUSE_ACTIVE_ID,
            isNewReceipt: true,
          }),
        )
        .expect(201);
      const mine = envelopeData<RouterDto>(mineRes);

      await request(app.getHttpServer())
        .post(`/routers/${mine.id}/assign`)
        .set(adminAuth)
        .send(makeAssignRouterDto({ technicianId: TECH_USER_ID }))
        .expect(200);

      const theirsRes = await request(app.getHttpServer())
        .post('/routers')
        .set(adminAuth)
        .send(
          makeCreateRouterDto({
            serialNumber: 'SN-SCOPE-TECH2',
            productId: PRODUCT_ROUTER_ID,
            warehouseId: WAREHOUSE_ACTIVE_ID,
            isNewReceipt: true,
          }),
        )
        .expect(201);
      const theirs = envelopeData<RouterDto>(theirsRes);

      await request(app.getHttpServer())
        .post(`/routers/${theirs.id}/assign`)
        .set(adminAuth)
        .send(makeAssignRouterDto({ technicianId: otherTechId }))
        .expect(200);

      const tech1ListRes = await request(app.getHttpServer())
        .get('/routers?search=SN-SCOPE-')
        .set(tech1Auth)
        .expect(200);
      const tech1List = envelopeData<{ items: RouterDto[]; total: number }>(tech1ListRes);
      expect(tech1List.total).toBe(1);
      expect(tech1List.items.map((r) => r.serialNumber)).toEqual(['SN-SCOPE-TECH1']);

      const tech2ListRes = await request(app.getHttpServer())
        .get('/routers?search=SN-SCOPE-')
        .set(tech2Auth)
        .expect(200);
      const tech2List = envelopeData<{ items: RouterDto[]; total: number }>(tech2ListRes);
      expect(tech2List.total).toBe(1);
      expect(tech2List.items.map((r) => r.serialNumber)).toEqual(['SN-SCOPE-TECH2']);

      const csListRes = await request(app.getHttpServer())
        .get('/routers?search=SN-SCOPE-')
        .set(csAuth)
        .expect(200);
      const csList = envelopeData<{ items: RouterDto[]; total: number }>(csListRes);
      expect(csList.total).toBe(2);

      // Verify physicalCondition + status filter composition (exact mobile Task Detail query)
      const damagedRes = await request(app.getHttpServer())
        .post('/routers')
        .set(adminAuth)
        .send(
          makeCreateRouterDto({
            serialNumber: 'SN-SCOPE-TECH1-DMG',
            productId: PRODUCT_ROUTER_ID,
            warehouseId: WAREHOUSE_ACTIVE_ID,
            isNewReceipt: true,
          }),
        )
        .expect(201);
      const damagedRouter = envelopeData<RouterDto>(damagedRes);

      await request(app.getHttpServer())
        .post(`/routers/${damagedRouter.id}/assign`)
        .set(adminAuth)
        .send(makeAssignRouterDto({ technicianId: TECH_USER_ID }))
        .expect(200);

      await request(app.getHttpServer())
        .patch(`/routers/${damagedRouter.id}/condition`)
        .set(adminAuth)
        .send(
          makeUpdateRouterConditionDto({
            physicalCondition: 'DAMAGED',
            reason: 'Damaged in transit',
          }),
        )
        .expect(200);

      const serviceableRes = await request(app.getHttpServer())
        .get(
          '/routers?search=SN-SCOPE-&status=ASSIGNED_TO_TECHNICIAN&physicalCondition=SERVICEABLE&limit=100',
        )
        .set(tech1Auth)
        .expect(200);
      const serviceableList = envelopeData<{ items: RouterDto[]; total: number }>(serviceableRes);
      expect(serviceableList.total).toBe(1);
      expect(serviceableList.items.map((r) => r.serialNumber)).toEqual(['SN-SCOPE-TECH1']);

      const damagedListRes = await request(app.getHttpServer())
        .get(
          '/routers?search=SN-SCOPE-&status=ASSIGNED_TO_TECHNICIAN&physicalCondition=DAMAGED&limit=100',
        )
        .set(tech1Auth)
        .expect(200);
      const damagedList = envelopeData<{ items: RouterDto[]; total: number }>(damagedListRes);
      expect(damagedList.total).toBe(1);
      expect(damagedList.items.map((r) => r.serialNumber)).toEqual(['SN-SCOPE-TECH1-DMG']);
    });
  });

  describe('Edge Cases', () => {
    it('returns 404 Not Found for non-existent router ID', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      await request(app.getHttpServer()).get(`/routers/${NON_EXISTENT_ID}`).set(auth).expect(404);
    });

    it('returns 400 Bad Request for malformed UUID', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      await request(app.getHttpServer()).get('/routers/invalid-uuid-123').set(auth).expect(400);
    });
  });
});
