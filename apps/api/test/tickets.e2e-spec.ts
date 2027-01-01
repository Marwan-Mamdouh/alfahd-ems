import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Role, type AllocateTicketIpResponseDto, type TicketDto } from '@alfahd/types';
import { setupTestApp, getAuthHeader } from './test-utils.js';
import { envelopeData } from './utils/supertest.util.js';
import { createPgliteTestDb, type PgliteTestDb } from './helpers/pglite-db.js';
import { DRIZZLE, DRIZZLE_POOL, type Db } from '../src/database/database.module.js';
import { NotificationsService } from '../src/notifications/notifications.service.js';
import { StorageService } from '../src/storage/storage.interface.js';
import { eq } from 'drizzle-orm';
import {
  assignmentBatches,
  assignmentSuggestions,
  customers,
  ipAddresses,
  ipHistory,
  products,
  routerAssignments,
  routers,
  routerStatusHistory,
  tickets,
  users,
  warehouses,
} from '../src/database/schema/index.js';
import { and, isNull } from 'drizzle-orm';

describe('Tickets (e2e, PGLite)', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let testDb: PgliteTestDb;

  const CS_ID = 'aaaa1111-1111-4111-8111-111111111111';
  const ADMIN_ID = 'aaaa2222-2222-4222-8222-222222222222';
  const CUSTOMER_ID = '11111111-1111-4111-8111-111111111111';
  const TECH_1_ID = '22222222-2222-4222-8222-222222222222';
  const TECH_2_ID = '33333333-3333-4333-8333-333333333333';
  const WAREHOUSE_ID = '44444444-4444-4444-8444-444444444444';
  const enqueuePushSpy = vi.fn(async () => undefined);
  const uploadFileSpy = vi.fn(async (_buf: Buffer, folder: string) => ({
    publicId: `${folder}/${randomUUID()}`,
    url: `https://cdn.example.com/${folder}/photo.png`,
  }));
  const deleteFileSpy = vi.fn(async () => undefined);

  beforeAll(async () => {
    testDb = await createPgliteTestDb();
    const setup = await setupTestApp({
      overrideProviders: [
        { provide: DRIZZLE, useValue: testDb.db },
        { provide: DRIZZLE_POOL, useValue: { end: async () => undefined } },
        { provide: NotificationsService, useValue: { enqueuePush: enqueuePushSpy } },
        {
          provide: StorageService,
          useValue: {
            uploadFile: uploadFileSpy,
            deleteFile: deleteFileSpy,
            getOptimizedUrl: (id: string) => `https://cdn.example.com/${id}`,
          },
        },
      ],
    });
    app = setup.app;
    jwtService = setup.moduleFixture.get(JwtService);
  });

  beforeEach(async () => {
    enqueuePushSpy.mockClear();
    uploadFileSpy.mockClear();
    deleteFileSpy.mockClear();
    await testDb.reset();

    const db = testDb.db as unknown as Db;
    await db.insert(warehouses).values({
      id: WAREHOUSE_ID,
      name: 'Main Warehouse',
      isActive: true,
    });

    await db.insert(users).values([
      {
        id: ADMIN_ID,
        name: 'Admin',
        email: 'admin@alfahd.local',
        passwordHash: 'hash',
        role: Role.ADMIN,
        department: 'MANAGEMENT',
        status: 'ACTIVE',
        isActive: true,
      },
      {
        id: CS_ID,
        name: 'CS User',
        email: 'cs@alfahd.local',
        passwordHash: 'hash',
        role: Role.CS,
        department: 'CUSTOMER_SERVICE',
        status: 'ACTIVE',
        isActive: true,
      },
      {
        id: TECH_1_ID,
        name: 'Tech 1',
        email: 'tech1@alfahd.local',
        passwordHash: 'hash',
        role: Role.TECHNICIAN,
        department: 'TECHNICAL',
        status: 'ACTIVE',
        isActive: true,
        assignedWarehouseId: WAREHOUSE_ID,
      },
      {
        id: TECH_2_ID,
        name: 'Tech 2',
        email: 'tech2@alfahd.local',
        passwordHash: 'hash',
        role: Role.TECHNICIAN,
        department: 'TECHNICAL',
        status: 'ACTIVE',
        isActive: true,
        assignedWarehouseId: WAREHOUSE_ID,
      },
    ]);

    await db.insert(customers).values({
      id: CUSTOMER_ID,
      name: 'Ahmed Hassan',
      phone: '+201001234567',
      address: '15 Tahrir St, Cairo',
      gpsLat: 30.0444,
      gpsLng: 31.2357,
      status: 'ACTIVE',
    });
  });

  afterAll(async () => {
    await app.close();
    await testDb?.close();
  });

  it('runs create -> assign -> start -> cancel flow and records status history', async () => {
    const csHeader = getAuthHeader(jwtService, Role.CS, CS_ID);
    const adminHeader = getAuthHeader(jwtService, Role.ADMIN, ADMIN_ID);

    // Rejects whitespace-only description
    await request(app.getHttpServer())
      .post('/tickets')
      .set(csHeader)
      .send({ customerId: CUSTOMER_ID, type: 'TECHNICAL_ISSUE', description: '   ' })
      .expect(400);

    const createRes = await request(app.getHttpServer())
      .post('/tickets')
      .set(csHeader)
      .send({ customerId: CUSTOMER_ID, type: 'TECHNICAL_ISSUE', description: 'Fiber outage' })
      .expect(201);

    const created = envelopeData<TicketDto>(createRes);
    expect(created.priority).toBe('HIGH');
    expect(created.status).toBe('PENDING');

    await request(app.getHttpServer())
      .post(`/tickets/${created.id}/start`)
      .set(adminHeader)
      .expect(400);

    const assignRes = await request(app.getHttpServer())
      .post(`/tickets/${created.id}/assign`)
      .set(csHeader)
      .send({ technicianId: TECH_1_ID })
      .expect(200);
    expect(envelopeData<TicketDto>(assignRes).status).toBe('ASSIGNED');

    const startRes = await request(app.getHttpServer())
      .post(`/tickets/${created.id}/start`)
      .set(adminHeader)
      .expect(200);
    expect(envelopeData<TicketDto>(startRes).status).toBe('IN_PROGRESS');

    await request(app.getHttpServer())
      .post(`/tickets/${created.id}/cancel`)
      .set(csHeader)
      .send({ reason: '   ' })
      .expect(400);

    const cancelRes = await request(app.getHttpServer())
      .post(`/tickets/${created.id}/cancel`)
      .set(csHeader)
      .send({ reason: 'Customer moved' })
      .expect(200);
    expect(envelopeData<TicketDto>(cancelRes).status).toBe('CANCELLED');

    await request(app.getHttpServer())
      .post(`/tickets/${created.id}/assign`)
      .set(csHeader)
      .send({ technicianId: TECH_2_ID })
      .expect(400);

    const detailRes = await request(app.getHttpServer())
      .get(`/tickets/${created.id}`)
      .set(csHeader)
      .expect(200);
    expect(envelopeData<TicketDto>(detailRes).statusHistory).toHaveLength(4);
  });

  it('auto-scopes GET /tickets for TECHNICIAN and rejects missing JWT / WAREHOUSE_STAFF', async () => {
    await request(app.getHttpServer()).get('/tickets').expect(401);
    await request(app.getHttpServer())
      .get('/tickets')
      .set(getAuthHeader(jwtService, Role.WAREHOUSE_STAFF))
      .expect(403);

    const csHeader = getAuthHeader(jwtService, Role.CS, CS_ID);
    const tech1Header = getAuthHeader(jwtService, Role.TECHNICIAN, TECH_1_ID);

    const t1Res = await request(app.getHttpServer())
      .post('/tickets')
      .set(csHeader)
      .send({ customerId: CUSTOMER_ID, type: 'INSTALLATION', description: 'Tech 1 job' })
      .expect(201);
    const t1 = envelopeData<TicketDto>(t1Res);
    await request(app.getHttpServer())
      .post(`/tickets/${t1.id}/assign`)
      .set(csHeader)
      .send({ technicianId: TECH_1_ID })
      .expect(200);

    const t2Res = await request(app.getHttpServer())
      .post('/tickets')
      .set(csHeader)
      .send({ customerId: CUSTOMER_ID, type: 'MAINTENANCE', description: 'Tech 2 job' })
      .expect(201);
    const t2 = envelopeData<TicketDto>(t2Res);
    await request(app.getHttpServer())
      .post(`/tickets/${t2.id}/assign`)
      .set(csHeader)
      .send({ technicianId: TECH_2_ID })
      .expect(200);

    const listRes = await request(app.getHttpServer())
      .get(`/tickets?assignedTechnicianId=${TECH_2_ID}`)
      .set(tech1Header)
      .expect(200);
    const listData = envelopeData<{ items: TicketDto[]; total: number }>(listRes);
    expect(listData.total).toBe(1);
    expect(listData.items[0].id).toBe(t1.id);

    await request(app.getHttpServer()).get(`/tickets/${t2.id}`).set(tech1Header).expect(403);
  });

  it('enforces PHOTO_REQUIRED_FOR_INSTALLATION, photo guards, and multi-photo upload (A3)', async () => {
    const csHeader = getAuthHeader(jwtService, Role.CS, CS_ID);
    const adminHeader = getAuthHeader(jwtService, Role.ADMIN, ADMIN_ID);
    const tech1Header = getAuthHeader(jwtService, Role.TECHNICIAN, TECH_1_ID);
    const tech2Header = getAuthHeader(jwtService, Role.TECHNICIAN, TECH_2_ID);
    const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const validJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

    const installRes = await request(app.getHttpServer())
      .post('/tickets')
      .set(csHeader)
      .send({ customerId: CUSTOMER_ID, type: 'INSTALLATION', description: 'Install' })
      .expect(201);
    const install = envelopeData<TicketDto>(installRes);

    await request(app.getHttpServer())
      .post(`/tickets/${install.id}/assign`)
      .set(csHeader)
      .send({ technicianId: TECH_1_ID })
      .expect(200);

    // Upload on non-IN_PROGRESS (ASSIGNED) ticket -> 400
    await request(app.getHttpServer())
      .post(`/tickets/${install.id}/photos`)
      .set(tech1Header)
      .attach('file', validPng, { filename: 'p.png', contentType: 'image/png' })
      .expect(400);

    await request(app.getHttpServer())
      .post(`/tickets/${install.id}/start`)
      .set(tech1Header)
      .expect(200);

    // Non-assigned technician -> 403
    await request(app.getHttpServer())
      .post(`/tickets/${install.id}/photos`)
      .set(tech2Header)
      .attach('file', validPng, { filename: 'p.png', contentType: 'image/png' })
      .expect(403);

    // CS role forbidden from uploading completion photos -> 403
    await request(app.getHttpServer())
      .post(`/tickets/${install.id}/photos`)
      .set(csHeader)
      .attach('file', validPng, { filename: 'p.png', contentType: 'image/png' })
      .expect(403);

    // > 5 MB file -> 400 FILE_TOO_LARGE
    const tooLargeRes = await request(app.getHttpServer())
      .post(`/tickets/${install.id}/photos`)
      .set(tech1Header)
      .attach('file', Buffer.alloc(5 * 1024 * 1024 + 1), {
        filename: 'big.png',
        contentType: 'image/png',
      })
      .expect(400);
    expect(tooLargeRes.body.error?.code ?? tooLargeRes.body.code).toBe('FILE_TOO_LARGE');

    // Spoofed MIME / invalid magic bytes -> 400
    await request(app.getHttpServer())
      .post(`/tickets/${install.id}/photos`)
      .set(tech1Header)
      .attach('file', Buffer.from('not-a-png'), { filename: 'fake.png', contentType: 'image/png' })
      .expect(400);
    expect(uploadFileSpy).not.toHaveBeenCalled();

    // INSTALLATION complete with 0 photos -> 400 PHOTO_REQUIRED_FOR_INSTALLATION
    const blockedRes = await request(app.getHttpServer())
      .post(`/tickets/${install.id}/complete`)
      .set(tech1Header)
      .send({})
      .expect(400);
    expect(blockedRes.body.error?.code ?? blockedRes.body.code).toBe(
      'PHOTO_REQUIRED_FOR_INSTALLATION',
    );

    // Upload 2 valid PNGs as assigned technician + 1 valid JPEG as Admin -> INSTALLATION complete returns 200
    await request(app.getHttpServer())
      .post(`/tickets/${install.id}/photos`)
      .set(tech1Header)
      .attach('file', validPng, { filename: 'p1.png', contentType: 'image/png' })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/tickets/${install.id}/photos`)
      .set(tech1Header)
      .attach('file', validPng, { filename: 'p2.png', contentType: 'image/png' })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/tickets/${install.id}/photos`)
      .set(adminHeader)
      .attach('file', validJpeg, { filename: 'p-admin.jpg', contentType: 'image/jpeg' })
      .expect(201);
    expect(uploadFileSpy).toHaveBeenCalledTimes(3);

    const db = testDb.db as unknown as Db;
    const [prod] = await db
      .insert(products)
      .values({
        name: 'E2E Router',
        sku: 'SKU-E2E-A3',
        model: 'HG8245',
        category: 'ROUTER',
        isSerialized: true,
        isActive: true,
      })
      .returning();
    const [router] = await db
      .insert(routers)
      .values({
        serialNumber: 'SN-E2E-A3',
        productId: prod.id,
        warehouseId: null,
        status: 'ASSIGNED_TO_TECHNICIAN',
        physicalCondition: 'SERVICEABLE',
      })
      .returning();
    await db.insert(routerAssignments).values({
      routerId: router.id,
      holderType: 'TECHNICIAN',
      technicianId: TECH_1_ID,
      assignedBy: ADMIN_ID,
    });
    await db.insert(ipAddresses).values({
      address: '10.30.0.1',
      status: 'FREE',
      isArchived: false,
    });
    await request(app.getHttpServer())
      .post(`/tickets/${install.id}/allocate-ip`)
      .set(tech1Header)
      .expect(200);

    const completedInstallRes = await request(app.getHttpServer())
      .post(`/tickets/${install.id}/complete`)
      .set(tech1Header)
      .send({ routerId: router.id })
      .expect(200);
    expect(envelopeData<TicketDto>(completedInstallRes).status).toBe('COMPLETED');
    expect(envelopeData<TicketDto>(completedInstallRes).assignedRouterId).toBe(router.id);

    // MAINTENANCE completes with 0 photos -> 200
    const maintRes = await request(app.getHttpServer())
      .post('/tickets')
      .set(csHeader)
      .send({ customerId: CUSTOMER_ID, type: 'MAINTENANCE', description: 'Fix' })
      .expect(201);
    const maint = envelopeData<TicketDto>(maintRes);
    await request(app.getHttpServer())
      .post(`/tickets/${maint.id}/assign`)
      .set(csHeader)
      .send({ technicianId: TECH_1_ID })
      .expect(200);
    await request(app.getHttpServer())
      .post(`/tickets/${maint.id}/start`)
      .set(tech1Header)
      .expect(200);
    const completedMaintRes = await request(app.getHttpServer())
      .post(`/tickets/${maint.id}/complete`)
      .set(tech1Header)
      .send({})
      .expect(200);
    expect(envelopeData<TicketDto>(completedMaintRes).status).toBe('COMPLETED');
  });

  it('covers unassign, complete, ownership 403, assign errors, push payloads, and composable filters', async () => {
    const csHeader = getAuthHeader(jwtService, Role.CS, CS_ID);
    const tech1Header = getAuthHeader(jwtService, Role.TECHNICIAN, TECH_1_ID);
    const tech2Header = getAuthHeader(jwtService, Role.TECHNICIAN, TECH_2_ID);
    const db = testDb.db as unknown as Db;

    // Seed a technician missing assignedWarehouseId
    const noWarehouseTechId = '55555555-5555-4555-8555-555555555555';
    await db.insert(users).values({
      id: noWarehouseTechId,
      name: 'No WH Tech',
      email: 'nowh@alfahd.local',
      passwordHash: 'hash',
      role: Role.TECHNICIAN,
      department: 'TECHNICAL',
      status: 'ACTIVE',
      isActive: true,
    });

    // Create URGENT MAINTENANCE ticket
    const urgentRes = await request(app.getHttpServer())
      .post('/tickets')
      .set(csHeader)
      .send({
        customerId: CUSTOMER_ID,
        type: 'MAINTENANCE',
        priority: 'URGENT',
        description: 'Urgent outage repair',
      })
      .expect(201);
    const urgent = envelopeData<TicketDto>(urgentRes);

    // assign error: non-TECHNICIAN -> 400
    await request(app.getHttpServer())
      .post(`/tickets/${urgent.id}/assign`)
      .set(csHeader)
      .send({ technicianId: CS_ID })
      .expect(400);

    // assign error: missing assignedWarehouseId -> 409
    await request(app.getHttpServer())
      .post(`/tickets/${urgent.id}/assign`)
      .set(csHeader)
      .send({ technicianId: noWarehouseTechId })
      .expect(409);

    // Assign URGENT ticket -> URGENT_ASSIGNED push payload
    await request(app.getHttpServer())
      .post(`/tickets/${urgent.id}/assign`)
      .set(csHeader)
      .send({ technicianId: TECH_1_ID })
      .expect(200);
    expect(enqueuePushSpy).toHaveBeenCalledWith([
      expect.objectContaining({
        recipientUserId: TECH_1_ID,
        type: 'URGENT_ASSIGNED',
        data: expect.objectContaining({
          type: 'URGENT_ASSIGNED',
          priority: 'URGENT',
          deepLink: `alfahd://tickets/${urgent.id}`,
        }),
      }),
    ]);

    // Self-assign -> 409
    await request(app.getHttpServer())
      .post(`/tickets/${urgent.id}/assign`)
      .set(csHeader)
      .send({ technicianId: TECH_1_ID })
      .expect(409);

    // unassign (ASSIGNED -> PENDING)
    const unassignedRes = await request(app.getHttpServer())
      .post(`/tickets/${urgent.id}/unassign`)
      .set(csHeader)
      .expect(200);
    expect(envelopeData<TicketDto>(unassignedRes).status).toBe('PENDING');

    // Re-assign to TECH_1 and start
    enqueuePushSpy.mockClear();
    await request(app.getHttpServer())
      .post(`/tickets/${urgent.id}/assign`)
      .set(csHeader)
      .send({ technicianId: TECH_1_ID })
      .expect(200);

    // Ownership 403 on start
    await request(app.getHttpServer())
      .post(`/tickets/${urgent.id}/start`)
      .set(tech2Header)
      .expect(403);

    await request(app.getHttpServer())
      .post(`/tickets/${urgent.id}/start`)
      .set(tech1Header)
      .expect(200);

    // Ownership 403 on complete
    await request(app.getHttpServer())
      .post(`/tickets/${urgent.id}/complete`)
      .set(tech2Header)
      .send({})
      .expect(403);

    // Seed an assignedIpId + PROPOSED suggestion before IN_PROGRESS reassign
    const [seededIp] = await db
      .insert(ipAddresses)
      .values({ address: '10.99.0.1', status: 'RESERVED', isArchived: false })
      .returning({ id: ipAddresses.id });
    await db.update(tickets).set({ assignedIpId: seededIp.id }).where(eq(tickets.id, urgent.id));
    const [batch] = await db
      .insert(assignmentBatches)
      .values({
        type: 'MORNING',
        runDate: '2026-12-25',
        status: 'DRAFT',
        triggeredBy: ADMIN_ID,
      })
      .returning({ id: assignmentBatches.id });
    const [suggestion] = await db
      .insert(assignmentSuggestions)
      .values({
        batchId: batch.id,
        ticketId: urgent.id,
        suggestedTechnicianId: TECH_1_ID,
        status: 'PROPOSED',
        scoreDetails: {
          rule: 'test',
          monthlyInstalls: 0,
          activeLoad: 0,
          distanceKm: 1.0,
          warehouseFallback: false,
        },
      })
      .returning({ id: assignmentSuggestions.id });

    // IN_PROGRESS reassign -> dual push with alfahd://tickets on TICKET_REASSIGNED_OUT
    enqueuePushSpy.mockClear();
    const reassignedRes = await request(app.getHttpServer())
      .post(`/tickets/${urgent.id}/assign`)
      .set(csHeader)
      .send({ technicianId: TECH_2_ID })
      .expect(200);
    expect(envelopeData<TicketDto>(reassignedRes).assignedIpId).toBe(seededIp.id);
    const [updatedSuggestion] = await db
      .select({ status: assignmentSuggestions.status })
      .from(assignmentSuggestions)
      .where(eq(assignmentSuggestions.id, suggestion.id));
    expect(updatedSuggestion.status).toBe('SUPERSEDED');
    expect(enqueuePushSpy).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({
          recipientUserId: TECH_1_ID,
          type: 'TICKET_REASSIGNED_OUT',
          data: expect.objectContaining({ deepLink: 'alfahd://tickets' }),
        }),
        expect.objectContaining({
          recipientUserId: TECH_2_ID,
          type: 'TICKET_REASSIGNED_IN',
          data: expect.objectContaining({ deepLink: `alfahd://tickets/${urgent.id}` }),
        }),
      ]),
    );

    // TECH_2 starts and completes MAINTENANCE ticket
    await request(app.getHttpServer())
      .post(`/tickets/${urgent.id}/start`)
      .set(tech2Header)
      .expect(200);
    const completedRes = await request(app.getHttpServer())
      .post(`/tickets/${urgent.id}/complete`)
      .set(tech2Header)
      .send({ notes: 'Fixed' })
      .expect(200);
    expect(envelopeData<TicketDto>(completedRes).status).toBe('COMPLETED');

    // Terminal COMPLETED rejects further mutations (400)
    await request(app.getHttpServer())
      .post(`/tickets/${urgent.id}/assign`)
      .set(csHeader)
      .send({ technicianId: TECH_1_ID })
      .expect(400);

    // Composable filters on GET /tickets (including from/to date range)
    const todayIso = new Date().toISOString().slice(0, 10);
    const filterRes = await request(app.getHttpServer())
      .get(
        `/tickets?status=COMPLETED&type=MAINTENANCE&priority=URGENT&customerId=${CUSTOMER_ID}&search=outage&from=${todayIso}T00:00:00.000Z&to=${todayIso}T23:59:59.999Z`,
      )
      .set(csHeader)
      .expect(200);
    const filtered = envelopeData<{ items: TicketDto[]; total: number }>(filterRes);
    expect(filtered.total).toBe(1);
    expect(filtered.items[0].id).toBe(urgent.id);

    const emptyRangeRes = await request(app.getHttpServer())
      .get('/tickets?from=2020-01-01T00:00:00.000Z&to=2020-01-02T00:00:00.000Z')
      .set(csHeader)
      .expect(200);
    expect(envelopeData<{ items: TicketDto[]; total: number }>(emptyRangeRes).total).toBe(0);
  });

  it('enforces INSTALLATION zero-photo 400, RBAC 403 denials, and 404 on unknown ticket ID', async () => {
    const csHeader = getAuthHeader(jwtService, Role.CS, CS_ID);
    const tech1Header = getAuthHeader(jwtService, Role.TECHNICIAN, TECH_1_ID);
    const unknownId = '99999999-9999-4999-8999-999999999999';

    // 404 on unknown ticket ID
    await request(app.getHttpServer()).get(`/tickets/${unknownId}`).set(csHeader).expect(404);

    // TECHNICIAN RBAC 403 denials
    await request(app.getHttpServer())
      .post('/tickets')
      .set(tech1Header)
      .send({ customerId: CUSTOMER_ID, type: 'MAINTENANCE', description: 'Denied' })
      .expect(403);
    await request(app.getHttpServer())
      .post(`/tickets/${unknownId}/assign`)
      .set(tech1Header)
      .send({ technicianId: TECH_1_ID })
      .expect(403);
    await request(app.getHttpServer())
      .post(`/tickets/${unknownId}/unassign`)
      .set(tech1Header)
      .expect(403);
    await request(app.getHttpServer())
      .post(`/tickets/${unknownId}/cancel`)
      .set(tech1Header)
      .send({ reason: 'Denied' })
      .expect(403);

    // CS RBAC 403 denials on /start and /complete
    await request(app.getHttpServer())
      .post(`/tickets/${unknownId}/start`)
      .set(csHeader)
      .expect(403);
    await request(app.getHttpServer())
      .post(`/tickets/${unknownId}/complete`)
      .set(csHeader)
      .send({})
      .expect(403);

    // INSTALLATION complete with 0 photos -> 400 PHOTO_REQUIRED_FOR_INSTALLATION
    const installRes = await request(app.getHttpServer())
      .post('/tickets')
      .set(csHeader)
      .send({ customerId: CUSTOMER_ID, type: 'INSTALLATION', description: 'No photo install' })
      .expect(201);
    const install = envelopeData<TicketDto>(installRes);
    await request(app.getHttpServer())
      .post(`/tickets/${install.id}/assign`)
      .set(csHeader)
      .send({ technicianId: TECH_1_ID })
      .expect(200);
    await request(app.getHttpServer())
      .post(`/tickets/${install.id}/start`)
      .set(tech1Header)
      .expect(200);
    const blockedRes = await request(app.getHttpServer())
      .post(`/tickets/${install.id}/complete`)
      .set(tech1Header)
      .send({})
      .expect(400);
    expect(blockedRes.body.error?.code ?? blockedRes.body.code).toBe(
      'PHOTO_REQUIRED_FOR_INSTALLATION',
    );
  });

  it('returns 403 before 400 for non-assigned technician and normalizes date-only to/from filters', async () => {
    const csHeader = getAuthHeader(jwtService, Role.CS, CS_ID);
    const tech1Header = getAuthHeader(jwtService, Role.TECHNICIAN, TECH_1_ID);
    const tech2Header = getAuthHeader(jwtService, Role.TECHNICIAN, TECH_2_ID);

    const createRes = await request(app.getHttpServer())
      .post('/tickets')
      .set(csHeader)
      .send({ customerId: CUSTOMER_ID, type: 'MAINTENANCE', description: 'Ownership & date check' })
      .expect(201);
    const ticket = envelopeData<TicketDto>(createRes);

    // Date-only same-day filter includes today's ticket; reversed range returns 400.
    const today = new Date().toISOString().slice(0, 10);
    const sameDayRes = await request(app.getHttpServer())
      .get(`/tickets?from=${today}&to=${today}`)
      .set(csHeader)
      .expect(200);
    expect(
      envelopeData<{ items: TicketDto[]; total: number }>(sameDayRes).items.some(
        (t) => t.id === ticket.id,
      ),
    ).toBe(true);

    await request(app.getHttpServer())
      .get('/tickets?from=2026-12-26&to=2026-12-25')
      .set(csHeader)
      .expect(400);

    // Non-existent calendar dates fail strict ISO-8601 validation (400).
    await request(app.getHttpServer()).get('/tickets?from=2026-02-30').set(csHeader).expect(400);
    await request(app.getHttpServer()).get('/tickets?to=2026-02-29').set(csHeader).expect(400);

    // Tech 2 calling /complete on Tech 1's ASSIGNED ticket -> 403 (not 400).
    await request(app.getHttpServer())
      .post(`/tickets/${ticket.id}/assign`)
      .set(csHeader)
      .send({ technicianId: TECH_1_ID })
      .expect(200);
    await request(app.getHttpServer())
      .post(`/tickets/${ticket.id}/complete`)
      .set(tech2Header)
      .send({})
      .expect(403);

    // Tech 2 calling /start on Tech 1's IN_PROGRESS ticket -> 403 (not 400).
    await request(app.getHttpServer())
      .post(`/tickets/${ticket.id}/start`)
      .set(tech1Header)
      .expect(200);
    await request(app.getHttpServer())
      .post(`/tickets/${ticket.id}/start`)
      .set(tech2Header)
      .expect(403);
  });

  it('supersedes open PROPOSED suggestions on start and complete', async () => {
    const csHeader = getAuthHeader(jwtService, Role.CS, CS_ID);
    const tech1Header = getAuthHeader(jwtService, Role.TECHNICIAN, TECH_1_ID);
    const db = testDb.db as unknown as Db;

    const createRes = await request(app.getHttpServer())
      .post('/tickets')
      .set(csHeader)
      .send({
        customerId: CUSTOMER_ID,
        type: 'MAINTENANCE',
        description: 'Supersede on start/complete',
      })
      .expect(201);
    const ticket = envelopeData<TicketDto>(createRes);

    await request(app.getHttpServer())
      .post(`/tickets/${ticket.id}/assign`)
      .set(csHeader)
      .send({ technicianId: TECH_1_ID })
      .expect(200);

    const [batch] = await db
      .insert(assignmentBatches)
      .values({
        type: 'REDISTRIBUTION',
        runDate: '2026-12-26',
        status: 'DRAFT',
        triggeredBy: ADMIN_ID,
      })
      .returning({ id: assignmentBatches.id });

    const [startSuggestion] = await db
      .insert(assignmentSuggestions)
      .values({
        batchId: batch.id,
        ticketId: ticket.id,
        suggestedTechnicianId: TECH_2_ID,
        status: 'PROPOSED',
        scoreDetails: {
          rule: 'test',
          monthlyInstalls: 0,
          activeLoad: 0,
          distanceKm: 1.0,
          warehouseFallback: false,
        },
      })
      .returning({ id: assignmentSuggestions.id });

    await request(app.getHttpServer())
      .post(`/tickets/${ticket.id}/start`)
      .set(tech1Header)
      .expect(200);

    const [afterStart] = await db
      .select({ status: assignmentSuggestions.status })
      .from(assignmentSuggestions)
      .where(eq(assignmentSuggestions.id, startSuggestion.id));
    expect(afterStart.status).toBe('SUPERSEDED');

    const [completeSuggestion] = await db
      .insert(assignmentSuggestions)
      .values({
        batchId: batch.id,
        ticketId: ticket.id,
        suggestedTechnicianId: TECH_2_ID,
        status: 'PROPOSED',
        scoreDetails: {
          rule: 'test',
          monthlyInstalls: 0,
          activeLoad: 0,
          distanceKm: 1.0,
          warehouseFallback: false,
        },
      })
      .returning({ id: assignmentSuggestions.id });

    await request(app.getHttpServer())
      .post(`/tickets/${ticket.id}/complete`)
      .set(tech1Header)
      .send({ notes: 'Completed before redistribution' })
      .expect(200);

    const [afterComplete] = await db
      .select({ status: assignmentSuggestions.status })
      .from(assignmentSuggestions)
      .where(eq(assignmentSuggestions.id, completeSuggestion.id));
    expect(afterComplete.status).toBe('SUPERSEDED');
  });

  it('covers 404 create, invalid unassigns, ASSIGNED reassign/cancel, and multi-page pagination', async () => {
    const csHeader = getAuthHeader(jwtService, Role.CS, CS_ID);
    const tech1Header = getAuthHeader(jwtService, Role.TECHNICIAN, TECH_1_ID);

    // Non-existent customer on POST /tickets -> 404
    await request(app.getHttpServer())
      .post('/tickets')
      .set(csHeader)
      .send({
        customerId: '99999999-9999-4999-8999-999999999999',
        type: 'COMPLAINT',
        description: 'Missing customer',
      })
      .expect(404);

    // Create 3 tickets to test pagination across pages and transitions
    const t1 = envelopeData<TicketDto>(
      await request(app.getHttpServer())
        .post('/tickets')
        .set(csHeader)
        .send({ customerId: CUSTOMER_ID, type: 'COMPLAINT', description: 'Page item 1' })
        .expect(201),
    );
    const t2 = envelopeData<TicketDto>(
      await request(app.getHttpServer())
        .post('/tickets')
        .set(csHeader)
        .send({ customerId: CUSTOMER_ID, type: 'COMPLAINT', description: 'Page item 2' })
        .expect(201),
    );
    const t3 = envelopeData<TicketDto>(
      await request(app.getHttpServer())
        .post('/tickets')
        .set(csHeader)
        .send({ customerId: CUSTOMER_ID, type: 'COMPLAINT', description: 'Page item 3' })
        .expect(201),
    );
    expect([t2.id, t3.id]).toHaveLength(2);

    const page1 = envelopeData<{ items: TicketDto[]; total: number }>(
      await request(app.getHttpServer()).get('/tickets?page=1&limit=1').set(csHeader).expect(200),
    );
    const page2 = envelopeData<{ items: TicketDto[]; total: number }>(
      await request(app.getHttpServer()).get('/tickets?page=2&limit=1').set(csHeader).expect(200),
    );
    expect(page1.total).toBe(3);
    expect(page2.total).toBe(3);
    expect(page1.items).toHaveLength(1);
    expect(page2.items).toHaveLength(1);
    expect(page1.items[0].id).not.toBe(page2.items[0].id);

    // Invalid unassign from PENDING -> 400
    await request(app.getHttpServer()).post(`/tickets/${t1.id}/unassign`).set(csHeader).expect(400);

    // ASSIGNED -> ASSIGNED direct reassignment + pushes
    await request(app.getHttpServer())
      .post(`/tickets/${t1.id}/assign`)
      .set(csHeader)
      .send({ technicianId: TECH_1_ID })
      .expect(200);
    enqueuePushSpy.mockClear();

    const reassigned = envelopeData<TicketDto>(
      await request(app.getHttpServer())
        .post(`/tickets/${t1.id}/assign`)
        .set(csHeader)
        .send({ technicianId: TECH_2_ID, reason: 'Reassign while ASSIGNED' })
        .expect(200),
    );
    expect(reassigned.status).toBe('ASSIGNED');
    expect(reassigned.assignedTechnicianId).toBe(TECH_2_ID);
    expect(enqueuePushSpy).toHaveBeenCalledWith([
      expect.objectContaining({ recipientUserId: TECH_1_ID, type: 'TICKET_REASSIGNED_OUT' }),
      expect.objectContaining({ recipientUserId: TECH_2_ID, type: 'TICKET_REASSIGNED_IN' }),
    ]);

    // ASSIGNED -> CANCELLED
    const cancelled = envelopeData<TicketDto>(
      await request(app.getHttpServer())
        .post(`/tickets/${t1.id}/cancel`)
        .set(csHeader)
        .send({ reason: 'Cancelled from ASSIGNED' })
        .expect(200),
    );
    expect(cancelled.status).toBe('CANCELLED');

    // Invalid unassign from IN_PROGRESS -> 400
    await request(app.getHttpServer())
      .post(`/tickets/${t2.id}/assign`)
      .set(csHeader)
      .send({ technicianId: TECH_1_ID })
      .expect(200);
    await request(app.getHttpServer()).post(`/tickets/${t2.id}/start`).set(tech1Header).expect(200);
    await request(app.getHttpServer()).post(`/tickets/${t2.id}/unassign`).set(csHeader).expect(400);
  });

  it('allocates a FREE IP idempotently, enforces guards, and auto-releases on cancel (A4)', async () => {
    const csHeader = getAuthHeader(jwtService, Role.CS, CS_ID);
    const tech1Header = getAuthHeader(jwtService, Role.TECHNICIAN, TECH_1_ID);
    const tech2Header = getAuthHeader(jwtService, Role.TECHNICIAN, TECH_2_ID);
    const db = testDb.db as unknown as Db;

    // Seed an archived FREE IP (must be skipped) and one active FREE IPv4 address
    await db.insert(ipAddresses).values([
      {
        address: '10.20.30.1',
        status: 'FREE',
        isArchived: true,
      },
      {
        address: '10.20.30.40',
        status: 'FREE',
        isArchived: false,
      },
    ]);

    // Unknown ticket -> 404
    await request(app.getHttpServer())
      .post(`/tickets/${randomUUID()}/allocate-ip`)
      .set(tech1Header)
      .expect(404);

    // Non-INSTALLATION ticket -> 400
    const maintRes = await request(app.getHttpServer())
      .post('/tickets')
      .set(csHeader)
      .send({ customerId: CUSTOMER_ID, type: 'MAINTENANCE', description: 'Check router' })
      .expect(201);
    const maint = envelopeData<TicketDto>(maintRes);
    await request(app.getHttpServer())
      .post(`/tickets/${maint.id}/assign`)
      .set(csHeader)
      .send({ technicianId: TECH_1_ID })
      .expect(200);
    await request(app.getHttpServer())
      .post(`/tickets/${maint.id}/start`)
      .set(tech1Header)
      .expect(200);
    await request(app.getHttpServer())
      .post(`/tickets/${maint.id}/allocate-ip`)
      .set(tech1Header)
      .expect(400);

    // Create two INSTALLATION tickets
    const t1Res = await request(app.getHttpServer())
      .post('/tickets')
      .set(csHeader)
      .send({ customerId: CUSTOMER_ID, type: 'INSTALLATION', description: 'Install 1' })
      .expect(201);
    const t1 = envelopeData<TicketDto>(t1Res);

    // Non-IN_PROGRESS ticket -> 400
    await request(app.getHttpServer())
      .post(`/tickets/${t1.id}/assign`)
      .set(csHeader)
      .send({ technicianId: TECH_1_ID })
      .expect(200);
    await request(app.getHttpServer())
      .post(`/tickets/${t1.id}/allocate-ip`)
      .set(tech1Header)
      .expect(400);

    await request(app.getHttpServer()).post(`/tickets/${t1.id}/start`).set(tech1Header).expect(200);

    // Non-TECHNICIAN role -> 403
    await request(app.getHttpServer())
      .post(`/tickets/${t1.id}/allocate-ip`)
      .set(csHeader)
      .expect(403);

    // Wrong technician -> 403 FORBIDDEN_TICKET_ACCESS
    const forbiddenRes = await request(app.getHttpServer())
      .post(`/tickets/${t1.id}/allocate-ip`)
      .set(tech2Header)
      .expect(403);
    expect(forbiddenRes.body.code ?? forbiddenRes.body.error?.code).toBe('FORBIDDEN_TICKET_ACCESS');

    // First allocation -> 200 alreadyAllocated=false
    const alloc1Res = await request(app.getHttpServer())
      .post(`/tickets/${t1.id}/allocate-ip`)
      .set(tech1Header)
      .expect(200);
    const alloc1 = envelopeData<AllocateTicketIpResponseDto>(alloc1Res);
    expect(alloc1.alreadyAllocated).toBe(false);
    expect(alloc1.ipAddress.address).toBe('10.20.30.40');
    expect(alloc1.ipAddress.status).toBe('RESERVED');

    // Second call on same ticket -> idempotent alreadyAllocated=true
    const alloc2Res = await request(app.getHttpServer())
      .post(`/tickets/${t1.id}/allocate-ip`)
      .set(tech1Header)
      .expect(200);
    const alloc2 = envelopeData<AllocateTicketIpResponseDto>(alloc2Res);
    expect(alloc2.alreadyAllocated).toBe(true);
    expect(alloc2.ipAddress.id).toBe(alloc1.ipAddress.id);

    // Second INSTALLATION ticket with empty pool -> 409 IP_POOL_EXHAUSTED
    const t2Res = await request(app.getHttpServer())
      .post('/tickets')
      .set(csHeader)
      .send({ customerId: CUSTOMER_ID, type: 'INSTALLATION', description: 'Install 2' })
      .expect(201);
    const t2 = envelopeData<TicketDto>(t2Res);
    await request(app.getHttpServer())
      .post(`/tickets/${t2.id}/assign`)
      .set(csHeader)
      .send({ technicianId: TECH_2_ID })
      .expect(200);
    await request(app.getHttpServer()).post(`/tickets/${t2.id}/start`).set(tech2Header).expect(200);
    const exhaustedRes = await request(app.getHttpServer())
      .post(`/tickets/${t2.id}/allocate-ip`)
      .set(tech2Header)
      .expect(409);
    expect(exhaustedRes.body.code ?? exhaustedRes.body.error?.code).toBe('IP_POOL_EXHAUSTED');

    // Cancel auto-releases the IP and records its address in history
    const cancelRes = await request(app.getHttpServer())
      .post(`/tickets/${t1.id}/cancel`)
      .set(csHeader)
      .send({ reason: 'Customer rescheduled' })
      .expect(200);
    expect(envelopeData<TicketDto>(cancelRes).assignedIpId).toBeNull();

    const detailRes = await request(app.getHttpServer())
      .get(`/tickets/${t1.id}`)
      .set(csHeader)
      .expect(200);
    const cancelHistory = envelopeData<TicketDto>(detailRes).statusHistory?.find(
      (h) => h.toStatus === 'CANCELLED',
    );
    expect(cancelHistory?.reason).toContain('10.20.30.40');

    // Verify ip_history recorded RESERVE (with metadataAfter) and RELEASE
    const historyRows = await db
      .select()
      .from(ipHistory)
      .where(eq(ipHistory.ipId, alloc1.ipAddress.id));
    const reserveRows = historyRows.filter((r) => r.action === 'RESERVE');
    expect(reserveRows).toHaveLength(1);
    const reserveRow = reserveRows[0];
    const releaseRow = historyRows.find((r) => r.action === 'RELEASE');
    expect(reserveRow?.reason).toBe(`Allocated for ticket ${t1.ticketNumber}`);
    expect(reserveRow?.metadataAfter).toEqual({
      ticketId: t1.id,
      ticketNumber: t1.ticketNumber,
    });
    expect(releaseRow).toBeDefined();
  });

  it('completes full A5 lifecycle (Create -> Assign -> Start -> Photo -> Allocate IP -> Complete -> Rate) and enforces rating guards', async () => {
    const db = testDb.db as unknown as Db;
    const csHeader = getAuthHeader(jwtService, Role.CS, CS_ID);
    const adminHeader = getAuthHeader(jwtService, Role.ADMIN, ADMIN_ID);
    const tech1Header = getAuthHeader(jwtService, Role.TECHNICIAN, TECH_1_ID);
    const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

    const [prod] = await db
      .insert(products)
      .values({
        name: 'A5 Router',
        sku: 'SKU-E2E-A5',
        model: 'HG8245',
        category: 'ROUTER',
        isSerialized: true,
        isActive: true,
      })
      .returning();
    const [router] = await db
      .insert(routers)
      .values({
        serialNumber: 'SN-E2E-A5',
        productId: prod.id,
        warehouseId: null,
        status: 'ASSIGNED_TO_TECHNICIAN',
        physicalCondition: 'SERVICEABLE',
      })
      .returning();
    await db.insert(routerAssignments).values({
      routerId: router.id,
      holderType: 'TECHNICIAN',
      technicianId: TECH_1_ID,
      assignedBy: ADMIN_ID,
    });
    await db.insert(ipAddresses).values({
      address: '10.50.0.10',
      status: 'FREE',
      isArchived: false,
    });

    const createRes = await request(app.getHttpServer())
      .post('/tickets')
      .set(csHeader)
      .send({ customerId: CUSTOMER_ID, type: 'INSTALLATION', description: 'Full A5 flow' })
      .expect(201);
    const ticket = envelopeData<TicketDto>(createRes);

    await request(app.getHttpServer())
      .post(`/tickets/${ticket.id}/assign`)
      .set(csHeader)
      .send({ technicianId: TECH_1_ID })
      .expect(200);
    await request(app.getHttpServer())
      .post(`/tickets/${ticket.id}/start`)
      .set(tech1Header)
      .expect(200);
    await request(app.getHttpServer())
      .post(`/tickets/${ticket.id}/photos`)
      .set(tech1Header)
      .attach('file', validPng, { filename: 'proof.png', contentType: 'image/png' })
      .expect(201);

    // Rating before COMPLETED -> 400 TICKET_NOT_COMPLETED
    const earlyRateRes = await request(app.getHttpServer())
      .post(`/tickets/${ticket.id}/rating`)
      .set(csHeader)
      .send({ rating: 5 })
      .expect(400);
    expect(earlyRateRes.body.code ?? earlyRateRes.body.error?.code).toBe('TICKET_NOT_COMPLETED');

    // Missing routerId -> 400
    await request(app.getHttpServer())
      .post(`/tickets/${ticket.id}/complete`)
      .set(tech1Header)
      .send({})
      .expect(400);

    // Missing allocated IP -> 400
    await request(app.getHttpServer())
      .post(`/tickets/${ticket.id}/complete`)
      .set(tech1Header)
      .send({ routerId: router.id })
      .expect(400);

    const allocRes = await request(app.getHttpServer())
      .post(`/tickets/${ticket.id}/allocate-ip`)
      .set(tech1Header)
      .expect(200);
    const allocated = envelopeData<AllocateTicketIpResponseDto>(allocRes);

    const completeRes = await request(app.getHttpServer())
      .post(`/tickets/${ticket.id}/complete`)
      .set(tech1Header)
      .send({ routerId: router.id, notes: 'Installed cleanly' })
      .expect(200);
    const completed = envelopeData<TicketDto>(completeRes);
    expect(completed.status).toBe('COMPLETED');
    expect(completed.assignedRouterId).toBe(router.id);

    // Verify router moved to INSTALLED_AT_CUSTOMER with CUSTOMER custody
    const [updatedRouter] = await db.select().from(routers).where(eq(routers.id, router.id));
    expect(updatedRouter.status).toBe('INSTALLED_AT_CUSTOMER');
    expect(updatedRouter.warehouseId).toBeNull();
    const activeCustody = await db
      .select()
      .from(routerAssignments)
      .where(and(eq(routerAssignments.routerId, router.id), isNull(routerAssignments.releasedAt)));
    expect(activeCustody).toHaveLength(1);
    expect(activeCustody[0].holderType).toBe('CUSTOMER');
    expect(activeCustody[0].customerId).toBe(CUSTOMER_ID);
    const statusHistory = await db
      .select()
      .from(routerStatusHistory)
      .where(eq(routerStatusHistory.routerId, router.id));
    expect(statusHistory).toHaveLength(1);
    expect(statusHistory[0].toStatus).toBe('INSTALLED_AT_CUSTOMER');

    // Verify IP bound to customer with UPDATE_METADATA history
    const [updatedIp] = await db
      .select()
      .from(ipAddresses)
      .where(eq(ipAddresses.id, allocated.ipAddress.id));
    expect(updatedIp.status).toBe('RESERVED');
    expect(updatedIp.customerId).toBe(CUSTOMER_ID);
    const bindHistory = await db
      .select()
      .from(ipHistory)
      .where(
        and(eq(ipHistory.ipId, allocated.ipAddress.id), eq(ipHistory.action, 'UPDATE_METADATA')),
      );
    expect(bindHistory).toHaveLength(1);

    // TECHNICIAN cannot rate -> 403
    await request(app.getHttpServer())
      .post(`/tickets/${ticket.id}/rating`)
      .set(tech1Header)
      .send({ rating: 5 })
      .expect(403);

    // Invalid ratings -> 400
    for (const badRating of [0, 6, 3.5]) {
      await request(app.getHttpServer())
        .post(`/tickets/${ticket.id}/rating`)
        .set(csHeader)
        .send({ rating: badRating })
        .expect(400);
    }

    // Unknown ticket -> 404
    await request(app.getHttpServer())
      .post('/tickets/99999999-9999-4999-8999-999999999999/rating')
      .set(csHeader)
      .send({ rating: 5 })
      .expect(404);

    // CS and ADMIN can rate -> 200
    const rateRes = await request(app.getHttpServer())
      .post(`/tickets/${ticket.id}/rating`)
      .set(csHeader)
      .send({ rating: 5, feedback: 'Excellent technician' })
      .expect(200);
    const rated = envelopeData<TicketDto>(rateRes);
    expect(rated.customerRating).toBe(5);
    expect(rated.ratingFeedback).toBe('Excellent technician');
    expect(rated.ratedBy).toBe(CS_ID);

    const adminRateRes = await request(app.getHttpServer())
      .post(`/tickets/${ticket.id}/rating`)
      .set(adminHeader)
      .send({ rating: 4 })
      .expect(200);
    const adminRated = envelopeData<TicketDto>(adminRateRes);
    expect(adminRated.customerRating).toBe(4);
    expect(adminRated.assignedRouterSerial).toBe(router.serialNumber);
    expect(adminRated.assignedIpAddress).toBe(allocated.ipAddress.address);

    // Detail and list reads also return assignedRouterSerial and assignedIpAddress
    const detailRes = await request(app.getHttpServer())
      .get(`/tickets/${ticket.id}`)
      .set(tech1Header)
      .expect(200);
    const detail = envelopeData<TicketDto>(detailRes);
    expect(detail.assignedRouterSerial).toBe(router.serialNumber);
    expect(detail.assignedIpAddress).toBe(allocated.ipAddress.address);

    const listRes = await request(app.getHttpServer()).get('/tickets').set(tech1Header).expect(200);
    const listData = envelopeData<{ items: TicketDto[]; total: number }>(listRes);
    const listed = listData.items.find((t) => t.id === ticket.id);
    expect(listed?.assignedRouterSerial).toBe(router.serialNumber);
    expect(listed?.assignedIpAddress).toBe(allocated.ipAddress.address);
  });
});
