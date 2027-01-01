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
import {
  customers,
  ipAddresses,
  ipHistory,
  products,
  routerAssignments,
  routers,
  tickets,
  ticketStatusHistory,
  users,
  warehouses,
} from '../../database/schema/index.js';
import type { JwtUser } from '../../auth/strategies/jwt.strategy.js';
import { CustomersService } from '../customers/customers.service.js';
import type { EmailService } from '../../email/email.service.js';
import type { NotificationsService } from '../../notifications/notifications.service.js';
import type { SessionService } from '../../redis/session.service.js';
import type { StorageService } from '../../storage/storage.interface.js';
import { UsersService } from '../../users/users.service.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { IpService } from '../ip-management/ip.service.js';
import { RoutersService } from '../routers/routers.service.js';
import { and, eq, isNull } from 'drizzle-orm';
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
  let routersService: RoutersService;
  let ipService: IpService;
  const enqueuePush = vi.fn();
  const storage = {
    uploadFile: vi.fn(),
    deleteFile: vi.fn(),
    getOptimizedUrl: vi.fn(),
  };

  async function seedInstallAssets(technicianId: string, serial = 'SN-A5-001') {
    const db = testDb.db as unknown as Db;
    const [prod] = await db
      .insert(products)
      .values({
        name: 'ONT Router',
        sku: `SKU-${serial}`,
        model: 'HG8245',
        category: 'ROUTER',
        isSerialized: true,
        isActive: true,
      })
      .returning();
    const router = await routersService.create(
      {
        serialNumber: serial,
        productId: prod.id,
        warehouseId: WAREHOUSE_ID,
        isNewReceipt: true,
      },
      CS_USER.userId,
    );
    await routersService.assign(router.id, { technicianId }, CS_USER.userId);
    const [ip] = await db
      .insert(ipAddresses)
      .values({ address: '10.99.0.10', status: 'FREE', isArchived: false })
      .returning();
    return { router, ip };
  }

  beforeAll(async () => {
    testDb = await createPgliteTestDb();
    const db = testDb.db as unknown as Db;
    const customersService = new CustomersService(db);
    const usersService = new UsersService(db, {} as EmailService, {} as SessionService);
    const inventoryService = new InventoryService(db, usersService);
    ipService = new IpService(db);
    routersService = new RoutersService(db, inventoryService, usersService, customersService, {
      add: vi.fn(),
    } as never);
    service = new TicketsService(
      db,
      { enqueuePush } as unknown as NotificationsService,
      storage as unknown as StorageService,
      customersService,
      usersService,
      ipService,
      routersService,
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

  describe('completion photos & INSTALLATION guard (A3)', () => {
    const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

    it('rejects files >5 MB, spoofed MIME, and non-assigned technician without calling storage', async () => {
      const created = await service.createTicket(
        { customerId: CUSTOMER_ID, type: 'INSTALLATION', description: 'Install' },
        CS_USER,
      );
      await service.assign(created.id, { technicianId: TECH_1.userId }, CS_USER);
      await service.start(created.id, TECH_1);

      await expect(
        service.uploadPhoto(
          created.id,
          {
            buffer: Buffer.alloc(16),
            mimetype: 'image/png',
            size: 5 * 1024 * 1024 + 1,
          } as Express.Multer.File,
          TECH_1,
        ),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'FILE_TOO_LARGE' }),
      });

      await expect(
        service.uploadPhoto(
          created.id,
          {
            buffer: Buffer.from('not-an-image'),
            mimetype: 'image/png',
            size: 12,
          } as Express.Multer.File,
          TECH_1,
        ),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.uploadPhoto(
          created.id,
          {
            buffer: validPng,
            mimetype: 'image/png',
            size: validPng.length,
          } as Express.Multer.File,
          TECH_2,
        ),
      ).rejects.toThrow(ForbiddenException);

      expect(storage.uploadFile).not.toHaveBeenCalled();
    });

    it('enforces PHOTO_REQUIRED_FOR_INSTALLATION on INSTALLATION and allows MAINTENANCE with 0 photos', async () => {
      const install = await service.createTicket(
        { customerId: CUSTOMER_ID, type: 'INSTALLATION', description: 'Install' },
        CS_USER,
      );
      await service.assign(install.id, { technicianId: TECH_1.userId }, CS_USER);
      await service.start(install.id, TECH_1);

      await expect(service.complete(install.id, {}, TECH_1)).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'PHOTO_REQUIRED_FOR_INSTALLATION' }),
      });

      const maint = await service.createTicket(
        { customerId: CUSTOMER_ID, type: 'MAINTENANCE', description: 'Fix' },
        CS_USER,
      );
      await service.assign(maint.id, { technicianId: TECH_1.userId }, CS_USER);
      await service.start(maint.id, TECH_1);

      const completed = await service.complete(maint.id, {}, TECH_1);
      expect(completed.status).toBe('COMPLETED');
    });

    it('supports valid multi-photo upload (PNG + JPEG) and allows INSTALLATION completion after upload', async () => {
      const validJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
      vi.mocked(storage.uploadFile)
        .mockResolvedValueOnce({ url: 'https://cdn.example.com/p1.png', publicId: 'tickets/p1' })
        .mockResolvedValueOnce({ url: 'https://cdn.example.com/p2.jpg', publicId: 'tickets/p2' });

      const install = await service.createTicket(
        { customerId: CUSTOMER_ID, type: 'INSTALLATION', description: 'Install' },
        CS_USER,
      );
      await service.assign(install.id, { technicianId: TECH_1.userId }, CS_USER);
      await service.start(install.id, TECH_1);

      const photo1 = await service.uploadPhoto(
        install.id,
        { buffer: validPng, mimetype: 'image/png', size: validPng.length } as Express.Multer.File,
        TECH_1,
      );
      const photo2 = await service.uploadPhoto(
        install.id,
        {
          buffer: validJpeg,
          mimetype: 'image/jpeg',
          size: validJpeg.length,
        } as Express.Multer.File,
        TECH_1,
      );
      expect(photo1.mimeType).toBe('image/png');
      expect(photo2.mimeType).toBe('image/jpeg');
      expect(photo2.sizeBytes).toBe(validJpeg.length);
      expect(await service.countByTicketId(install.id)).toBe(2);

      const { router } = await seedInstallAssets(TECH_1.userId, 'SN-A3-001');
      await service.allocateIp(install.id, TECH_1);

      const completed = await service.complete(install.id, { routerId: router.id }, TECH_1);
      expect(completed.status).toBe('COMPLETED');
      expect(completed.assignedRouterId).toBe(router.id);
    });

    it('rejects upload on non-IN_PROGRESS ticket and allows TECHNICAL_ISSUE / COMPLAINT with 0 photos', async () => {
      const pending = await service.createTicket(
        { customerId: CUSTOMER_ID, type: 'TECHNICAL_ISSUE', description: 'Outage' },
        CS_USER,
      );
      await service.assign(pending.id, { technicianId: TECH_1.userId }, CS_USER);
      await expect(
        service.uploadPhoto(
          pending.id,
          { buffer: validPng, mimetype: 'image/png', size: validPng.length } as Express.Multer.File,
          TECH_1,
        ),
      ).rejects.toThrow(BadRequestException);

      await service.start(pending.id, TECH_1);
      expect((await service.complete(pending.id, {}, TECH_1)).status).toBe('COMPLETED');

      const complaint = await service.createTicket(
        { customerId: CUSTOMER_ID, type: 'COMPLAINT', description: 'Slow' },
        CS_USER,
      );
      await service.assign(complaint.id, { technicianId: TECH_1.userId }, CS_USER);
      await service.start(complaint.id, TECH_1);
      expect((await service.complete(complaint.id, {}, TECH_1)).status).toBe('COMPLETED');
    });

    it('cleans up uploaded storage object when DB insert fails', async () => {
      const install = await service.createTicket(
        { customerId: CUSTOMER_ID, type: 'INSTALLATION', description: 'Install' },
        CS_USER,
      );
      await service.assign(install.id, { technicianId: TECH_1.userId }, CS_USER);
      await service.start(install.id, TECH_1);

      vi.mocked(storage.uploadFile).mockResolvedValueOnce({
        url: 'https://cdn.example.com/orphan.png',
        publicId: 'tickets/orphan',
      });
      vi.mocked(storage.deleteFile).mockResolvedValueOnce(undefined);
      const db = testDb.db as unknown as Db;
      const insertSpy = vi.spyOn(db, 'insert').mockImplementationOnce(() => {
        throw new Error('DB insert failed');
      });

      await expect(
        service.uploadPhoto(
          install.id,
          { buffer: validPng, mimetype: 'image/png', size: validPng.length } as Express.Multer.File,
          TECH_1,
        ),
      ).rejects.toThrow('DB insert failed');

      expect(storage.deleteFile).toHaveBeenCalledWith('tickets/orphan');
      insertSpy.mockRestore();
    });

    it('leaves zero ticket_photos rows and skips deleteFile when storage upload fails', async () => {
      const install = await service.createTicket(
        { customerId: CUSTOMER_ID, type: 'INSTALLATION', description: 'Install' },
        CS_USER,
      );
      await service.assign(install.id, { technicianId: TECH_1.userId }, CS_USER);
      await service.start(install.id, TECH_1);

      vi.mocked(storage.uploadFile).mockRejectedValueOnce(new Error('Storage unavailable'));

      await expect(
        service.uploadPhoto(
          install.id,
          { buffer: validPng, mimetype: 'image/png', size: validPng.length } as Express.Multer.File,
          TECH_1,
        ),
      ).rejects.toThrow('Storage unavailable');

      expect(storage.deleteFile).not.toHaveBeenCalled();
      expect(await service.countByTicketId(install.id)).toBe(0);
    });
  });

  describe('allocateIp & cancel auto-release (A4)', () => {
    it('allocates a FREE IP idempotently, skips archived IPs, and auto-releases on cancel', async () => {
      const db = testDb.db as unknown as Db;
      await db.insert(ipAddresses).values([
        { address: '10.0.0.10', status: 'FREE', isArchived: true },
        { address: '10.0.0.20', status: 'FREE', isArchived: false },
      ]);

      const ticket = await service.createTicket(
        { customerId: CUSTOMER_ID, type: 'INSTALLATION', description: 'Install IP' },
        CS_USER,
      );
      await service.assign(ticket.id, { technicianId: TECH_1.userId }, CS_USER);
      await service.start(ticket.id, TECH_1);

      const first = await service.allocateIp(ticket.id, TECH_1);
      expect(first.alreadyAllocated).toBe(false);
      expect(first.ipAddress.address).toBe('10.0.0.20');
      expect(first.ipAddress.status).toBe('RESERVED');

      const second = await service.allocateIp(ticket.id, TECH_1);
      expect(second.alreadyAllocated).toBe(true);
      expect(second.ipAddress.id).toBe(first.ipAddress.id);

      const cancelled = await service.cancel(ticket.id, { reason: 'Customer cancelled' }, CS_USER);
      expect(cancelled.assignedIpId).toBeNull();
    });

    it('rejects non-INSTALLATION, non-IN_PROGRESS, and wrong technician', async () => {
      const maint = await service.createTicket(
        { customerId: CUSTOMER_ID, type: 'MAINTENANCE', description: 'Fix' },
        CS_USER,
      );
      await service.assign(maint.id, { technicianId: TECH_1.userId }, CS_USER);
      await service.start(maint.id, TECH_1);

      await expect(service.allocateIp(maint.id, TECH_1)).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'TICKET_TYPE_NOT_ELIGIBLE' }),
      });

      const install = await service.createTicket(
        { customerId: CUSTOMER_ID, type: 'INSTALLATION', description: 'Install' },
        CS_USER,
      );
      await service.assign(install.id, { technicianId: TECH_1.userId }, CS_USER);

      await expect(service.allocateIp(install.id, TECH_1)).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'TICKET_NOT_IN_PROGRESS' }),
      });

      await service.start(install.id, TECH_1);
      await expect(service.allocateIp(install.id, TECH_2)).rejects.toThrow(ForbiddenException);
    });
  });

  describe('atomic installation close & CS rating (A5)', () => {
    const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

    async function prepareReadyInstall(serial: string) {
      vi.mocked(storage.uploadFile).mockResolvedValueOnce({
        url: `https://cdn.example.com/${serial}.png`,
        publicId: `tickets/${serial}`,
      });
      const install = await service.createTicket(
        { customerId: CUSTOMER_ID, type: 'INSTALLATION', description: 'Install A5' },
        CS_USER,
      );
      await service.assign(install.id, { technicianId: TECH_1.userId }, CS_USER);
      await service.start(install.id, TECH_1);
      await service.uploadPhoto(
        install.id,
        { buffer: validPng, mimetype: 'image/png', size: validPng.length } as Express.Multer.File,
        TECH_1,
      );
      const { router, ip } = await seedInstallAssets(TECH_1.userId, serial);
      return { install, router, ip };
    }

    it('rejects missing routerId and missing allocated IP on INSTALLATION complete', async () => {
      const { install, router } = await prepareReadyInstall('SN-A5-MISS');

      await expect(service.complete(install.id, {}, TECH_1)).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'ROUTER_REQUIRED_FOR_INSTALLATION' }),
      });

      await expect(
        service.complete(install.id, { routerId: router.id }, TECH_1),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'IP_REQUIRED_FOR_INSTALLATION' }),
      });
    });

    it('rejects router custody mismatch (wrong tech) and non-SERVICEABLE router on INSTALLATION complete', async () => {
      const db = testDb.db as unknown as Db;
      const { install } = await prepareReadyInstall('SN-A5-OWN');
      await service.allocateIp(install.id, TECH_1);

      // Router held by TECH_2 instead of TECH_1 -> 409 ROUTER_CUSTODY_MISMATCH
      const [otherProd] = await db
        .insert(products)
        .values({
          name: 'Other Router',
          sku: 'SKU-SN-A5-TECH2',
          model: 'HG8245',
          category: 'ROUTER',
          isSerialized: true,
          isActive: true,
        })
        .returning();
      const tech2Router = await routersService.create(
        {
          serialNumber: 'SN-A5-TECH2',
          productId: otherProd.id,
          warehouseId: WAREHOUSE_ID,
          isNewReceipt: true,
        },
        CS_USER.userId,
      );
      await routersService.assign(tech2Router.id, { technicianId: TECH_2.userId }, CS_USER.userId);

      await expect(
        service.complete(install.id, { routerId: tech2Router.id }, TECH_1),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'ROUTER_CUSTODY_MISMATCH' }),
      });

      // Non-SERVICEABLE router held by TECH_1 -> 409 ROUTER_NOT_SERVICEABLE
      const [dmgProd] = await db
        .insert(products)
        .values({
          name: 'Damaged Router',
          sku: 'SKU-SN-A5-DMG',
          model: 'HG8245',
          category: 'ROUTER',
          isSerialized: true,
          isActive: true,
        })
        .returning();
      const damagedRouter = await routersService.create(
        {
          serialNumber: 'SN-A5-DMG',
          productId: dmgProd.id,
          warehouseId: WAREHOUSE_ID,
          isNewReceipt: true,
        },
        CS_USER.userId,
      );
      await routersService.assign(
        damagedRouter.id,
        { technicianId: TECH_1.userId },
        CS_USER.userId,
      );
      await routersService.updateCondition(
        damagedRouter.id,
        { physicalCondition: 'DAMAGED', reason: 'Broken antenna' },
        CS_USER.userId,
      );

      await expect(
        service.complete(install.id, { routerId: damagedRouter.id }, TECH_1),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'ROUTER_NOT_SERVICEABLE' }),
      });

      // Ticket stays IN_PROGRESS
      const [reloaded] = await db.select().from(tickets).where(eq(tickets.id, install.id));
      expect(reloaded.status).toBe('IN_PROGRESS');
      expect(reloaded.assignedRouterId).toBeNull();
    });

    it('rolls back ticket, status history, router custody, and IP bind when router transition fails', async () => {
      const db = testDb.db as unknown as Db;
      const { install, router, ip } = await prepareReadyInstall('SN-A5-RFAIL');
      await service.allocateIp(install.id, TECH_1);

      const transitionSpy = vi
        .spyOn(routersService, 'transition')
        .mockRejectedValueOnce(new Error('Injected router failure'));

      await expect(service.complete(install.id, { routerId: router.id }, TECH_1)).rejects.toThrow(
        'Injected router failure',
      );
      transitionSpy.mockRestore();

      const [reloadedTicket] = await db.select().from(tickets).where(eq(tickets.id, install.id));
      expect(reloadedTicket.status).toBe('IN_PROGRESS');
      expect(reloadedTicket.assignedRouterId).toBeNull();

      const completedHistory = await db
        .select()
        .from(ticketStatusHistory)
        .where(
          and(
            eq(ticketStatusHistory.ticketId, install.id),
            eq(ticketStatusHistory.toStatus, 'COMPLETED'),
          ),
        );
      expect(completedHistory).toHaveLength(0);

      const [reloadedIp] = await db.select().from(ipAddresses).where(eq(ipAddresses.id, ip.id));
      expect(reloadedIp.customerId).toBeNull();
      const bindRows = await db
        .select()
        .from(ipHistory)
        .where(and(eq(ipHistory.ipId, ip.id), eq(ipHistory.action, 'UPDATE_METADATA')));
      expect(bindRows).toHaveLength(0);
    });

    it('rolls back ticket, status history, and router custody when IP bindCustomer fails', async () => {
      const db = testDb.db as unknown as Db;
      const { install, router } = await prepareReadyInstall('SN-A5-IFAIL');
      await service.allocateIp(install.id, TECH_1);

      const bindSpy = vi
        .spyOn(ipService, 'bindCustomer')
        .mockRejectedValueOnce(new Error('Injected IP failure'));

      await expect(service.complete(install.id, { routerId: router.id }, TECH_1)).rejects.toThrow(
        'Injected IP failure',
      );
      bindSpy.mockRestore();

      const [reloadedTicket] = await db.select().from(tickets).where(eq(tickets.id, install.id));
      expect(reloadedTicket.status).toBe('IN_PROGRESS');
      expect(reloadedTicket.assignedRouterId).toBeNull();

      const [reloadedRouter] = await db.select().from(routers).where(eq(routers.id, router.id));
      expect(reloadedRouter.status).toBe('ASSIGNED_TO_TECHNICIAN');

      const activeCustody = await db
        .select()
        .from(routerAssignments)
        .where(
          and(eq(routerAssignments.routerId, router.id), isNull(routerAssignments.releasedAt)),
        );
      expect(activeCustody).toHaveLength(1);
      expect(activeCustody[0].holderType).toBe('TECHNICIAN');
      expect(activeCustody[0].technicianId).toBe(TECH_1.userId);
    });

    it('rejects rating non-COMPLETED tickets and records rating/feedback on COMPLETED tickets', async () => {
      const { install, router } = await prepareReadyInstall('SN-A5-RATE');
      await service.allocateIp(install.id, TECH_1);

      await expect(
        service.rate(install.id, { rating: 5, feedback: 'Too early' }, CS_USER),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'TICKET_NOT_COMPLETED' }),
      });

      await service.complete(install.id, { routerId: router.id }, TECH_1);

      const rated = await service.rate(
        install.id,
        { rating: 5, feedback: '  Great job  ' },
        CS_USER,
      );
      expect(rated.customerRating).toBe(5);
      expect(rated.ratingFeedback).toBe('Great job');
      expect(rated.ratedBy).toBe(CS_USER.userId);
      expect(rated.ratedAt).toBeTruthy();

      const blankFeedback = await service.rate(install.id, { rating: 4, feedback: '   ' }, CS_USER);
      expect(blankFeedback.customerRating).toBe(4);
      expect(blankFeedback.ratingFeedback).toBeNull();
    });

    it('populates read-only assignedRouterSerial and assignedIpAddress across reads and mutations', async () => {
      const { install, router, ip } = await prepareReadyInstall('SN-DISP-001');

      const initial = await service.findById(install.id, TECH_1);
      expect(initial.assignedRouterSerial).toBeNull();
      expect(initial.assignedIpAddress).toBeNull();

      await service.allocateIp(install.id, TECH_1);
      const afterIp = await service.findById(install.id, TECH_1);
      expect(afterIp.assignedRouterSerial).toBeNull();
      expect(afterIp.assignedIpAddress).toBe(ip.address);

      const listed = await service.findAll({ page: 1, limit: 20 }, TECH_1);
      const listedMatch = listed.items.find((t) => t.id === install.id);
      expect(listedMatch?.assignedIpAddress).toBe(ip.address);
      expect(listedMatch?.assignedRouterSerial).toBeNull();

      const completed = await service.complete(install.id, { routerId: router.id }, TECH_1);
      expect(completed.assignedRouterSerial).toBe('SN-DISP-001');
      expect(completed.assignedIpAddress).toBe(ip.address);

      const rated = await service.rate(install.id, { rating: 5 }, CS_USER);
      expect(rated.assignedRouterSerial).toBe('SN-DISP-001');
      expect(rated.assignedIpAddress).toBe(ip.address);
    });
  });
});
