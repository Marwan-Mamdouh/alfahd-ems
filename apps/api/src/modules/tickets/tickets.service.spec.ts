import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Role } from '@alfahd/types';
import type { Customer, Ticket, User } from '../../database/schema/index.js';
import type { JwtUser } from '../../auth/strategies/jwt.strategy.js';
import type { NotificationsService } from '../../notifications/notifications.service.js';
import type { IpService } from '../ip-management/ip.service.js';
import type { RepositoryService } from '../repository/repository.service.js';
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

function makeCustomer(overrides: Partial<Customer> = {}): Customer {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Ahmed Hassan',
    phone: '+201001234567',
    address: '15 Tahrir St, Cairo',
    gpsLat: 30.0444,
    gpsLng: 31.2357,
    status: 'ACTIVE',
    createdAt: new Date('2026-12-19T00:00:00.000Z'),
    updatedAt: new Date('2026-12-19T00:00:00.000Z'),
    ...overrides,
  };
}

function makeTechUser(id: string, overrides: Partial<User> = {}): User {
  return {
    id,
    name: 'Tech User',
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
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
    ...overrides,
  };
}

function makeTicket(overrides: Partial<Ticket> = {}): Ticket {
  return {
    id: 'dddd1111-1111-4111-8111-111111111111',
    ticketNumber: 'TCK-20261219-0001',
    customerId: '11111111-1111-4111-8111-111111111111',
    type: 'INSTALLATION',
    priority: 'MEDIUM',
    status: 'PENDING',
    description: 'New install',
    assignedTechnicianId: null,
    assignedRouterId: null,
    assignedIpId: null,
    assignedAt: null,
    startedAt: null,
    completedAt: null,
    cancelledAt: null,
    cancellationReason: null,
    cancelledBy: null,
    customerRating: null,
    ratingFeedback: null,
    ratedBy: null,
    ratedAt: null,
    createdByUserId: CS_USER.userId,
    createdAt: new Date('2026-12-19T08:00:00.000Z'),
    updatedAt: new Date('2026-12-19T08:00:00.000Z'),
    ...overrides,
  };
}

describe('TicketsService', () => {
  const customersRepo = { findById: vi.fn() };
  const usersRepo = { findById: vi.fn() };
  const ticketsRepo = {
    getNextTicketSequenceForDatePrefix: vi.fn(),
    create: vi.fn(),
    findById: vi.fn(),
    findByIdForUpdate: vi.fn(),
    updateTicket: vi.fn(),
    findManyWithPagination: vi.fn(),
    insertStatusHistory: vi.fn(),
    findStatusHistoryByTicketId: vi.fn(),
    findPhotosByTicketId: vi.fn(),
    supersedeOpenSuggestionsForTicket: vi.fn(),
  };
  const ipRepo = {
    findById: vi.fn(),
  };
  const notifications = {
    enqueuePush: vi.fn(),
  };
  const ipService = {
    allocateForTicket: vi.fn(),
    bindCustomer: vi.fn(),
    releaseInTx: vi.fn(),
  };

  let service: TicketsService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new TicketsService(
      {
        transaction: async (cb: (tx: unknown) => Promise<unknown>) => cb({}),
        customers: customersRepo,
        users: usersRepo,
        tickets: ticketsRepo,
        ip: ipRepo,
      } as unknown as RepositoryService,
      notifications as unknown as NotificationsService,
      ipService as unknown as IpService,
    );
  });

  describe('helpers', () => {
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
  });

  describe('createTicket', () => {
    it('creates a PENDING ticket with default outage priority and initial audit entry', async () => {
      const customer = makeCustomer();
      customersRepo.findById.mockResolvedValue(customer);
      ticketsRepo.getNextTicketSequenceForDatePrefix.mockResolvedValue(7);
      ticketsRepo.create.mockImplementation(async (data) =>
        makeTicket({ ...data, id: 'new-ticket-id' }),
      );

      const result = await service.createTicket(
        {
          customerId: customer.id,
          type: 'TECHNICAL_ISSUE',
          description: 'No internet',
        },
        CS_USER,
      );

      expect(result.status).toBe('PENDING');
      expect(result.priority).toBe('HIGH');
      expect(result.ticketNumber).toMatch(/^TCK-\d{8}-0007$/);
      expect(ticketsRepo.insertStatusHistory).toHaveBeenCalledWith(
        expect.objectContaining({
          ticketId: 'new-ticket-id',
          fromStatus: 'PENDING',
          toStatus: 'PENDING',
          changedBy: CS_USER.userId,
        }),
        expect.anything(),
      );
    });

    it('throws NotFoundException when customer does not exist', async () => {
      customersRepo.findById.mockResolvedValue(null);

      await expect(
        service.createTicket(
          { customerId: 'missing', type: 'INSTALLATION', description: 'Install' },
          CS_USER,
        ),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('findAll & findById technician scoping', () => {
    it('forces assignedTechnicianId to currentUser.userId for TECHNICIAN', async () => {
      ticketsRepo.findManyWithPagination.mockResolvedValue({ items: [], total: 0 });

      await service.findAll({ assignedTechnicianId: TECH_2.userId, page: 1, limit: 10 }, TECH_1);

      expect(ticketsRepo.findManyWithPagination).toHaveBeenCalledWith(
        expect.objectContaining({ assignedTechnicianId: TECH_1.userId }),
      );
    });

    it('throws 403 when TECHNICIAN views another technician ticket', async () => {
      ticketsRepo.findById.mockResolvedValue(makeTicket({ assignedTechnicianId: TECH_2.userId }));

      await expect(service.findById('t-1', TECH_1)).rejects.toThrow(ForbiddenException);
    });
  });

  describe('assign (including IN_PROGRESS reassignment)', () => {
    it('resets IN_PROGRESS ticket to ASSIGNED, clears startedAt, keeps assignedIpId, and enqueues pushes', async () => {
      const existing = makeTicket({
        status: 'IN_PROGRESS',
        assignedTechnicianId: TECH_1.userId,
        assignedIpId: 'ip-123',
        startedAt: new Date('2026-12-19T09:00:00.000Z'),
      });
      usersRepo.findById.mockResolvedValue(makeTechUser(TECH_2.userId));
      ticketsRepo.findByIdForUpdate.mockResolvedValue(existing);
      ticketsRepo.updateTicket.mockResolvedValue({
        ...existing,
        status: 'ASSIGNED',
        assignedTechnicianId: TECH_2.userId,
        startedAt: null,
      });
      notifications.enqueuePush.mockResolvedValue(undefined);

      const result = await service.assign(existing.id, { technicianId: TECH_2.userId }, CS_USER);

      expect(result.status).toBe('ASSIGNED');
      expect(result.assignedIpId).toBe('ip-123');
      expect(result.startedAt).toBeNull();
      expect(ticketsRepo.updateTicket).toHaveBeenCalledWith(
        existing.id,
        expect.objectContaining({
          status: 'ASSIGNED',
          assignedTechnicianId: TECH_2.userId,
          startedAt: null,
        }),
        expect.anything(),
      );
      expect(ticketsRepo.supersedeOpenSuggestionsForTicket).toHaveBeenCalledWith(
        existing.id,
        expect.anything(),
      );
      expect(notifications.enqueuePush).toHaveBeenCalledWith([
        expect.objectContaining({ recipientUserId: TECH_1.userId, type: 'TICKET_REASSIGNED_OUT' }),
        expect.objectContaining({ recipientUserId: TECH_2.userId, type: 'TICKET_REASSIGNED_IN' }),
      ]);
    });

    it('enqueues URGENT_ASSIGNED when initially assigning an URGENT ticket and swallows contract-pending 503', async () => {
      const existing = makeTicket({ status: 'PENDING', priority: 'URGENT' });
      usersRepo.findById.mockResolvedValue(makeTechUser(TECH_1.userId));
      ticketsRepo.findByIdForUpdate.mockResolvedValue(existing);
      ticketsRepo.updateTicket.mockResolvedValue({
        ...existing,
        status: 'ASSIGNED',
        assignedTechnicianId: TECH_1.userId,
      });
      notifications.enqueuePush.mockRejectedValue(
        new ServiceUnavailableException({ code: 'contract-pending', message: 'stub' }),
      );

      const result = await service.assign(existing.id, { technicianId: TECH_1.userId }, CS_USER);
      expect(result.status).toBe('ASSIGNED');
      expect(notifications.enqueuePush).toHaveBeenCalledWith([
        expect.objectContaining({ recipientUserId: TECH_1.userId, type: 'URGENT_ASSIGNED' }),
      ]);
    });

    it('rejects non-ACTIVE technician with ConflictException', async () => {
      usersRepo.findById.mockResolvedValue(makeTechUser(TECH_2.userId, { status: 'ON_LEAVE' }));

      await expect(service.assign('t-1', { technicianId: TECH_2.userId }, CS_USER)).rejects.toThrow(
        ConflictException,
      );
    });
  });

  describe('strict transitions', () => {
    it('rejects starting a PENDING ticket (400)', async () => {
      ticketsRepo.findByIdForUpdate.mockResolvedValue(makeTicket({ status: 'PENDING' }));

      await expect(service.start('t-1', TECH_1)).rejects.toThrow(BadRequestException);
    });

    it('rejects completing a PENDING ticket (400)', async () => {
      ticketsRepo.findByIdForUpdate.mockResolvedValue(makeTicket({ status: 'PENDING' }));

      await expect(service.complete('t-1', {}, TECH_1)).rejects.toThrow(BadRequestException);
    });

    it('rejects cancelling with blank reason (400)', async () => {
      await expect(service.cancel('t-1', { reason: '   ' }, CS_USER)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('rejects cancelling a COMPLETED ticket (400)', async () => {
      ticketsRepo.findByIdForUpdate.mockResolvedValue(makeTicket({ status: 'COMPLETED' }));

      await expect(service.cancel('t-1', { reason: 'too late' }, CS_USER)).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('allocateIp & cancel auto-release (A4)', () => {
    const ipRow = {
      id: 'ip-11111111-1111-4111-8111-111111111111',
      address: '10.0.0.1',
      status: 'RESERVED' as const,
      isArchived: false,
      customerId: null,
      notes: null,
      createdAt: new Date('2026-12-19T00:00:00.000Z'),
      updatedAt: new Date('2026-12-19T00:00:00.000Z'),
    };

    it('allocates a FREE IP on first call and stores assignedIpId', async () => {
      const ticket = makeTicket({
        type: 'INSTALLATION',
        status: 'IN_PROGRESS',
        assignedTechnicianId: TECH_1.userId,
        assignedIpId: null,
      });
      ticketsRepo.findByIdForUpdate.mockResolvedValue(ticket);
      ipService.allocateForTicket.mockResolvedValue({
        ticketId: ticket.id,
        ipAddress: {
          ...ipRow,
          createdAt: ipRow.createdAt.toISOString(),
          updatedAt: ipRow.updatedAt.toISOString(),
        },
        alreadyAllocated: false,
      });

      const res = await service.allocateIp(ticket.id, TECH_1);
      expect(res.alreadyAllocated).toBe(false);
      expect(res.ipAddress.address).toBe('10.0.0.1');
      expect(ticketsRepo.updateTicket).toHaveBeenCalledWith(
        ticket.id,
        { assignedIpId: ipRow.id },
        expect.anything(),
      );
    });

    it('returns existing allocation idempotently without consuming another IP', async () => {
      const ticket = makeTicket({
        type: 'INSTALLATION',
        status: 'IN_PROGRESS',
        assignedTechnicianId: TECH_1.userId,
        assignedIpId: ipRow.id,
      });
      ticketsRepo.findByIdForUpdate.mockResolvedValue(ticket);
      ipRepo.findById.mockResolvedValue(ipRow);

      const res = await service.allocateIp(ticket.id, TECH_1);
      expect(res.alreadyAllocated).toBe(true);
      expect(res.ipAddress.id).toBe(ipRow.id);
      expect(ipService.allocateForTicket).not.toHaveBeenCalled();
    });

    it('rejects non-INSTALLATION ticket with TICKET_TYPE_NOT_ELIGIBLE', async () => {
      ticketsRepo.findByIdForUpdate.mockResolvedValue(
        makeTicket({
          type: 'MAINTENANCE',
          status: 'IN_PROGRESS',
          assignedTechnicianId: TECH_1.userId,
        }),
      );

      await expect(service.allocateIp('t-1', TECH_1)).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'TICKET_TYPE_NOT_ELIGIBLE' }),
      });
    });

    it('rejects non-IN_PROGRESS ticket with TICKET_NOT_IN_PROGRESS', async () => {
      ticketsRepo.findByIdForUpdate.mockResolvedValue(
        makeTicket({
          type: 'INSTALLATION',
          status: 'ASSIGNED',
          assignedTechnicianId: TECH_1.userId,
        }),
      );

      await expect(service.allocateIp('t-1', TECH_1)).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'TICKET_NOT_IN_PROGRESS' }),
      });
    });

    it('rejects wrong technician with ForbiddenException', async () => {
      ticketsRepo.findByIdForUpdate.mockResolvedValue(
        makeTicket({
          type: 'INSTALLATION',
          status: 'IN_PROGRESS',
          assignedTechnicianId: TECH_2.userId,
        }),
      );

      await expect(service.allocateIp('t-1', TECH_1)).rejects.toThrow(ForbiddenException);
    });

    it('auto-releases reserved IP and clears assignedIpId on cancel', async () => {
      const ticket = makeTicket({ status: 'IN_PROGRESS', assignedIpId: ipRow.id });
      ticketsRepo.findByIdForUpdate.mockResolvedValue(ticket);
      ticketsRepo.updateTicket.mockResolvedValue({
        ...ticket,
        status: 'CANCELLED',
        assignedIpId: null,
      });

      await service.cancel(ticket.id, { reason: 'Customer cancelled' }, CS_USER);

      expect(ipService.releaseInTx).toHaveBeenCalledWith(
        ipRow.id,
        CS_USER.userId,
        expect.stringContaining(ticket.ticketNumber),
        expect.anything(),
      );
      expect(ticketsRepo.updateTicket).toHaveBeenCalledWith(
        ticket.id,
        expect.objectContaining({ status: 'CANCELLED', assignedIpId: null }),
        expect.anything(),
      );
    });
  });
});
