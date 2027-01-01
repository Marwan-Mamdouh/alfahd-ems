import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  BadRequestException,
  ConflictException,
  HttpStatus,
  NotFoundException,
} from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { eq } from 'drizzle-orm';
import {
  createPgliteTestDb,
  overridePgliteDatabase,
  type PgliteTestDb,
} from '../../../test/helpers/pglite-db.js';
import { DRIZZLE, DRIZZLE_POOL, type DbOrTx } from '../../database/database.module.js';
import * as schema from '../../database/schema/index.js';
import { IpService } from './ip.service.js';

describe('IpService (PGLite)', () => {
  let harness: PgliteTestDb;
  let moduleRef: TestingModule;
  let service: IpService;
  const actorId = randomUUID();

  beforeAll(async () => {
    harness = await createPgliteTestDb();

    const builder = Test.createTestingModule({
      providers: [
        { provide: DRIZZLE, useValue: harness.db },
        { provide: DRIZZLE_POOL, useValue: { end: async () => {} } },
        IpService,
      ],
    });

    moduleRef = await overridePgliteDatabase(builder, harness).compile();
    service = moduleRef.get(IpService);
  }, 30_000);

  beforeEach(async () => {
    await harness.reset();
    await harness.db.insert(schema.users).values({
      id: actorId,
      email: 'admin@alfahd.local',
      passwordHash: 'synthetic-hash',
      role: 'ADMIN',
    });
  });

  afterAll(async () => {
    await moduleRef.close();
    await harness.close();
  });

  describe('create, findById, and validation', () => {
    it('creates a FREE IPv4 address, persists CREATE history, and retrieves it via findById', async () => {
      const created = await service.create(
        { address: '192.168.10.50', notes: 'Static gateway IP' },
        actorId,
      );

      expect(created.address.split('/')[0]).toBe('192.168.10.50');
      expect(created.status).toBe('FREE');
      expect(created.isArchived).toBe(false);
      expect(created.customerId).toBeNull();
      expect(created.notes).toBe('Static gateway IP');

      const fetched = await service.findById(created.id);
      expect(fetched).toEqual(created);

      const history = await service.getHistory(created.id);
      expect(history).toHaveLength(1);
      expect(history[0]).toMatchObject({
        ipId: created.id,
        fromStatus: 'FREE',
        toStatus: 'FREE',
        action: 'CREATE',
        reason: 'Initial creation',
        metadataBefore: null,
        metadataAfter: { notes: 'Static gateway IP' },
        actorId,
      });
    });

    it('rejects duplicate IPv4 address with ConflictException', async () => {
      await service.create({ address: '192.168.10.51' }, actorId);

      await expect(service.create({ address: '192.168.10.51' }, actorId)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('maps a direct PostgreSQL INET unique constraint error (23505) to ConflictException', async () => {
      await harness.db.insert(schema.ipAddresses).values({
        address: '192.168.10.52',
        status: 'FREE',
        isArchived: false,
      });

      const originalSelect = harness.db.select.bind(harness.db);
      let firstSelectSkipped = false;
      harness.db.select = ((...args: Parameters<typeof harness.db.select>) => {
        if (!firstSelectSkipped) {
          firstSelectSkipped = true;
          return {
            from: () => ({
              where: () => ({
                limit: async () => [],
              }),
            }),
          } as unknown as ReturnType<typeof harness.db.select>;
        }
        return originalSelect(...args);
      }) as typeof harness.db.select;

      try {
        await expect(service.create({ address: '192.168.10.52' }, actorId)).rejects.toBeInstanceOf(
          ConflictException,
        );
      } finally {
        harness.db.select = originalSelect;
      }
    });

    it('rejects invalid IPv4, CIDR, and IPv6 addresses with BadRequestException', async () => {
      await expect(service.create({ address: '192.168.1.0/24' }, actorId)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      await expect(service.create({ address: '2001:db8::1' }, actorId)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      await expect(service.create({ address: '999.999.999.999' }, actorId)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('throws NotFoundException when IP does not exist', async () => {
      await expect(service.findById(randomUUID())).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('findAll', () => {
    it('filters by status, isArchived, and search across host address and notes with pagination', async () => {
      const ip1 = await service.create({ address: '10.10.0.1', notes: 'Core router' }, actorId);
      const ip2 = await service.create({ address: '10.10.0.2', notes: 'VIP customer' }, actorId);
      const ip3 = await service.create({ address: '10.20.0.1', notes: 'Legacy pool' }, actorId);

      await service.reserve(ip2.id, 'VIP', actorId);
      await service.archive(ip3.id, 'Retiring', actorId);

      const freeActive = await service.findAll({
        status: 'FREE',
        isArchived: false,
        page: 1,
        limit: 10,
      });
      expect(freeActive.total).toBe(1);
      expect(freeActive.items.map((i) => i.id)).toEqual([ip1.id]);

      const reservedOnly = await service.findAll({ status: 'RESERVED', page: 1, limit: 10 });
      expect(reservedOnly.total).toBe(1);
      expect(reservedOnly.items.map((i) => i.id)).toEqual([ip2.id]);

      const archivedOnly = await service.findAll({ isArchived: true, page: 1, limit: 10 });
      expect(archivedOnly.total).toBe(1);
      expect(archivedOnly.items.map((i) => i.id)).toEqual([ip3.id]);

      const byAddress = await service.findAll({ search: '10.10.0.', page: 1, limit: 10 });
      expect(byAddress.total).toBe(2);

      const byNotes = await service.findAll({ search: 'core router', page: 1, limit: 10 });
      expect(byNotes.total).toBe(1);
      expect(byNotes.items[0].id).toBe(ip1.id);

      const page1 = await service.findAll({ page: 1, limit: 2 });
      const page2 = await service.findAll({ page: 2, limit: 2 });
      expect(page1.total).toBe(3);
      expect(page1.items).toHaveLength(2);
      expect(page2.items).toHaveLength(1);
    });
  });

  describe('update', () => {
    it('updates notes with reconstructable diff history and is a no-op when unchanged', async () => {
      const created = await service.create({ address: '172.16.0.10' }, actorId);

      const setNotes = await service.update(created.id, { notes: 'Gateway A' }, actorId);
      expect(setNotes.notes).toBe('Gateway A');

      const noOp = await service.update(created.id, { notes: '  Gateway A  ' }, actorId);
      expect(noOp.notes).toBe('Gateway A');

      const updatedNotes = await service.update(created.id, { notes: 'Gateway B' }, actorId);
      expect(updatedNotes.notes).toBe('Gateway B');

      const clearedNotes = await service.update(created.id, { notes: '' }, actorId);
      expect(clearedNotes.notes).toBeNull();

      const history = await service.getHistory(created.id);
      expect(history.filter((h) => h.action === 'UPDATE_METADATA')).toHaveLength(3);
      expect(history.some((h) => h.reason === 'Set notes to "Gateway A"')).toBe(true);
      expect(
        history.some((h) => h.reason === 'Updated notes from "Gateway A" to "Gateway B"'),
      ).toBe(true);
      expect(history.some((h) => h.reason === 'Cleared notes (was "Gateway B")')).toBe(true);
    });
  });

  describe('reserve, release, archive, and unarchive lifecycle', () => {
    it('enforces reserve, release (clearing customerId), archive, and unarchive invariants', async () => {
      const created = await service.create({ address: '172.16.1.10' }, actorId);
      const customerId = randomUUID();
      await harness.db.insert(schema.customers).values({
        id: customerId,
        name: 'IP Test Customer',
        phone: '+201000000091',
        address: 'Cairo',
        gpsLat: 30.0444,
        gpsLng: 31.2357,
      });

      const reserved = await service.reserve(created.id, 'Assigned manually', actorId);
      expect(reserved.status).toBe('RESERVED');

      await harness.db
        .update(schema.ipAddresses)
        .set({ customerId })
        .where(eq(schema.ipAddresses.id, created.id));

      await expect(service.reserve(created.id, 'Again', actorId)).rejects.toBeInstanceOf(
        ConflictException,
      );
      await expect(service.archive(created.id, 'Cannot archive', actorId)).rejects.toBeInstanceOf(
        ConflictException,
      );

      const released = await service.release(created.id, 'Disconnected', actorId);
      expect(released.status).toBe('FREE');
      expect(released.customerId).toBeNull();

      await expect(service.release(created.id, 'Again', actorId)).rejects.toBeInstanceOf(
        ConflictException,
      );

      const archived = await service.archive(created.id, 'Retiring', actorId);
      expect(archived.isArchived).toBe(true);

      // Idempotent archive
      await service.archive(created.id, 'Duplicate archive', actorId);

      await expect(service.reserve(created.id, 'Archived reserve', actorId)).rejects.toBeInstanceOf(
        BadRequestException,
      );

      const unarchived = await service.unarchive(created.id, 'Restoring', actorId);
      expect(unarchived.isArchived).toBe(false);

      // Idempotent unarchive
      await service.unarchive(created.id, 'Duplicate unarchive', actorId);

      const history = await service.getHistory(created.id);
      expect(history.map((h) => h.action)).toEqual([
        'UNARCHIVE',
        'ARCHIVE',
        'RELEASE',
        'RESERVE',
        'CREATE',
      ]);
      // Ensure descending createdAt ordering
      for (let i = 1; i < history.length; i++) {
        expect(new Date(history[i - 1].createdAt).getTime()).toBeGreaterThanOrEqual(
          new Date(history[i].createdAt).getTime(),
        );
      }
    });

    it('throws NotFoundException from getHistory when IP does not exist', async () => {
      await expect(service.getHistory(randomUUID())).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('externalTx participation and M3a seams', () => {
    it('rolls back IP mutations and history when the caller-owned externalTx rolls back', async () => {
      const created = await service.create({ address: '172.16.2.10', notes: 'Original' }, actorId);

      await expect(
        harness.db.transaction(async (tx) => {
          const dbTx = tx as unknown as DbOrTx;
          await service.reserve(created.id, 'Tx reserve', actorId, dbTx);
          await service.update(created.id, { notes: 'Tx note' }, actorId, dbTx);
          throw new Error('Caller rollback');
        }),
      ).rejects.toThrow('Caller rollback');

      const reloaded = await service.findById(created.id);
      expect(reloaded.status).toBe('FREE');
      expect(reloaded.notes).toBe('Original');

      const history = await service.getHistory(created.id);
      expect(history).toHaveLength(1);
      expect(history[0].action).toBe('CREATE');
    });

    it('throws IP_POOL_EXHAUSTED for allocateForTicket and NotFoundException for missing IP in bindCustomer', async () => {
      const fakeTx = harness.db as unknown as DbOrTx;

      await expect(
        service.allocateForTicket(randomUUID(), 'TCK-20261216-0001', actorId, fakeTx),
      ).rejects.toMatchObject({
        status: HttpStatus.CONFLICT,
        response: expect.objectContaining({ code: 'IP_POOL_EXHAUSTED' }),
      });

      await expect(
        service.bindCustomer(randomUUID(), randomUUID(), 'TCK-20261216-0001', actorId, fakeTx),
      ).rejects.toMatchObject({
        status: HttpStatus.NOT_FOUND,
      });
    });

    it('bindCustomer updates customerId on a RESERVED IP and logs UPDATE_METADATA history', async () => {
      const created = await service.create({ address: '10.99.0.1' }, actorId);
      const customerId = randomUUID();
      await harness.db.insert(schema.customers).values({
        id: customerId,
        name: 'Bind Test Customer',
        phone: '+201000000092',
        address: 'Cairo',
        gpsLat: 30.0444,
        gpsLng: 31.2357,
      });

      const bound = await harness.db.transaction(async (tx) => {
        const allocated = await service.allocateForTicket(
          randomUUID(),
          'TCK-20261216-0002',
          actorId,
          tx as unknown as DbOrTx,
        );
        expect(allocated.ipAddress.id).toBe(created.id);

        return service.bindCustomer(
          allocated.ipAddress.id,
          customerId,
          'TCK-20261216-0002',
          actorId,
          tx as unknown as DbOrTx,
        );
      });

      expect(bound.status).toBe('RESERVED');
      expect(bound.customerId).toBe(customerId);

      const history = await service.getHistory(created.id);
      const bindEntry = history.find((entry) => entry.action === 'UPDATE_METADATA');
      expect(bindEntry).toMatchObject({
        fromStatus: 'RESERVED',
        toStatus: 'RESERVED',
        action: 'UPDATE_METADATA',
        reason: 'Bound to customer on ticket TCK-20261216-0002',
        actorId,
      });
    });

    it('bindCustomer rejects a FREE IP with 409 IP_NOT_RESERVED', async () => {
      const freeIp = await service.create({ address: '10.99.0.2' }, actorId);
      const fakeTx = harness.db as unknown as DbOrTx;

      await expect(
        service.bindCustomer(freeIp.id, randomUUID(), 'TCK-20261216-0003', actorId, fakeTx),
      ).rejects.toMatchObject({
        status: HttpStatus.CONFLICT,
        response: expect.objectContaining({ code: 'IP_NOT_RESERVED' }),
      });
    });
  });
});
