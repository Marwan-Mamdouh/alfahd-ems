import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Role } from '@alfahd/types';
import type { Db } from '../../database/database.module.js';
import { customers, users, warehouses } from '../../database/schema/index.js';
import type { JwtUser } from '../../auth/strategies/jwt.strategy.js';
import { CustomersService } from '../customers/customers.service.js';
import type { EmailService } from '../../email/email.service.js';
import type { NotificationsService } from '../../notifications/notifications.service.js';
import type { SessionService } from '../../redis/session.service.js';
import { UsersService } from '../../users/users.service.js';
import { createPgliteTestDb, type PgliteTestDb } from '../../../test/helpers/pglite-db.js';
import {
  TicketsService,
  formatCairoTicketDatePrefix,
  resolveDefaultPriority,
} from './tickets.service.js';

const CS_USER: JwtUser = {
  userId: 'aaaa1111-1111-4111-8111-111111111111',
  email: 'cs@alfahd.local',
  role: Role.CS,
  tokenId: 'tok-cs',
};

const TECH_1: JwtUser = {
  userId: 'bbbb1111-1111-4111-8111-111111111111',
  email: 'tech1@alfahd.local',
  role: Role.TECHNICIAN,
  tokenId: 'tok-tech1',
};

const TECH_2: JwtUser = {
  userId: 'cccc1111-1111-4111-8111-111111111111',
  email: 'tech2@alfahd.local',
  role: Role.TECHNICIAN,
  tokenId: 'tok-tech2',
};

const CUSTOMER_ID = '11111111-1111-4111-8111-111111111111';
const WAREHOUSE_ID = '44444444-4444-4444-8444-444444444444';

describe('TicketsService (PGLite)', () => {
  let testDb: PgliteTestDb;
  let service: TicketsService;
  const enqueuePush = vi.fn();

  beforeAll(async () => {
    testDb = await createPgliteTestDb();
    service = new TicketsService(
      testDb.db as unknown as Db,
      { enqueuePush } as unknown as NotificationsService,
      new CustomersService(testDb.db as unknown as Db),
      new UsersService(testDb.db as unknown as Db, {} as EmailService, {} as SessionService),
    );
  });

  beforeEach(async () => {
    vi.clearAllMocks();
    await testDb.reset();

    const db = testDb.db as unknown as Db;
    await db.insert(warehouses).values({
      id: WAREHOUSE_ID,
      name: 'Main Warehouse',
      isActive: true,
    });

    await db.insert(users).values([
      {
        id: CS_USER.userId,
        name: 'CS User',
        email: CS_USER.email,
        passwordHash: 'hash',
        role: Role.CS,
        department: 'CUSTOMER_SERVICE',
        status: 'ACTIVE',
        isActive: true,
      },
      {
        id: TECH_1.userId,
        name: 'Tech One',
        email: TECH_1.email,
        passwordHash: 'hash',
        role: Role.TECHNICIAN,
        department: 'TECHNICAL',
        status: 'ACTIVE',
        isActive: true,
        assignedWarehouseId: WAREHOUSE_ID,
      },
      {
        id: TECH_2.userId,
        name: 'Tech Two',
        email: TECH_2.email,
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
    await testDb?.close();
  });

  it('resolves outage default priorities to HIGH and others to MEDIUM', () => {
    expect(resolveDefaultPriority('TECHNICAL_ISSUE')).toBe('HIGH');
    expect(resolveDefaultPriority('MAINTENANCE')).toBe('HIGH');
    expect(resolveDefaultPriority('INSTALLATION')).toBe('MEDIUM');
    expect(resolveDefaultPriority('COMPLAINT')).toBe('MEDIUM');
  });

  it('formats ticket prefix using Africa/Cairo date', () => {
    const prefix = formatCairoTicketDatePrefix(new Date('2026-12-19T23:30:00.000Z'));
    expect(prefix).toBe('TCK-20261220-');
  });

  it('creates PENDING ticket with default outage priority and initial audit entry', async () => {
    const created = await service.createTicket(
      { customerId: CUSTOMER_ID, type: 'TECHNICAL_ISSUE', description: 'No internet' },
      CS_USER,
    );

    expect(created.status).toBe('PENDING');
    expect(created.priority).toBe('HIGH');
    expect(created.ticketNumber).toMatch(/^TCK-\d{8}-0001$/);

    const detail = await service.findById(created.id, CS_USER);
    expect(detail.statusHistory).toHaveLength(1);
    expect(detail.statusHistory?.[0].toStatus).toBe('PENDING');
  });

  it('throws NotFoundException when customer does not exist', async () => {
    await expect(
      service.createTicket(
        {
          customerId: '99999999-9999-4999-8999-999999999999',
          type: 'INSTALLATION',
          description: 'Install',
        },
        CS_USER,
      ),
    ).rejects.toThrow(NotFoundException);
  });

  it('resets IN_PROGRESS ticket on reassign, clears startedAt, and enqueues dual pushes', async () => {
    const created = await service.createTicket(
      { customerId: CUSTOMER_ID, type: 'INSTALLATION', description: 'Install' },
      CS_USER,
    );
    await service.assign(created.id, { technicianId: TECH_1.userId }, CS_USER);
    await service.start(created.id, TECH_1);

    enqueuePush.mockResolvedValue(undefined);
    const reassigned = await service.assign(created.id, { technicianId: TECH_2.userId }, CS_USER);

    expect(reassigned.status).toBe('ASSIGNED');
    expect(reassigned.startedAt).toBeNull();
    expect(reassigned.assignedTechnicianId).toBe(TECH_2.userId);
    expect(enqueuePush).toHaveBeenCalledWith([
      expect.objectContaining({ recipientUserId: TECH_1.userId, type: 'TICKET_REASSIGNED_OUT' }),
      expect.objectContaining({ recipientUserId: TECH_2.userId, type: 'TICKET_REASSIGNED_IN' }),
    ]);
  });

  it('swallows contract-pending 503 on URGENT_ASSIGNED push', async () => {
    const created = await service.createTicket(
      { customerId: CUSTOMER_ID, type: 'MAINTENANCE', priority: 'URGENT', description: 'Outage' },
      CS_USER,
    );
    enqueuePush.mockRejectedValue(
      new ServiceUnavailableException({ code: 'contract-pending', message: 'stub' }),
    );

    const assigned = await service.assign(created.id, { technicianId: TECH_1.userId }, CS_USER);
    expect(assigned.status).toBe('ASSIGNED');
  });

  it('enforces technician scoping, strict transitions, and ACTIVE technician check', async () => {
    const t1 = await service.createTicket(
      { customerId: CUSTOMER_ID, type: 'INSTALLATION', description: 'Tech 1' },
      CS_USER,
    );
    await expect(service.start(t1.id, TECH_1)).rejects.toThrow(ForbiddenException);
    await expect(service.complete(t1.id, {}, TECH_1)).rejects.toThrow(ForbiddenException);
    await expect(service.cancel(t1.id, { reason: '   ' }, CS_USER)).rejects.toThrow(
      BadRequestException,
    );

    await service.assign(t1.id, { technicianId: TECH_1.userId }, CS_USER);
    await expect(service.complete(t1.id, {}, TECH_1)).rejects.toThrow(BadRequestException);
    await expect(service.findById(t1.id, TECH_2)).rejects.toThrow(ForbiddenException);
    await expect(service.start(t1.id, TECH_2)).rejects.toThrow(ForbiddenException);
    await expect(service.complete(t1.id, {}, TECH_2)).rejects.toThrow(ForbiddenException);

    const list = await service.findAll({ assignedTechnicianId: TECH_1.userId }, TECH_2);
    expect(list.total).toBe(0);

    await (testDb.db as unknown as Db).insert(users).values({
      id: 'dddd1111-1111-4111-8111-111111111111',
      name: 'On Leave Tech',
      email: 'leave@alfahd.local',
      passwordHash: 'hash',
      role: Role.TECHNICIAN,
      department: 'TECHNICAL',
      status: 'ON_LEAVE',
      isActive: true,
    });
    await expect(
      service.assign(t1.id, { technicianId: 'dddd1111-1111-4111-8111-111111111111' }, CS_USER),
    ).rejects.toThrow(ConflictException);
  });

  it('generates sequential 0001 -> 0002 numbers and covers unassign, complete, and cancel', async () => {
    const t1 = await service.createTicket(
      { customerId: CUSTOMER_ID, type: 'MAINTENANCE', description: 'First' },
      CS_USER,
    );
    const t2 = await service.createTicket(
      { customerId: CUSTOMER_ID, type: 'INSTALLATION', description: 'Second' },
      CS_USER,
    );
    expect(t1.ticketNumber.endsWith('-0001')).toBe(true);
    expect(t2.ticketNumber.endsWith('-0002')).toBe(true);

    // unassign (ASSIGNED -> PENDING)
    await service.assign(t1.id, { technicianId: TECH_1.userId }, CS_USER);
    const unassigned = await service.unassign(t1.id, CS_USER);
    expect(unassigned.status).toBe('PENDING');
    expect(unassigned.assignedTechnicianId).toBeNull();

    // complete (IN_PROGRESS -> COMPLETED)
    await service.assign(t1.id, { technicianId: TECH_1.userId }, CS_USER);
    await service.start(t1.id, TECH_1);
    const completed = await service.complete(t1.id, { notes: 'Done' }, TECH_1);
    expect(completed.status).toBe('COMPLETED');

    // cancel (PENDING -> CANCELLED)
    const cancelled = await service.cancel(t2.id, { reason: 'Customer cancelled' }, CS_USER);
    expect(cancelled.status).toBe('CANCELLED');
    expect(cancelled.cancellationReason).toBe('Customer cancelled');
  });

  it('reassigns an ASSIGNED ticket directly with dual pushes and rejects unknown technicians', async () => {
    const t1 = await service.createTicket(
      { customerId: CUSTOMER_ID, type: 'COMPLAINT', description: 'Direct reassign' },
      CS_USER,
    );
    await expect(
      service.assign(t1.id, { technicianId: '99999999-9999-4999-8999-999999999999' }, CS_USER),
    ).rejects.toThrow(NotFoundException);

    await service.assign(t1.id, { technicianId: TECH_1.userId }, CS_USER);
    enqueuePush.mockClear();

    const reassigned = await service.assign(
      t1.id,
      { technicianId: TECH_2.userId, reason: 'Closer tech' },
      CS_USER,
    );
    expect(reassigned.status).toBe('ASSIGNED');
    expect(reassigned.startedAt).toBeNull();
    expect(reassigned.assignedTechnicianId).toBe(TECH_2.userId);
    expect(enqueuePush).toHaveBeenCalledWith([
      expect.objectContaining({ recipientUserId: TECH_1.userId, type: 'TICKET_REASSIGNED_OUT' }),
      expect.objectContaining({ recipientUserId: TECH_2.userId, type: 'TICKET_REASSIGNED_IN' }),
    ]);
  });
});
