import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Role, type AllocateTicketIpResponseDto, type TicketDto } from '@alfahd/types';
import { setupTestApp, getAuthHeader } from './test-utils.js';
import { envelopeData } from './utils/supertest.util.js';
import { RepositoryService } from '../src/modules/repository/repository.service.js';
import { NotificationsService } from '../src/notifications/notifications.service.js';
import type {
  Customer,
  IpAddress,
  IpHistory,
  NewTicket,
  Ticket,
  TicketStatusHistory,
  User,
} from '../src/database/schema/index.js';
import type {
  QueryTicketsParams,
  UpdateTicketData,
} from '../src/modules/repository/repositories/tickets.repository.js';

describe('Tickets (e2e)', () => {
  let app: INestApplication;
  let jwtService: JwtService;

  const CUSTOMER_ID = '11111111-1111-4111-8111-111111111111';
  const TECH_1_ID = '22222222-2222-4222-8222-222222222222';
  const TECH_2_ID = '33333333-3333-4333-8333-333333333333';

  let ticketStore: Ticket[] = [];
  let historyStore: TicketStatusHistory[] = [];
  let ipStore: IpAddress[] = [];
  let ipHistoryStore: IpHistory[] = [];
  const enqueuePushSpy = vi.fn(async () => undefined);

  const mockCustomer: Customer = {
    id: CUSTOMER_ID,
    name: 'Ahmed Hassan',
    phone: '+201001234567',
    address: '15 Tahrir St, Cairo',
    gpsLat: 30.0444,
    gpsLng: 31.2357,
    status: 'ACTIVE',
    createdAt: new Date('2026-12-19T00:00:00.000Z'),
    updatedAt: new Date('2026-12-19T00:00:00.000Z'),
  };

  const makeTech = (id: string): User => ({
    id,
    name: `Tech ${id.slice(0, 4)}`,
    email: `${id}@alfahd.local`,
    passwordHash: 'hash',
    role: Role.TECHNICIAN,
    department: 'TECHNICAL',
    phone: null,
    nationalId: null,
    hireDate: null,
    profilePhotoKey: null,
    status: 'ACTIVE',
    assignedWarehouseId: null,
    isActive: true,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  });

  const mockRepositoryService = {
    transaction: async (cb: (tx: unknown) => Promise<unknown>) => cb({}),
    customers: {
      findById: async (id: string) => (id === CUSTOMER_ID ? mockCustomer : null),
    },
    users: {
      findById: async (id: string) => (id === TECH_1_ID || id === TECH_2_ID ? makeTech(id) : null),
    },
    tickets: {
      getNextTicketSequenceForDatePrefix: async () => ticketStore.length + 1,
      create: async (data: Omit<NewTicket, 'id'> & Partial<Pick<NewTicket, 'id'>>) => {
        const now = new Date('2026-12-19T10:00:00.000Z');
        const created: Ticket = {
          id: data.id ?? randomUUID(),
          ticketNumber: data.ticketNumber,
          customerId: data.customerId,
          type: data.type,
          priority: data.priority ?? 'MEDIUM',
          status: data.status ?? 'PENDING',
          description: data.description,
          assignedTechnicianId: data.assignedTechnicianId ?? null,
          assignedRouterId: data.assignedRouterId ?? null,
          assignedIpId: data.assignedIpId ?? null,
          assignedAt: data.assignedAt ?? null,
          startedAt: data.startedAt ?? null,
          completedAt: data.completedAt ?? null,
          cancelledAt: data.cancelledAt ?? null,
          cancellationReason: data.cancellationReason ?? null,
          cancelledBy: data.cancelledBy ?? null,
          customerRating: data.customerRating ?? null,
          ratingFeedback: data.ratingFeedback ?? null,
          ratedBy: data.ratedBy ?? null,
          ratedAt: data.ratedAt ?? null,
          createdByUserId: data.createdByUserId,
          createdAt: now,
          updatedAt: now,
        };
        ticketStore.unshift(created);
        return created;
      },
      findById: async (id: string) => ticketStore.find((t) => t.id === id) ?? null,
      findByIdForUpdate: async (id: string) => ticketStore.find((t) => t.id === id) ?? null,
      updateTicket: async (id: string, data: UpdateTicketData) => {
        const idx = ticketStore.findIndex((t) => t.id === id);
        if (idx === -1) return undefined;
        const updated: Ticket = {
          ...ticketStore[idx],
          ...data,
          updatedAt: new Date('2026-12-19T11:00:00.000Z'),
        };
        ticketStore[idx] = updated;
        return updated;
      },
      findManyWithPagination: async (params: QueryTicketsParams) => {
        let items = [...ticketStore];
        if (params.status) items = items.filter((t) => t.status === params.status);
        if (params.type) items = items.filter((t) => t.type === params.type);
        if (params.priority) items = items.filter((t) => t.priority === params.priority);
        if (params.assignedTechnicianId) {
          items = items.filter((t) => t.assignedTechnicianId === params.assignedTechnicianId);
        }
        return {
          items: items.slice(params.offset, params.offset + params.limit),
          total: items.length,
        };
      },
      insertStatusHistory: async (data: Omit<TicketStatusHistory, 'id' | 'createdAt'>) => {
        const entry: TicketStatusHistory = {
          id: randomUUID(),
          ...data,
          createdAt: new Date('2026-12-19T10:00:00.000Z'),
        };
        historyStore.push(entry);
        return entry;
      },
      findStatusHistoryByTicketId: async (ticketId: string) =>
        historyStore.filter((h) => h.ticketId === ticketId),
      findPhotosByTicketId: async () => [],
      supersedeOpenSuggestionsForTicket: async () => undefined,
    },
    ip: {
      findById: async (id: string) => ipStore.find((ip) => ip.id === id) ?? null,
      findByIdForUpdate: async (id: string) => ipStore.find((ip) => ip.id === id) ?? null,
      findNextFreeForUpdateSkipLocked: async () =>
        ipStore
          .filter((ip) => ip.status === 'FREE' && !ip.isArchived)
          .sort((a, b) => a.address.localeCompare(b.address))[0] ?? null,
      updateIp: async (id: string, data: Partial<IpAddress>) => {
        const idx = ipStore.findIndex((ip) => ip.id === id);
        if (idx === -1) return undefined;
        ipStore[idx] = {
          ...ipStore[idx],
          ...data,
          updatedAt: new Date('2026-12-19T12:00:00.000Z'),
        };
        return ipStore[idx];
      },
      createHistory: async (data: Omit<IpHistory, 'id' | 'createdAt'>) => {
        const row: IpHistory = {
          id: randomUUID(),
          ...data,
          createdAt: new Date('2026-12-19T12:00:00.000Z'),
        };
        ipHistoryStore.push(row);
        return row;
      },
    },
  };

  beforeAll(async () => {
    const setup = await setupTestApp({
      overrideProviders: [
        { provide: RepositoryService, useValue: mockRepositoryService },
        { provide: NotificationsService, useValue: { enqueuePush: enqueuePushSpy } },
      ],
    });
    app = setup.app;
    jwtService = setup.moduleFixture.get(JwtService);
  });

  beforeEach(() => {
    ticketStore = [];
    historyStore = [];
    ipStore = [
      {
        id: '55555555-5555-4555-8555-555555555555',
        address: '10.0.0.10',
        status: 'FREE',
        isArchived: true,
        customerId: null,
        notes: 'Archived should be skipped',
        createdAt: new Date('2026-12-19T00:00:00.000Z'),
        updatedAt: new Date('2026-12-19T00:00:00.000Z'),
      },
      {
        id: '66666666-6666-4666-8666-666666666666',
        address: '10.0.0.20',
        status: 'FREE',
        isArchived: false,
        customerId: null,
        notes: null,
        createdAt: new Date('2026-12-19T00:00:00.000Z'),
        updatedAt: new Date('2026-12-19T00:00:00.000Z'),
      },
    ];
    ipHistoryStore = [];
    enqueuePushSpy.mockClear();
  });

  afterAll(async () => {
    await app.close();
  });

  it('runs create -> assign -> start -> cancel flow and records status history', async () => {
    const csHeader = getAuthHeader(jwtService, Role.CS);
    const adminHeader = getAuthHeader(jwtService, Role.ADMIN);

    const createRes = await request(app.getHttpServer())
      .post('/tickets')
      .set(csHeader)
      .send({
        customerId: CUSTOMER_ID,
        type: 'TECHNICAL_ISSUE',
        description: 'Fiber outage',
      })
      .expect(201);

    const created = envelopeData<TicketDto>(createRes);
    expect(created.priority).toBe('HIGH');
    expect(created.status).toBe('PENDING');

    // Cannot skip PENDING -> IN_PROGRESS
    await request(app.getHttpServer())
      .post(`/tickets/${created.id}/start`)
      .set(adminHeader)
      .expect(400);

    // Assign to TECH_1
    const assignRes = await request(app.getHttpServer())
      .post(`/tickets/${created.id}/assign`)
      .set(csHeader)
      .send({ technicianId: TECH_1_ID })
      .expect(200);
    expect(envelopeData<TicketDto>(assignRes).status).toBe('ASSIGNED');

    // Start (admin allowed for transition check)
    const startRes = await request(app.getHttpServer())
      .post(`/tickets/${created.id}/start`)
      .set(adminHeader)
      .expect(200);
    expect(envelopeData<TicketDto>(startRes).status).toBe('IN_PROGRESS');

    // Cancel requires non-blank reason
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

    // Cannot mutate terminal CANCELLED ticket
    await request(app.getHttpServer())
      .post(`/tickets/${created.id}/assign`)
      .set(csHeader)
      .send({ technicianId: TECH_2_ID })
      .expect(400);

    // History captured every step
    const detailRes = await request(app.getHttpServer())
      .get(`/tickets/${created.id}`)
      .set(csHeader)
      .expect(200);
    expect(envelopeData<TicketDto>(detailRes).statusHistory?.length).toBe(4);
  });

  it('rejects missing JWT (401) and WAREHOUSE_STAFF (403)', async () => {
    await request(app.getHttpServer()).get('/tickets').expect(401);
    const staffHeader = getAuthHeader(jwtService, Role.WAREHOUSE_STAFF);
    await request(app.getHttpServer()).get('/tickets').set(staffHeader).expect(403);
  });

  it('auto-scopes GET /tickets for TECHNICIAN and returns 403 on another technician detail', async () => {
    const csHeader = getAuthHeader(jwtService, Role.CS);
    const tech1Header = getAuthHeader(jwtService, Role.TECHNICIAN, TECH_1_ID);

    // Ticket 1 assigned to TECH_1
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

    // Ticket 2 assigned to TECH_2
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

    // Even when requesting TECH_2's tickets, TECH_1 only receives their own
    const listRes = await request(app.getHttpServer())
      .get(`/tickets?assignedTechnicianId=${TECH_2_ID}`)
      .set(tech1Header)
      .expect(200);
    const listData = envelopeData<{ items: TicketDto[]; total: number }>(listRes);
    expect(listData.total).toBe(1);
    expect(listData.items[0].id).toBe(t1.id);

    // TECH_1 cannot view TECH_2's ticket detail
    await request(app.getHttpServer()).get(`/tickets/${t2.id}`).set(tech1Header).expect(403);
  });

  it('resets IN_PROGRESS ticket on reassign, clears startedAt, keeps assignedIpId, and enqueues pushes', async () => {
    const csHeader = getAuthHeader(jwtService, Role.CS);
    const adminHeader = getAuthHeader(jwtService, Role.ADMIN);

    const createRes = await request(app.getHttpServer())
      .post('/tickets')
      .set(csHeader)
      .send({ customerId: CUSTOMER_ID, type: 'INSTALLATION', description: 'Reassign me' })
      .expect(201);
    const created = envelopeData<TicketDto>(createRes);

    await request(app.getHttpServer())
      .post(`/tickets/${created.id}/assign`)
      .set(csHeader)
      .send({ technicianId: TECH_1_ID })
      .expect(200);

    await request(app.getHttpServer())
      .post(`/tickets/${created.id}/start`)
      .set(adminHeader)
      .expect(200);

    // Simulate an already-allocated IP on the IN_PROGRESS ticket
    const stored = ticketStore.find((t) => t.id === created.id)!;
    stored.assignedIpId = '44444444-4444-4444-8444-444444444444';

    const reassignRes = await request(app.getHttpServer())
      .post(`/tickets/${created.id}/assign`)
      .set(csHeader)
      .send({ technicianId: TECH_2_ID, reason: 'Tech 1 emergency' })
      .expect(200);

    const reassigned = envelopeData<TicketDto>(reassignRes);
    expect(reassigned.status).toBe('ASSIGNED');
    expect(reassigned.assignedTechnicianId).toBe(TECH_2_ID);
    expect(reassigned.startedAt).toBeNull();
    expect(reassigned.assignedIpId).toBe('44444444-4444-4444-8444-444444444444');
    expect(enqueuePushSpy).toHaveBeenCalledWith([
      expect.objectContaining({ recipientUserId: TECH_1_ID, type: 'TICKET_REASSIGNED_OUT' }),
      expect.objectContaining({ recipientUserId: TECH_2_ID, type: 'TICKET_REASSIGNED_IN' }),
    ]);
  });

  it('supports unassign (ASSIGNED -> PENDING) and complete (IN_PROGRESS -> COMPLETED)', async () => {
    const csHeader = getAuthHeader(jwtService, Role.CS);
    const adminHeader = getAuthHeader(jwtService, Role.ADMIN);

    const createRes = await request(app.getHttpServer())
      .post('/tickets')
      .set(csHeader)
      .send({ customerId: CUSTOMER_ID, type: 'COMPLAINT', description: 'Slow speed' })
      .expect(201);
    const created = envelopeData<TicketDto>(createRes);
    expect(created.priority).toBe('MEDIUM');

    await request(app.getHttpServer())
      .post(`/tickets/${created.id}/assign`)
      .set(csHeader)
      .send({ technicianId: TECH_1_ID })
      .expect(200);

    const unassignRes = await request(app.getHttpServer())
      .post(`/tickets/${created.id}/unassign`)
      .set(csHeader)
      .expect(200);
    expect(envelopeData<TicketDto>(unassignRes).status).toBe('PENDING');

    await request(app.getHttpServer())
      .post(`/tickets/${created.id}/assign`)
      .set(csHeader)
      .send({ technicianId: TECH_1_ID })
      .expect(200);

    await request(app.getHttpServer())
      .post(`/tickets/${created.id}/start`)
      .set(adminHeader)
      .expect(200);

    const completeRes = await request(app.getHttpServer())
      .post(`/tickets/${created.id}/complete`)
      .set(adminHeader)
      .send({ notes: 'Fixed signal' })
      .expect(200);
    expect(envelopeData<TicketDto>(completeRes).status).toBe('COMPLETED');
  });

  it('allocates IP idempotently, skips archived IPs, enforces TECHNICIAN-only, and auto-releases on cancel (A4)', async () => {
    const csHeader = getAuthHeader(jwtService, Role.CS);
    const tech1Header = getAuthHeader(jwtService, Role.TECHNICIAN, TECH_1_ID);

    const createRes = await request(app.getHttpServer())
      .post('/tickets')
      .set(csHeader)
      .send({ customerId: CUSTOMER_ID, type: 'INSTALLATION', description: 'Install IP' })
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

    // CS cannot allocate IP (TECHNICIAN only)
    await request(app.getHttpServer())
      .post(`/tickets/${ticket.id}/allocate-ip`)
      .set(csHeader)
      .expect(403);

    // First call allocates non-archived 10.0.0.20 (skips archived 10.0.0.10)
    const firstRes = await request(app.getHttpServer())
      .post(`/tickets/${ticket.id}/allocate-ip`)
      .set(tech1Header)
      .expect(200);
    const first = envelopeData<AllocateTicketIpResponseDto>(firstRes);
    expect(first.alreadyAllocated).toBe(false);
    expect(first.ipAddress.address).toBe('10.0.0.20');
    expect(first.ipAddress.status).toBe('RESERVED');

    // Second call is idempotent
    const secondRes = await request(app.getHttpServer())
      .post(`/tickets/${ticket.id}/allocate-ip`)
      .set(tech1Header)
      .expect(200);
    const second = envelopeData<AllocateTicketIpResponseDto>(secondRes);
    expect(second.alreadyAllocated).toBe(true);
    expect(second.ipAddress.id).toBe(first.ipAddress.id);
    expect(ipHistoryStore.filter((h) => h.action === 'RESERVE')).toHaveLength(1);

    // Cancel auto-releases the IP back to FREE and logs RELEASE
    const cancelRes = await request(app.getHttpServer())
      .post(`/tickets/${ticket.id}/cancel`)
      .set(csHeader)
      .send({ reason: 'Customer cancelled' })
      .expect(200);
    expect(envelopeData<TicketDto>(cancelRes).assignedIpId).toBeNull();
    expect(ipStore.find((ip) => ip.id === first.ipAddress.id)?.status).toBe('FREE');
    expect(ipHistoryStore.filter((h) => h.action === 'RELEASE')).toHaveLength(1);
  });
});
