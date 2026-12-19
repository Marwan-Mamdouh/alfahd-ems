import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Test, type TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  HttpStatus,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { DRIZZLE, type Db } from '../../database/database.module.js';
import { IpService } from './ip.service.js';
import type { IpAddress, IpHistory } from '../../database/schema/index.js';

describe('IpService', () => {
  let service: IpService;

  const mockIp: IpAddress = {
    id: '11111111-1111-4111-8111-111111111111',
    address: '192.168.1.50',
    status: 'FREE',
    isArchived: false,
    customerId: null,
    notes: 'Static gateway IP',
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
  };

  const mockHistory: IpHistory = {
    id: '22222222-2222-4222-8222-222222222222',
    ipId: mockIp.id,
    fromStatus: 'FREE',
    toStatus: 'FREE',
    action: 'CREATE',
    reason: 'Initial creation',
    metadataBefore: null,
    metadataAfter: null,
    actorId: 'admin-id',
    createdAt: new Date('2026-01-01T00:00:00Z'),
  };

  const mockDb = {
    transaction: vi.fn(),
    select: vi.fn(),
    insert: vi.fn(),
    update: vi.fn(),
  };

  const makeSelectLimit = (rows: unknown[]) => ({
    from: () => ({
      where: () => ({
        limit: vi.fn().mockImplementation(() => {
          const result = Promise.resolve(rows);
          return Object.assign(result, {
            for: vi.fn().mockResolvedValue(rows),
          });
        }),
        orderBy: vi.fn().mockResolvedValue(rows),
      }),
    }),
  });

  const makeInsertReturning = (rows: unknown[], rejectWith?: Error) => ({
    values: vi.fn().mockReturnValue({
      returning: rejectWith
        ? vi.fn().mockRejectedValue(rejectWith)
        : vi.fn().mockResolvedValue(rows),
    }),
  });

  const makeUpdateReturning = (rows: unknown[]) => ({
    set: vi.fn().mockReturnValue({
      where: vi.fn().mockReturnValue({
        returning: vi.fn().mockResolvedValue(rows),
      }),
    }),
  });

  beforeEach(async () => {
    vi.clearAllMocks();
    mockDb.transaction.mockImplementation(async (cb: (tx: typeof mockDb) => Promise<unknown>) =>
      cb(mockDb),
    );

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        IpService,
        {
          provide: DRIZZLE,
          useValue: mockDb,
        },
      ],
    }).compile();

    service = module.get<IpService>(IpService);
  });

  describe('create', () => {
    it('creates a new FREE IPv4 address and logs CREATE history', async () => {
      mockDb.select.mockReturnValueOnce(makeSelectLimit([]));
      const ipValues = vi.fn().mockReturnValue({ returning: vi.fn().mockResolvedValue([mockIp]) });
      const historyValues = vi
        .fn()
        .mockReturnValue({ returning: vi.fn().mockResolvedValue([mockHistory]) });
      mockDb.insert.mockReturnValueOnce({ values: ipValues }).mockReturnValueOnce({
        values: historyValues,
      });

      const result = await service.create(
        { address: '192.168.1.50', notes: 'Static gateway IP' },
        'admin-id',
      );

      expect(ipValues).toHaveBeenCalledWith({
        address: '192.168.1.50',
        status: 'FREE',
        isArchived: false,
        notes: 'Static gateway IP',
      });
      expect(historyValues).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'CREATE',
          fromStatus: 'FREE',
          toStatus: 'FREE',
          actorId: 'admin-id',
        }),
      );
      expect(result.address).toBe('192.168.1.50');
      expect(result.status).toBe('FREE');
    });

    it('rejects CIDR subnet notations with 400 Bad Request', async () => {
      await expect(service.create({ address: '192.168.1.0/24' }, 'admin-id')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('rejects IPv6 addresses with 400 Bad Request', async () => {
      await expect(service.create({ address: '2001:db8::1' }, 'admin-id')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('rejects invalid host addresses with 400 Bad Request', async () => {
      await expect(service.create({ address: '999.999.999.999' }, 'admin-id')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('throws ConflictException if IP address already exists', async () => {
      mockDb.select.mockReturnValueOnce(makeSelectLimit([mockIp]));

      await expect(service.create({ address: '192.168.1.50' }, 'admin-id')).rejects.toThrow(
        ConflictException,
      );
    });

    it('maps PostgreSQL 23505 unique violation on ip_addresses_address_unique to ConflictException', async () => {
      mockDb.select.mockReturnValueOnce(makeSelectLimit([]));
      mockDb.insert.mockReturnValueOnce(
        makeInsertReturning(
          [],
          Object.assign(new Error('duplicate'), {
            code: '23505',
            constraint: 'ip_addresses_address_unique',
          }),
        ),
      );

      await expect(service.create({ address: '192.168.1.50' }, 'admin-id')).rejects.toThrow(
        ConflictException,
      );
    });

    it('rethrows PostgreSQL 23505 unique violations for unrelated constraints', async () => {
      mockDb.select.mockReturnValueOnce(makeSelectLimit([]));
      const unrelated = Object.assign(new Error('other duplicate'), {
        code: '23505',
        constraint: 'ip_history_pkey',
      });
      mockDb.insert.mockReturnValueOnce(makeInsertReturning([], unrelated));

      await expect(service.create({ address: '192.168.1.51' }, 'admin-id')).rejects.toBe(
        unrelated,
      );
    });
  });

  describe('findById', () => {
    it('returns an IP address DTO when found', async () => {
      mockDb.select.mockReturnValueOnce(makeSelectLimit([mockIp]));

      const result = await service.findById(mockIp.id);

      expect(result.id).toBe(mockIp.id);
      expect(result.address).toBe(mockIp.address);
    });

    it('throws NotFoundException when IP is not found', async () => {
      mockDb.select.mockReturnValueOnce(makeSelectLimit([]));

      await expect(service.findById('non-existent-id')).rejects.toThrow(NotFoundException);
    });
  });

  describe('findAll', () => {
    it('returns paginated items and total count', async () => {
      mockDb.select
        .mockReturnValueOnce({
          from: () => ({
            where: () => ({
              orderBy: () => ({
                limit: () => ({
                  offset: vi.fn().mockResolvedValue([mockIp]),
                }),
              }),
            }),
          }),
        })
        .mockReturnValueOnce({
          from: () => ({
            where: vi.fn().mockResolvedValue([{ total: 1 }]),
          }),
        });

      const result = await service.findAll({ page: 1, limit: 10, status: 'FREE' });

      expect(result.items).toHaveLength(1);
      expect(result.total).toBe(1);
    });
  });

  describe('update', () => {
    it('updates notes and logs reconstructable UPDATE_METADATA history with before/after snapshots', async () => {
      mockDb.select.mockReturnValueOnce(makeSelectLimit([mockIp]));
      const updateSet = vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          returning: vi.fn().mockResolvedValue([{ ...mockIp, notes: 'Updated notes' }]),
        }),
      });
      const historyValues = vi
        .fn()
        .mockReturnValue({ returning: vi.fn().mockResolvedValue([mockHistory]) });
      mockDb.update.mockReturnValueOnce({ set: updateSet });
      mockDb.insert.mockReturnValueOnce({ values: historyValues });

      const result = await service.update(mockIp.id, { notes: 'Updated notes' }, 'admin-id');

      expect(updateSet).toHaveBeenCalledWith(expect.objectContaining({ notes: 'Updated notes' }));
      expect(historyValues).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'UPDATE_METADATA',
          reason: 'Updated notes from "Static gateway IP" to "Updated notes"',
          metadataBefore: { notes: 'Static gateway IP' },
          metadataAfter: { notes: 'Updated notes' },
          actorId: 'admin-id',
        }),
      );
      expect(result.notes).toBe('Updated notes');
    });

    it('clearing notes captures transition from old notes to null in metadataAfter and reason', async () => {
      mockDb.select.mockReturnValueOnce(makeSelectLimit([mockIp]));
      const updateSet = vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          returning: vi.fn().mockResolvedValue([{ ...mockIp, notes: null }]),
        }),
      });
      const historyValues = vi
        .fn()
        .mockReturnValue({ returning: vi.fn().mockResolvedValue([mockHistory]) });
      mockDb.update.mockReturnValueOnce({ set: updateSet });
      mockDb.insert.mockReturnValueOnce({ values: historyValues });

      const result = await service.update(mockIp.id, { notes: '' }, 'admin-id');

      expect(updateSet).toHaveBeenCalledWith(expect.objectContaining({ notes: null }));
      expect(historyValues).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'UPDATE_METADATA',
          reason: 'Cleared notes (was "Static gateway IP")',
          metadataBefore: { notes: 'Static gateway IP' },
          metadataAfter: { notes: null },
          actorId: 'admin-id',
        }),
      );
      expect(result.notes).toBeNull();
    });

    it('setting notes when previously null captures Set notes reason and metadata', async () => {
      mockDb.select.mockReturnValueOnce(makeSelectLimit([{ ...mockIp, notes: null }]));
      const updateSet = vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          returning: vi.fn().mockResolvedValue([{ ...mockIp, notes: 'Initial note' }]),
        }),
      });
      const historyValues = vi
        .fn()
        .mockReturnValue({ returning: vi.fn().mockResolvedValue([mockHistory]) });
      mockDb.update.mockReturnValueOnce({ set: updateSet });
      mockDb.insert.mockReturnValueOnce({ values: historyValues });

      const result = await service.update(mockIp.id, { notes: 'Initial note' }, 'admin-id');

      expect(updateSet).toHaveBeenCalledWith(expect.objectContaining({ notes: 'Initial note' }));
      expect(historyValues).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'UPDATE_METADATA',
          reason: 'Set notes to "Initial note"',
          metadataBefore: { notes: null },
          metadataAfter: { notes: 'Initial note' },
          actorId: 'admin-id',
        }),
      );
      expect(result.notes).toBe('Initial note');
    });

    it('metadata update and audit share one transaction and rolls back if audit fails', async () => {
      mockDb.select.mockReturnValueOnce(makeSelectLimit([mockIp]));
      mockDb.update.mockReturnValueOnce(
        makeUpdateReturning([{ ...mockIp, notes: 'Updated notes' }]),
      );
      mockDb.insert.mockReturnValueOnce(
        makeInsertReturning([], new Error('Injected audit DB failure')),
      );

      await expect(
        service.update(mockIp.id, { notes: 'Updated notes' }, 'admin-id'),
      ).rejects.toThrow('Injected audit DB failure');

      expect(mockDb.transaction).toHaveBeenCalled();
      expect(mockDb.update).toHaveBeenCalled();
      expect(mockDb.insert).toHaveBeenCalled();
    });

    it('throws NotFoundException when updating non-existent IP', async () => {
      mockDb.select.mockReturnValueOnce(makeSelectLimit([]));

      await expect(
        service.update('non-existent-id', { notes: 'test' }, 'admin-id'),
      ).rejects.toThrow(NotFoundException);
    });

    it('is idempotent and creates no history when notes are unchanged', async () => {
      mockDb.select.mockReturnValueOnce(makeSelectLimit([mockIp]));

      const result = await service.update(
        mockIp.id,
        { notes: mockIp.notes ?? undefined },
        'admin-id',
      );

      expect(mockDb.update).not.toHaveBeenCalled();
      expect(mockDb.insert).not.toHaveBeenCalled();
      expect(result.notes).toBe(mockIp.notes);
    });

    it('is idempotent and creates no history when notes are whitespace-equivalent', async () => {
      mockDb.select.mockReturnValueOnce(makeSelectLimit([mockIp]));

      const result = await service.update(mockIp.id, { notes: `  ${mockIp.notes}  ` }, 'admin-id');

      expect(mockDb.update).not.toHaveBeenCalled();
      expect(mockDb.insert).not.toHaveBeenCalled();
      expect(result.notes).toBe(mockIp.notes);
    });
  });

  describe('reserve', () => {
    it('locks the row via FOR UPDATE inside a transaction', async () => {
      const forSpy = vi.fn().mockResolvedValue([mockIp]);
      mockDb.select.mockReturnValueOnce({
        from: () => ({
          where: () => ({
            limit: () => ({
              for: forSpy,
            }),
          }),
        }),
      });
      mockDb.update.mockReturnValueOnce(makeUpdateReturning([{ ...mockIp, status: 'RESERVED' }]));
      mockDb.insert.mockReturnValueOnce(makeInsertReturning([mockHistory]));

      await service.reserve(mockIp.id, 'Reserved for VIP', 'admin-id');

      expect(mockDb.transaction).toHaveBeenCalled();
      expect(forSpy).toHaveBeenCalledWith('update');
    });

    it('marks a FREE IP as RESERVED and records history', async () => {
      mockDb.select.mockReturnValueOnce(makeSelectLimit([mockIp]));
      const updateSet = vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          returning: vi.fn().mockResolvedValue([{ ...mockIp, status: 'RESERVED' }]),
        }),
      });
      const historyValues = vi
        .fn()
        .mockReturnValue({ returning: vi.fn().mockResolvedValue([mockHistory]) });
      mockDb.update.mockReturnValueOnce({ set: updateSet });
      mockDb.insert.mockReturnValueOnce({ values: historyValues });

      const result = await service.reserve(mockIp.id, 'Reserved for VIP', 'admin-id');

      expect(updateSet).toHaveBeenCalledWith(expect.objectContaining({ status: 'RESERVED' }));
      expect(historyValues).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'RESERVE',
          fromStatus: 'FREE',
          toStatus: 'RESERVED',
          reason: 'Reserved for VIP',
        }),
      );
      expect(result.status).toBe('RESERVED');
    });

    it('throws BadRequestException when reserving an archived IP', async () => {
      mockDb.select.mockReturnValueOnce(makeSelectLimit([{ ...mockIp, isArchived: true }]));

      await expect(service.reserve(mockIp.id, 'Reason', 'admin-id')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('throws ConflictException when reserving an already RESERVED IP', async () => {
      mockDb.select.mockReturnValueOnce(makeSelectLimit([{ ...mockIp, status: 'RESERVED' }]));

      await expect(service.reserve(mockIp.id, 'Reason', 'admin-id')).rejects.toThrow(
        ConflictException,
      );
    });
  });

  describe('release', () => {
    it('releases a RESERVED IP back to FREE and resets customerId', async () => {
      const reservedIp: IpAddress = {
        ...mockIp,
        status: 'RESERVED',
        customerId: 'cust-123',
      };
      mockDb.select.mockReturnValueOnce(makeSelectLimit([reservedIp]));
      const updateSet = vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          returning: vi
            .fn()
            .mockResolvedValue([{ ...reservedIp, status: 'FREE', customerId: null }]),
        }),
      });
      const historyValues = vi
        .fn()
        .mockReturnValue({ returning: vi.fn().mockResolvedValue([mockHistory]) });
      mockDb.update.mockReturnValueOnce({ set: updateSet });
      mockDb.insert.mockReturnValueOnce({ values: historyValues });

      const result = await service.release(mockIp.id, 'Client disconnected', 'admin-id');

      expect(updateSet).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'FREE', customerId: null }),
      );
      expect(historyValues).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'RELEASE',
          fromStatus: 'RESERVED',
          toStatus: 'FREE',
        }),
      );
      expect(result.status).toBe('FREE');
      expect(result.customerId).toBeNull();
    });

    it('throws ConflictException when releasing an already FREE IP', async () => {
      mockDb.select.mockReturnValueOnce(makeSelectLimit([mockIp]));

      await expect(service.release(mockIp.id, 'Reason', 'admin-id')).rejects.toThrow(
        ConflictException,
      );
    });
  });

  describe('archive', () => {
    it('archives a FREE IP and logs ARCHIVE history', async () => {
      mockDb.select.mockReturnValueOnce(makeSelectLimit([mockIp]));
      const updateSet = vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          returning: vi.fn().mockResolvedValue([{ ...mockIp, isArchived: true }]),
        }),
      });
      const historyValues = vi
        .fn()
        .mockReturnValue({ returning: vi.fn().mockResolvedValue([mockHistory]) });
      mockDb.update.mockReturnValueOnce({ set: updateSet });
      mockDb.insert.mockReturnValueOnce({ values: historyValues });

      const result = await service.archive(mockIp.id, 'Decommissioned pool', 'admin-id');

      expect(updateSet).toHaveBeenCalledWith(expect.objectContaining({ isArchived: true }));
      expect(historyValues).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'ARCHIVE',
          reason: 'Decommissioned pool',
        }),
      );
      expect(result.isArchived).toBe(true);
    });

    it('throws ConflictException when attempting to archive a RESERVED IP', async () => {
      mockDb.select.mockReturnValueOnce(makeSelectLimit([{ ...mockIp, status: 'RESERVED' }]));

      await expect(service.archive(mockIp.id, 'Reason', 'admin-id')).rejects.toThrow(
        ConflictException,
      );
    });

    it('is idempotent when IP is already archived and creates no duplicate history', async () => {
      mockDb.select.mockReturnValueOnce(makeSelectLimit([{ ...mockIp, isArchived: true }]));

      const result = await service.archive(mockIp.id, 'Reason', 'admin-id');

      expect(mockDb.update).not.toHaveBeenCalled();
      expect(mockDb.insert).not.toHaveBeenCalled();
      expect(result.isArchived).toBe(true);
    });
  });

  describe('unarchive', () => {
    it('unarchives an archived IP and logs UNARCHIVE history', async () => {
      mockDb.select.mockReturnValueOnce(makeSelectLimit([{ ...mockIp, isArchived: true }]));
      const updateSet = vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          returning: vi.fn().mockResolvedValue([{ ...mockIp, isArchived: false }]),
        }),
      });
      const historyValues = vi
        .fn()
        .mockReturnValue({ returning: vi.fn().mockResolvedValue([mockHistory]) });
      mockDb.update.mockReturnValueOnce({ set: updateSet });
      mockDb.insert.mockReturnValueOnce({ values: historyValues });

      const result = await service.unarchive(mockIp.id, 'Restoring IP', 'admin-id');

      expect(updateSet).toHaveBeenCalledWith(expect.objectContaining({ isArchived: false }));
      expect(historyValues).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'UNARCHIVE',
          reason: 'Restoring IP',
        }),
      );
      expect(result.isArchived).toBe(false);
    });

    it('is idempotent when IP is not archived and creates no duplicate history', async () => {
      mockDb.select.mockReturnValueOnce(makeSelectLimit([mockIp]));

      const result = await service.unarchive(mockIp.id, 'Reason', 'admin-id');

      expect(mockDb.update).not.toHaveBeenCalled();
      expect(mockDb.insert).not.toHaveBeenCalled();
      expect(result.isArchived).toBe(false);
    });
  });

  describe('getHistory', () => {
    it('returns history audit trail for an IP', async () => {
      mockDb.select
        .mockReturnValueOnce(makeSelectLimit([mockIp]))
        .mockReturnValueOnce(makeSelectLimit([mockHistory]));

      const result = await service.getHistory(mockIp.id);

      expect(result).toHaveLength(1);
      expect(result[0].action).toBe('CREATE');
    });

    it('throws NotFoundException when IP does not exist', async () => {
      mockDb.select.mockReturnValueOnce(makeSelectLimit([]));

      await expect(service.getHistory('non-existent')).rejects.toThrow(NotFoundException);
    });
  });

  describe('importCsv', () => {
    interface FakeInsertValuesRow {
      address?: string;
      notes?: string | null;
      ipId?: string;
      action?: string;
      reason?: string | null;
    }

    const createFakeBatchTx = (options?: {
      existingAddresses?: Set<string>;
      existingJobAddresses?: Set<string>;
      failOnInsert?: Error;
    }) => {
      const existingAddresses = options?.existingAddresses ?? new Set<string>();
      const existingJobAddresses = options?.existingJobAddresses ?? new Set<string>();
      const insertedIpRows: Array<{ id: string; address: string; notes: string | null }> = [];
      const insertedHistoryRows: FakeInsertValuesRow[] = [];
      let idSeq = 1;

      const tx = {
        insert: () => ({
          values: (rows: FakeInsertValuesRow[]) => {
            if (options?.failOnInsert) {
              throw options.failOnInsert;
            }
            const isIpBatch = rows.length > 0 && rows[0].address !== undefined;
            if (!isIpBatch) {
              insertedHistoryRows.push(...rows);
              return Promise.resolve(rows);
            }
            return {
              onConflictDoNothing: () => ({
                returning: async () => {
                  const created: Array<{ id: string; address: string; notes: string | null }> = [];
                  for (const row of rows) {
                    const addr = row.address!;
                    if (!existingAddresses.has(addr)) {
                      existingAddresses.add(addr);
                      const entry = {
                        id: `ip-${idSeq++}`,
                        address: addr,
                        notes: row.notes ?? null,
                      };
                      insertedIpRows.push(entry);
                      created.push(entry);
                    }
                  }
                  return created;
                },
              }),
            };
          },
        }),
        select: () => ({
          from: () => ({
            innerJoin: () => ({
              where: async () => Array.from(existingJobAddresses).map((address) => ({ address })),
            }),
          }),
        }),
      };

      return { tx, insertedIpRows, insertedHistoryRows };
    };

    it('throws BadRequestException if address column is missing from header', async () => {
      const csv = 'notes,something\nmy notes,test';

      await expect(service.importCsv(csv, 'admin-id')).rejects.toThrow(BadRequestException);
    });

    it('returns zeroes for empty content or header-only CSV', async () => {
      const result = await service.importCsv('address,notes', 'admin-id');

      expect(result).toEqual({ total: 0, inserted: 0, skipped: 0, errors: [] });
    });

    it('parses, deduplicates, and batch-imports valid rows while tracking errors and skips', async () => {
      const csv = `address,notes
10.0.0.1,First IP
not-an-ip,Invalid IP
10.0.0.1,Duplicate in file
10.0.0.2,Already in DB
10.0.0.3,Third IP`;

      const fake = createFakeBatchTx({
        existingAddresses: new Set(['10.0.0.2']),
      });
      mockDb.transaction.mockImplementationOnce(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb(fake.tx),
      );

      const outcome = await service.importCsv(csv, 'admin-id');

      expect(outcome.total).toBe(5);
      expect(outcome.inserted).toBe(2); // 10.0.0.1 and 10.0.0.3
      expect(outcome.skipped).toBe(2); // 10.0.0.1 (file dup) and 10.0.0.2 (db exists)
      expect(outcome.errors).toEqual([
        {
          row: 3,
          address: 'not-an-ip',
          reason: 'Invalid IPv4 host address format (no CIDR or IPv6 allowed)',
        },
      ]);
      expect(fake.insertedIpRows).toHaveLength(2);
      expect(fake.insertedHistoryRows).toHaveLength(2);
    });

    it('preserves inserted counts upon job retry using ip_history job tag without re-inserting', async () => {
      const jobId = 'retry-test-job-42';
      const csv = `address,notes
192.168.1.10,Inserted on first attempt
192.168.1.20,Inserted on retry`;

      const fake = createFakeBatchTx({
        existingAddresses: new Set(['192.168.1.10']),
        existingJobAddresses: new Set(['192.168.1.10']),
      });
      mockDb.transaction.mockImplementationOnce(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb(fake.tx),
      );

      const outcome = await service.processImportJob(csv, 'admin-id', jobId);

      expect(outcome.total).toBe(2);
      expect(outcome.inserted).toBe(2);
      expect(outcome.skipped).toBe(0);
      expect(outcome.errors).toHaveLength(0);
      expect(fake.insertedIpRows.map((row) => row.address)).toEqual(['192.168.1.20']);
      expect(fake.insertedHistoryRows).toHaveLength(1);
      expect(fake.insertedHistoryRows[0].reason).toBe(`Bulk CSV import (job:${jobId})`);
    });

    it('handles concurrent duplicate insert conflicts safely as skipped', async () => {
      const csv = `address,notes
192.168.1.99,Concurrent collision`;

      const fake = createFakeBatchTx({
        existingAddresses: new Set(['192.168.1.99']),
      });
      mockDb.transaction.mockImplementationOnce(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb(fake.tx),
      );

      const outcome = await service.processImportJob(csv, 'admin-id', 'concurrent-job');

      expect(outcome.total).toBe(1);
      expect(outcome.inserted).toBe(0);
      expect(outcome.skipped).toBe(1);
      expect(outcome.errors).toHaveLength(0);
      expect(fake.insertedHistoryRows).toHaveLength(0);
    });

    it('retains exact 1-based physical line numbers after blank lines and skips transaction when no valid rows exist', async () => {
      const result = await service.processImportJob(
        'address\n\n\n192.168.1.0/24',
        'admin-id',
        'job',
      );
      expect(result).toEqual({
        total: 1,
        inserted: 0,
        skipped: 0,
        errors: [
          {
            row: 4,
            address: '192.168.1.0/24',
            reason: 'Invalid IPv4 host address format (no CIDR or IPv6 allowed)',
          },
        ],
      });
      expect(mockDb.transaction).not.toHaveBeenCalled();
    });

    it('propagates database errors so the atomic transaction rolls back for worker retry', async () => {
      const fake = createFakeBatchTx({
        failOnInsert: new Error('db connection lost'),
      });
      mockDb.transaction.mockImplementationOnce(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb(fake.tx),
      );

      await expect(
        service.processImportJob('address\n\n192.168.1.99', 'admin-id', 'job'),
      ).rejects.toThrow('db connection lost');
    });
  });

  describe('M3a transaction seam stubs', () => {
    it('throws 503 contract-pending for allocateForTicket stub', async () => {
      const fakeTx = {} as unknown as Db;

      await expect(
        service.allocateForTicket('ticket-1', 'TCK-20261216-0001', 'tech-1', fakeTx),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
      await expect(
        service.allocateForTicket('ticket-1', 'TCK-20261216-0001', 'tech-1', fakeTx),
      ).rejects.toMatchObject({
        status: HttpStatus.SERVICE_UNAVAILABLE,
        response: { code: 'contract-pending' },
      });
    });

    it('throws 503 contract-pending for bindCustomer stub', async () => {
      const fakeTx = {} as unknown as Db;

      await expect(
        service.bindCustomer('ip-1', 'customer-1', 'TCK-20261216-0001', 'tech-1', fakeTx),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
      await expect(
        service.bindCustomer('ip-1', 'customer-1', 'TCK-20261216-0001', 'tech-1', fakeTx),
      ).rejects.toMatchObject({
        status: HttpStatus.SERVICE_UNAVAILABLE,
        response: { code: 'contract-pending' },
      });
    });
  });
});
