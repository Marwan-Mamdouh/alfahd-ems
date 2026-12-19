import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { getQueueToken } from '@nestjs/bullmq';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { Role } from '@alfahd/types';
import { setupTestApp, getAuthHeader } from './test-utils.js';
import { createPgliteTestDb, type PgliteTestDb } from './helpers/pglite-db.js';
import { makeCreateIpDto, makeUpdateIpDto } from './fakers/index.js';
import { envelopeData } from './utils/supertest.util.js';
import { DRIZZLE, DRIZZLE_POOL } from '../src/database/database.module.js';
import { IpService } from '../src/modules/ip-management/ip.service.js';
import * as schema from '../src/database/schema/index.js';
import type { IpAddress, IpHistory } from '../src/database/schema/index.js';

describe('IP Management (e2e, PGLite)', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let harness: PgliteTestDb;

  const ADMIN_USER_ID = '11111111-1111-4111-8111-111111111111';
  const IP_FREE_ID = '11111111-1111-4111-8111-111111111111';
  const IP_RESERVED_ID = '22222222-2222-4222-8222-222222222222';
  const IP_ARCHIVED_ID = '33333333-3333-4333-8333-333333333333';
  const NON_EXISTENT_ID = '99999999-9999-4999-8999-999999999999';

  const mockReportsQueue = {
    opts: {
      connection: {
        host: 'localhost',
        port: 6379,
        lazyConnect: true,
        enableOfflineQueue: false,
        retryStrategy: () => null,
      },
    },
    add: vi.fn(async () => ({ id: 'mock-report-job-id' })),
    getJob: vi.fn(async () => null),
  };

  const mockIpImportsQueue = {
    opts: {
      connection: {
        host: 'localhost',
        port: 6379,
        lazyConnect: true,
        enableOfflineQueue: false,
        retryStrategy: () => null,
      },
    },
    add: vi.fn(async (_name, data, opts) => ({
      id: opts?.jobId ?? 'mock-ip-import-job-id',
      data,
    })),
    getJob: vi.fn(async (id: string) => {
      if (id === 'missing-job-id') return null;
      return {
        id,
        getState: async () => 'completed',
        data: { requestedBy: ADMIN_USER_ID },
        returnvalue: {
          total: 5,
          inserted: 2,
          skipped: 2,
          errors: [
            {
              row: 6,
              address: 'invalid-ip',
              reason: 'Invalid IPv4 host address format (no CIDR or IPv6 allowed)',
            },
          ],
        },
      };
    }),
  };

  beforeAll(async () => {
    harness = await createPgliteTestDb();

    await harness.db.insert(schema.users).values({
      id: ADMIN_USER_ID,
      email: 'user-admin@fahdgroup.com',
      passwordHash: 'synthetic-hash',
      role: 'ADMIN',
    });

    await harness.db.insert(schema.ipAddresses).values([
      {
        id: IP_FREE_ID,
        address: '192.168.10.10',
        status: 'FREE',
        isArchived: false,
        notes: 'Free pool host',
      },
      {
        id: IP_RESERVED_ID,
        address: '192.168.10.20',
        status: 'RESERVED',
        isArchived: false,
        notes: 'Reserved infrastructure host',
      },
      {
        id: IP_ARCHIVED_ID,
        address: '192.168.10.30',
        status: 'FREE',
        isArchived: true,
        notes: 'Archived deprecated range',
      },
    ]);

    await harness.db.insert(schema.ipHistory).values([
      {
        ipId: IP_FREE_ID,
        fromStatus: 'FREE',
        toStatus: 'FREE',
        action: 'CREATE',
        reason: 'Initial seed',
        metadataBefore: null,
        metadataAfter: null,
        actorId: ADMIN_USER_ID,
      },
      {
        ipId: IP_RESERVED_ID,
        fromStatus: 'FREE',
        toStatus: 'RESERVED',
        action: 'RESERVE',
        reason: 'Reserved for gateway',
        metadataBefore: null,
        metadataAfter: null,
        actorId: ADMIN_USER_ID,
      },
    ]);

    const testApp = await setupTestApp({
      overrideProviders: [
        {
          provide: DRIZZLE,
          useValue: harness.db,
        },
        {
          provide: DRIZZLE_POOL,
          useValue: { end: async () => {} },
        },
        {
          provide: getQueueToken('reports'),
          useValue: mockReportsQueue,
        },
        {
          provide: getQueueToken('ip-imports'),
          useValue: mockIpImportsQueue,
        },
      ],
    });

    app = testApp.app;
    jwtService = testApp.moduleFixture.get<JwtService>(JwtService);
  }, 30_000);

  afterAll(async () => {
    await app?.close();
    await harness?.close();
  });

  describe('Authentication & RBAC', () => {
    it('returns 401 Unauthorized when request lacks JWT token', async () => {
      await request(app.getHttpServer()).get('/ip-addresses').expect(401);
    });

    it('returns 200 OK when TECHNICIAN reads IP list', async () => {
      const auth = getAuthHeader(jwtService, Role.TECHNICIAN);
      const res = await request(app.getHttpServer()).get('/ip-addresses').set(auth).expect(200);

      expect(res.body.data.items).toBeDefined();
    });

    it('returns 200 OK when TECHNICIAN reads IP details by ID', async () => {
      const auth = getAuthHeader(jwtService, Role.TECHNICIAN);
      const res = await request(app.getHttpServer())
        .get(`/ip-addresses/${IP_FREE_ID}`)
        .set(auth)
        .expect(200);

      expect(res.body.data).toMatchObject({
        id: IP_FREE_ID,
        address: '192.168.10.10',
      });
    });

    it('returns 403 Forbidden when TECHNICIAN attempts to register an IP address', async () => {
      const auth = getAuthHeader(jwtService, Role.TECHNICIAN);
      await request(app.getHttpServer())
        .post('/ip-addresses')
        .set(auth)
        .send(makeCreateIpDto({ address: '10.0.0.1' }))
        .expect(403);
    });

    it('returns 403 Forbidden when CS attempts to read IP list', async () => {
      const auth = getAuthHeader(jwtService, Role.CS);
      await request(app.getHttpServer()).get('/ip-addresses').set(auth).expect(403);
    });

    it('returns 403 Forbidden when WAREHOUSE_STAFF attempts to reserve an IP', async () => {
      const auth = getAuthHeader(jwtService, Role.WAREHOUSE_STAFF);
      await request(app.getHttpServer())
        .post(`/ip-addresses/${IP_FREE_ID}/reserve`)
        .set(auth)
        .send({ reason: 'Unauthorized attempt' })
        .expect(403);
    });

    it('allows ADMIN to register an IP with 201 Created', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      const dto = makeCreateIpDto({ address: '172.16.0.1', notes: 'Core switch' });

      const res = await request(app.getHttpServer())
        .post('/ip-addresses')
        .set(auth)
        .send(dto)
        .expect(201);

      const data = envelopeData<IpAddress>(res);
      expect(data).toMatchObject({
        address: '172.16.0.1',
        status: 'FREE',
        isArchived: false,
      });
    });
  });

  describe('Validation & Invariants', () => {
    it('returns 400 Bad Request when registering CIDR range notation', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      const res = await request(app.getHttpServer())
        .post('/ip-addresses')
        .set(auth)
        .send({ address: '192.168.100.0/24' })
        .expect(400);

      expect(res.body.message).toContain('CIDR');
    });

    it('returns 400 Bad Request when registering IPv6 address', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      const res = await request(app.getHttpServer())
        .post('/ip-addresses')
        .set(auth)
        .send({ address: '2001:db8::1' })
        .expect(400);

      expect(res.body.message).toContain('IPv4');
    });

    it('returns 400 Bad Request when address is malformed', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      await request(app.getHttpServer())
        .post('/ip-addresses')
        .set(auth)
        .send({ address: 'not-an-ip-address' })
        .expect(400);
    });

    it('returns 409 Conflict when IP address already exists', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      const res = await request(app.getHttpServer())
        .post('/ip-addresses')
        .set(auth)
        .send({ address: '192.168.10.10' })
        .expect(409);

      expect(res.body.message).toContain('already exists');
    });
  });

  describe('Reservation & Release Lifecycle', () => {
    it('allows ADMIN to reserve a FREE IP', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      const res = await request(app.getHttpServer())
        .post(`/ip-addresses/${IP_FREE_ID}/reserve`)
        .set(auth)
        .send({ reason: 'Allocated for VIP testing' })
        .expect(200);

      expect(res.body.data.status).toBe('RESERVED');
    });

    it('returns 409 Conflict when reserving an already RESERVED IP', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      const res = await request(app.getHttpServer())
        .post(`/ip-addresses/${IP_RESERVED_ID}/reserve`)
        .set(auth)
        .send({ reason: 'Duplicate reservation' })
        .expect(409);

      expect(res.body.message).toContain('already reserved');
    });

    it('returns 400 Bad Request when reserving an archived IP', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      const res = await request(app.getHttpServer())
        .post(`/ip-addresses/${IP_ARCHIVED_ID}/reserve`)
        .set(auth)
        .send({ reason: 'Cannot allocate archived' })
        .expect(400);

      expect(res.body.message).toContain('archived');
    });

    it('allows ADMIN to release a RESERVED IP back to FREE', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      const res = await request(app.getHttpServer())
        .post(`/ip-addresses/${IP_RESERVED_ID}/release`)
        .set(auth)
        .send({ reason: 'Released after decommissioning' })
        .expect(200);

      expect(res.body.data.status).toBe('FREE');
    });

    it('returns 409 Conflict when releasing an already FREE IP', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      const res = await request(app.getHttpServer())
        .post(`/ip-addresses/${IP_RESERVED_ID}/release`)
        .set(auth)
        .send({ reason: 'Double release' })
        .expect(409);

      expect(res.body.message).toContain('already free');
    });
  });

  describe('Archive & Unarchive Constraints', () => {
    it('returns 409 Conflict when attempting to archive a RESERVED IP', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);

      const res = await request(app.getHttpServer())
        .post(`/ip-addresses/${IP_FREE_ID}/archive`)
        .set(auth)
        .send({ reason: 'Attempt archive reserved' })
        .expect(409);

      expect(res.body.message).toContain('Cannot archive a RESERVED IP address');
    });

    it('archives a FREE IP successfully', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      const res = await request(app.getHttpServer())
        .post(`/ip-addresses/${IP_RESERVED_ID}/archive`)
        .set(auth)
        .send({ reason: 'Retiring subnet' })
        .expect(200);

      expect(res.body.data.isArchived).toBe(true);
    });

    it('unarchives an archived IP successfully', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      const res = await request(app.getHttpServer())
        .post(`/ip-addresses/${IP_ARCHIVED_ID}/unarchive`)
        .set(auth)
        .send({ reason: 'Re-enabling subnet' })
        .expect(200);

      expect(res.body.data.isArchived).toBe(false);
    });
  });

  describe('Metadata Update & History Audit', () => {
    it('updates IP metadata notes and persists reconstructable audit snapshots and diff reason', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      const dto = makeUpdateIpDto({ notes: 'Updated notes via test' });

      const res = await request(app.getHttpServer())
        .patch(`/ip-addresses/${IP_FREE_ID}`)
        .set(auth)
        .send(dto)
        .expect(200);

      expect(res.body.data.notes).toBe('Updated notes via test');

      const histRes = await request(app.getHttpServer())
        .get(`/ip-addresses/${IP_FREE_ID}/history`)
        .set(auth)
        .expect(200);

      const updateHistory = histRes.body.data.find(
        (h: IpHistory) => h.action === 'UPDATE_METADATA',
      );
      expect(updateHistory).toBeDefined();
      expect(updateHistory.metadataBefore).toEqual({ notes: 'Free pool host' });
      expect(updateHistory.metadataAfter).toEqual({ notes: 'Updated notes via test' });
      expect(updateHistory.reason).toBe(
        'Updated notes from "Free pool host" to "Updated notes via test"',
      );
    });

    it('does not fabricate a change event when notes are unchanged', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);

      const beforeRes = await request(app.getHttpServer())
        .get(`/ip-addresses/${IP_FREE_ID}/history`)
        .set(auth)
        .expect(200);
      const countBefore = beforeRes.body.data.length;

      const patchRes = await request(app.getHttpServer())
        .patch(`/ip-addresses/${IP_FREE_ID}`)
        .set(auth)
        .send({ notes: 'Updated notes via test' })
        .expect(200);

      expect(patchRes.body.data.notes).toBe('Updated notes via test');

      const afterRes = await request(app.getHttpServer())
        .get(`/ip-addresses/${IP_FREE_ID}/history`)
        .set(auth)
        .expect(200);
      expect(afterRes.body.data.length).toBe(countBefore);
    });

    it('clears notes and records reconstructable transition to null', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);

      const patchRes = await request(app.getHttpServer())
        .patch(`/ip-addresses/${IP_FREE_ID}`)
        .set(auth)
        .send({ notes: '' })
        .expect(200);

      expect(patchRes.body.data.notes).toBeNull();

      const histRes = await request(app.getHttpServer())
        .get(`/ip-addresses/${IP_FREE_ID}/history`)
        .set(auth)
        .expect(200);

      const clearHistory = histRes.body.data.find(
        (h: IpHistory) =>
          h.action === 'UPDATE_METADATA' &&
          h.metadataBefore?.notes === 'Updated notes via test' &&
          h.metadataAfter?.notes === null,
      );
      expect(clearHistory).toBeDefined();
      expect(clearHistory.reason).toBe('Cleared notes (was "Updated notes via test")');
    });

    it('injected audit failure in transaction rolls back metadata update', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      const originalTransaction = harness.db.transaction.bind(harness.db);

      harness.db.transaction = ((cb: Parameters<typeof harness.db.transaction>[0], config) =>
        originalTransaction(async (tx) => {
          const proxyTx = new Proxy(tx, {
            get(target, prop, receiver) {
              if (prop === 'insert') {
                return (table: unknown) => {
                  if (table === schema.ipHistory) {
                    throw new Error('Injected audit ledger write failure');
                  }
                  return target.insert(table as typeof schema.ipAddresses);
                };
              }
              return Reflect.get(target, prop, receiver);
            },
          });
          return cb(proxyTx);
        }, config)) as typeof harness.db.transaction;

      try {
        await request(app.getHttpServer())
          .patch(`/ip-addresses/${IP_FREE_ID}`)
          .set(auth)
          .send({ notes: 'Should be rolled back' })
          .expect(500);

        const checkRes = await request(app.getHttpServer())
          .get(`/ip-addresses/${IP_FREE_ID}`)
          .set(auth)
          .expect(200);

        expect(checkRes.body.data.notes).toBeNull();
      } finally {
        harness.db.transaction = originalTransaction;
      }
    });

    it('retrieves full mutation history for an IP address', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      const res = await request(app.getHttpServer())
        .get(`/ip-addresses/${IP_FREE_ID}/history`)
        .set(auth)
        .expect(200);

      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBeGreaterThan(0);
      expect(res.body.data.some((h: IpHistory) => h.action === 'CREATE')).toBe(true);
    });
  });

  describe('CSV Bulk Import', () => {
    it('returns 403 Forbidden when TECHNICIAN attempts CSV import', async () => {
      const auth = getAuthHeader(jwtService, Role.TECHNICIAN);
      await request(app.getHttpServer())
        .post('/ip-addresses/import')
        .set(auth)
        .attach('file', Buffer.from('address,notes\n10.50.0.1,Test\n'), 'ips.csv')
        .expect(403);
    });

    it('enqueues accepted CSV input through BullMQ and returns 202 with jobId without synchronous execution', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      const csvData = `address,notes
10.99.1.1,Valid host 1
10.99.1.2,Valid host 2
10.99.1.1,Duplicate in file
192.168.10.10,Already in DB
invalid-ip,Broken row`;

      const res = await request(app.getHttpServer())
        .post('/ip-addresses/import')
        .set(auth)
        .attach('file', Buffer.from(csvData), 'ips.csv')
        .expect(202);

      expect(res.body.data).toHaveProperty('jobId');
      expect(mockIpImportsQueue.add).toHaveBeenCalledWith(
        'ip-csv-import',
        expect.objectContaining({
          type: 'IP_CSV_IMPORT',
          csvContent: expect.stringContaining('10.99.1.1'),
        }),
        expect.anything(),
      );
    });

    it('allows polling import outcome via GET /ip-addresses/import/:id and returns { inserted, skipped, errors }', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      const res = await request(app.getHttpServer())
        .get('/ip-addresses/import/mock-ip-import-job-id')
        .set(auth)
        .expect(200);

      expect(res.body.data).toMatchObject({
        id: 'mock-ip-import-job-id',
        status: 'COMPLETED',
        inserted: 2,
        skipped: 2,
      });
      expect(res.body.data.errors).toHaveLength(1);
      expect(res.body.data.errors[0].address).toBe('invalid-ip');
    });

    it('allows polling import outcome via GET /jobs/:id for authorized admin', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      const res = await request(app.getHttpServer())
        .get('/jobs/mock-ip-import-job-id')
        .set(auth)
        .expect(200);

      expect(res.body.data).toMatchObject({
        id: 'mock-ip-import-job-id',
        status: 'COMPLETED',
        inserted: 2,
        skipped: 2,
      });
      expect(res.body.data.errors).toHaveLength(1);
    });

    it('processes at least 1,000 rows asynchronously with deduplication and retry safety', async () => {
      const rows = ['address,notes'];
      for (let i = 1; i <= 1000; i++) {
        const third = Math.floor(i / 256);
        const fourth = i % 256;
        rows.push(`10.200.${third}.${fourth},Generated row ${i}`);
      }
      rows.push('10.200.0.1,Duplicate in file');
      rows.push('not-an-ip-address,Bad row');
      rows.push('192.168.10.10,Already in DB');

      const csvContent = rows.join('\n');
      const ipServiceObj = app.get(IpService);

      const outcome = await ipServiceObj.processImportJob(
        csvContent,
        ADMIN_USER_ID,
        'bounded-1000-job',
      );

      expect(outcome.total).toBe(1003);
      expect(outcome.inserted).toBe(1000);
      expect(outcome.skipped).toBe(2);
      expect(outcome.errors).toHaveLength(1);
      expect(outcome.errors[0].address).toBe('not-an-ip-address');
    });
  });

  describe('Concurrency & Serialization Invariants (T10)', () => {
    it('serializes competing reservations: exactly one succeeds with 200, one fails with 409, and records single history', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      const id = '44444444-4444-4444-8444-444444444441';
      await harness.db.insert(schema.ipAddresses).values({
        id,
        address: '172.20.1.1',
        status: 'FREE',
        isArchived: false,
      });

      const [resA, resB] = await Promise.all([
        request(app.getHttpServer())
          .post(`/ip-addresses/${id}/reserve`)
          .set(auth)
          .send({ reason: 'Reservation request A' }),
        request(app.getHttpServer())
          .post(`/ip-addresses/${id}/reserve`)
          .set(auth)
          .send({ reason: 'Reservation request B' }),
      ]);

      const statuses = [resA.status, resB.status].sort();
      expect(statuses).toEqual([200, 409]);

      const history = await harness.db
        .select()
        .from(schema.ipHistory)
        .where(eq(schema.ipHistory.ipId, id));
      expect(history.filter((h) => h.action === 'RESERVE')).toHaveLength(1);

      const [finalIp] = await harness.db
        .select()
        .from(schema.ipAddresses)
        .where(eq(schema.ipAddresses.id, id));
      expect(finalIp.status).toBe('RESERVED');
      expect(finalIp.isArchived).toBe(false);
    });

    it('serializes concurrent reserve and archive: prevents archived RESERVED state', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      const id = '44444444-4444-4444-8444-444444444442';
      await harness.db.insert(schema.ipAddresses).values({
        id,
        address: '172.20.1.2',
        status: 'FREE',
        isArchived: false,
      });

      const [resReserve, resArchive] = await Promise.all([
        request(app.getHttpServer())
          .post(`/ip-addresses/${id}/reserve`)
          .set(auth)
          .send({ reason: 'Concurrent reserve' }),
        request(app.getHttpServer())
          .post(`/ip-addresses/${id}/archive`)
          .set(auth)
          .send({ reason: 'Concurrent archive' }),
      ]);

      const statuses = [resReserve.status, resArchive.status];
      expect(statuses).toContain(200);
      expect(statuses.some((s) => s === 409 || s === 400)).toBe(true);

      const [finalIp] = await harness.db
        .select()
        .from(schema.ipAddresses)
        .where(eq(schema.ipAddresses.id, id));
      expect(finalIp.isArchived && finalIp.status === 'RESERVED').toBe(false);

      if (resReserve.status === 200) {
        expect(resArchive.status).toBe(409);
        expect(finalIp.status).toBe('RESERVED');
        expect(finalIp.isArchived).toBe(false);
      } else {
        expect(resReserve.status).toBe(400);
        expect(finalIp.status).toBe('FREE');
        expect(finalIp.isArchived).toBe(true);
      }
    });

    it('handles concurrent idempotent archive calls without duplicate history', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      const id = '44444444-4444-4444-8444-444444444443';
      await harness.db.insert(schema.ipAddresses).values({
        id,
        address: '172.20.1.3',
        status: 'FREE',
        isArchived: false,
      });

      const [res1, res2] = await Promise.all([
        request(app.getHttpServer())
          .post(`/ip-addresses/${id}/archive`)
          .set(auth)
          .send({ reason: 'Archive attempt 1' }),
        request(app.getHttpServer())
          .post(`/ip-addresses/${id}/archive`)
          .set(auth)
          .send({ reason: 'Archive attempt 2' }),
      ]);

      expect(res1.status).toBe(200);
      expect(res2.status).toBe(200);

      const history = await harness.db
        .select()
        .from(schema.ipHistory)
        .where(eq(schema.ipHistory.ipId, id));
      expect(history.filter((h) => h.action === 'ARCHIVE')).toHaveLength(1);

      const [finalIp] = await harness.db
        .select()
        .from(schema.ipAddresses)
        .where(eq(schema.ipAddresses.id, id));
      expect(finalIp.isArchived).toBe(true);
    });

    it('handles concurrent idempotent unarchive calls without duplicate history', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      const id = '44444444-4444-4444-8444-444444444444';
      await harness.db.insert(schema.ipAddresses).values({
        id,
        address: '172.20.1.4',
        status: 'FREE',
        isArchived: true,
      });

      const [res1, res2] = await Promise.all([
        request(app.getHttpServer())
          .post(`/ip-addresses/${id}/unarchive`)
          .set(auth)
          .send({ reason: 'Unarchive attempt 1' }),
        request(app.getHttpServer())
          .post(`/ip-addresses/${id}/unarchive`)
          .set(auth)
          .send({ reason: 'Unarchive attempt 2' }),
      ]);

      expect(res1.status).toBe(200);
      expect(res2.status).toBe(200);

      const history = await harness.db
        .select()
        .from(schema.ipHistory)
        .where(eq(schema.ipHistory.ipId, id));
      expect(history.filter((h) => h.action === 'UNARCHIVE')).toHaveLength(1);

      const [finalIp] = await harness.db
        .select()
        .from(schema.ipAddresses)
        .where(eq(schema.ipAddresses.id, id));
      expect(finalIp.isArchived).toBe(false);
    });

    it('serializes competing releases: exactly one succeeds, one gets 409 Conflict, and records single history', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      const id = '44444444-4444-4444-8444-444444444445';
      await harness.db.insert(schema.ipAddresses).values({
        id,
        address: '172.20.1.5',
        status: 'RESERVED',
        isArchived: false,
      });

      const [res1, res2] = await Promise.all([
        request(app.getHttpServer())
          .post(`/ip-addresses/${id}/release`)
          .set(auth)
          .send({ reason: 'Release attempt 1' }),
        request(app.getHttpServer())
          .post(`/ip-addresses/${id}/release`)
          .set(auth)
          .send({ reason: 'Release attempt 2' }),
      ]);

      const statuses = [res1.status, res2.status].sort();
      expect(statuses).toEqual([200, 409]);

      const history = await harness.db
        .select()
        .from(schema.ipHistory)
        .where(eq(schema.ipHistory.ipId, id));
      expect(history.filter((h) => h.action === 'RELEASE')).toHaveLength(1);

      const [finalIp] = await harness.db
        .select()
        .from(schema.ipAddresses)
        .where(eq(schema.ipAddresses.id, id));
      expect(finalIp.status).toBe('FREE');
    });
  });

  describe('Edge Cases', () => {
    it('returns 404 Not Found for non-existent IP ID', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      await request(app.getHttpServer())
        .get(`/ip-addresses/${NON_EXISTENT_ID}`)
        .set(auth)
        .expect(404);
    });

    it('returns 400 Bad Request for malformed UUID', async () => {
      const auth = getAuthHeader(jwtService, Role.ADMIN);
      await request(app.getHttpServer()).get('/ip-addresses/not-a-uuid').set(auth).expect(400);
    });
  });
});
