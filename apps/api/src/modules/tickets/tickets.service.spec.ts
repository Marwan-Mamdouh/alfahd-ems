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
import type { StorageService } from '../../storage/storage.interface.js';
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
  const ticketPhotosRepo = {
    create: vi.fn(),
    findByTicketId: vi.fn(),
    countByTicketId: vi.fn(),
  };
  const notifications = {
    enqueuePush: vi.fn(),
  };
  const storage = {
    uploadFile: vi.fn(),
    deleteFile: vi.fn(),
    getOptimizedUrl: vi.fn(),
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
        ticketPhotos: ticketPhotosRepo,
      } as unknown as RepositoryService,
      notifications as unknown as NotificationsService,
      storage as unknown as StorageService,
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

  describe('completion photos & INSTALLATION guard (A3)', () => {
    const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

    it('rejects files larger than 5 MB with FILE_TOO_LARGE without calling storage', async () => {
      ticketsRepo.findById.mockResolvedValue(
        makeTicket({ status: 'IN_PROGRESS', assignedTechnicianId: TECH_1.userId }),
      );
      const oversize = 5 * 1024 * 1024 + 1;

      await expect(
        service.uploadPhoto(
          't-1',
          { buffer: Buffer.alloc(16), mimetype: 'image/png', size: oversize },
          TECH_1,
        ),
      ).rejects.toThrow(BadRequestException);
      expect(storage.uploadFile).not.toHaveBeenCalled();
    });

    it('rejects spoofed MIME / invalid magic bytes without calling storage', async () => {
      ticketsRepo.findById.mockResolvedValue(
        makeTicket({ status: 'IN_PROGRESS', assignedTechnicianId: TECH_1.userId }),
      );

      await expect(
        service.uploadPhoto(
          't-1',
          { buffer: Buffer.from('not-an-image'), mimetype: 'image/png', size: 12 },
          TECH_1,
        ),
      ).rejects.toThrow(BadRequestException);
      expect(storage.uploadFile).not.toHaveBeenCalled();
    });

    it('rejects non-assigned technician with 403', async () => {
      ticketsRepo.findById.mockResolvedValue(
        makeTicket({ status: 'IN_PROGRESS', assignedTechnicianId: TECH_2.userId }),
      );

      await expect(
        service.uploadPhoto(
          't-1',
          { buffer: validPng, mimetype: 'image/png', size: validPng.length },
          TECH_1,
        ),
      ).rejects.toThrow(ForbiddenException);
      expect(storage.uploadFile).not.toHaveBeenCalled();
    });

    it('cleans up uploaded file from storage if DB insert fails', async () => {
      ticketsRepo.findById.mockResolvedValue(
        makeTicket({ status: 'IN_PROGRESS', assignedTechnicianId: TECH_1.userId }),
      );
      storage.uploadFile.mockResolvedValue({
        publicId: 'tickets/t-1/photos/abc',
        url: 'https://cdn.example.com/abc.png',
      });
      storage.deleteFile.mockResolvedValue(undefined);
      ticketPhotosRepo.create.mockRejectedValue(new Error('DB failure'));

      await expect(
        service.uploadPhoto(
          't-1',
          { buffer: validPng, mimetype: 'image/png', size: validPng.length },
          TECH_1,
        ),
      ).rejects.toThrow('DB failure');
      expect(storage.deleteFile).toHaveBeenCalledWith('tickets/t-1/photos/abc');
    });

    it('rejects completing INSTALLATION ticket with 0 photos (PHOTO_REQUIRED_FOR_INSTALLATION)', async () => {
      ticketsRepo.findByIdForUpdate.mockResolvedValue(
        makeTicket({
          type: 'INSTALLATION',
          status: 'IN_PROGRESS',
          assignedTechnicianId: TECH_1.userId,
        }),
      );
      ticketPhotosRepo.countByTicketId.mockResolvedValue(0);

      await expect(service.complete('t-1', {}, TECH_1)).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'PHOTO_REQUIRED_FOR_INSTALLATION' }),
      });
    });

    it('allows completing MAINTENANCE ticket with 0 photos', async () => {
      const ticket = makeTicket({
        type: 'MAINTENANCE',
        status: 'IN_PROGRESS',
        assignedTechnicianId: TECH_1.userId,
      });
      ticketsRepo.findByIdForUpdate.mockResolvedValue(ticket);
      ticketsRepo.updateTicket.mockResolvedValue({ ...ticket, status: 'COMPLETED' });

      const result = await service.complete(ticket.id, {}, TECH_1);
      expect(result.status).toBe('COMPLETED');
      expect(ticketPhotosRepo.countByTicketId).not.toHaveBeenCalled();
    });
  });
});
