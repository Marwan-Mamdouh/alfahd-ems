import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Test, type TestingModule } from '@nestjs/testing';
import { count, eq } from 'drizzle-orm';
import {
  createPgliteTestDb,
  overridePgliteDatabase,
  type PgliteTestDb,
} from '../../../test/helpers/pglite-db.js';
import { DRIZZLE, DRIZZLE_POOL } from '../../database/database.module.js';
import * as schema from '../../database/schema/index.js';
import { RepositoryService } from '../repository/repository.service.js';
import { ProductsRepository } from '../repository/repositories/products.repository.js';
import { WarehousesRepository } from '../repository/repositories/warehouses.repository.js';
import { InventoryRepository } from '../repository/repositories/inventory.repository.js';
import { RoutersRepository } from '../repository/repositories/routers.repository.js';
import { IpRepository } from '../repository/repositories/ip.repository.js';
import { UsersRepository } from '../repository/repositories/users.repository.js';
import { IpService } from './ip.service.js';

describe('IpService.processImportJob (PGLite)', () => {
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
        ProductsRepository,
        WarehousesRepository,
        InventoryRepository,
        RoutersRepository,
        IpRepository,
        UsersRepository,
        RepositoryService,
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

  it('batch-inserts valid IPv4 addresses, logs CREATE ip_history tagged with jobId, and writes zero ip_import_row_outcomes rows', async () => {
    const jobId = randomUUID();
    const csv = ['address,notes', '10.10.0.1,Gateway', '10.10.0.2,Branch A', '10.10.0.3,'].join(
      '\n',
    );

    const result = await service.processImportJob(csv, actorId, jobId);

    expect(result).toEqual({
      total: 3,
      inserted: 3,
      skipped: 0,
      errors: [],
    });

    const ips = await harness.db.select().from(schema.ipAddresses);
    expect(ips).toHaveLength(3);
    expect(ips.map((row) => row.address.split('/')[0]).sort()).toEqual([
      '10.10.0.1',
      '10.10.0.2',
      '10.10.0.3',
    ]);

    const history = await harness.db.select().from(schema.ipHistory);
    expect(history).toHaveLength(3);
    for (const entry of history) {
      expect(entry.action).toBe('CREATE');
      expect(entry.fromStatus).toBe('FREE');
      expect(entry.toStatus).toBe('FREE');
      expect(entry.reason).toBe(`Bulk CSV import (job:${jobId})`);
      expect(entry.actorId).toBe(actorId);
    }

    const [{ value: outcomeRows }] = await harness.db
      .select({ value: count() })
      .from(schema.ipImportRowOutcomes);
    expect(Number(outcomeRows)).toBe(0);
  });

  it('skips in-file duplicates and pre-existing database addresses while preserving valid inserts', async () => {
    await harness.db.insert(schema.ipAddresses).values({
      address: '10.20.0.2',
      status: 'FREE',
      isArchived: false,
      notes: 'Pre-existing IP',
    });

    const jobId = randomUUID();
    const csv = [
      'address,notes',
      '10.20.0.1,New first',
      '10.20.0.1,In-file duplicate',
      '10.20.0.2,Already in DB',
      '10.20.0.3,New second',
    ].join('\n');

    const result = await service.processImportJob(csv, actorId, jobId);

    expect(result).toEqual({
      total: 4,
      inserted: 2,
      skipped: 2,
      errors: [],
    });

    const history = await harness.db.select().from(schema.ipHistory);
    expect(history).toHaveLength(2);
    expect(history.every((h) => h.reason === `Bulk CSV import (job:${jobId})`)).toBe(true);

    const [{ value: outcomeRows }] = await harness.db
      .select({ value: count() })
      .from(schema.ipImportRowOutcomes);
    expect(Number(outcomeRows)).toBe(0);
  });

  it('reports exact 1-based physical line numbers and client-safe error reasons for empty, invalid, CIDR, and IPv6 rows', async () => {
    const jobId = randomUUID();
    const csv = [
      '',
      'address,notes',
      '',
      ',Missing address',
      '999.999.999.999,Invalid octet',
      '192.168.1.0/24,CIDR blocked',
      '2001:db8::1,IPv6 blocked',
      '10.30.0.1,Valid row',
    ].join('\n');

    const result = await service.processImportJob(csv, actorId, jobId);

    expect(result).toEqual({
      total: 5,
      inserted: 1,
      skipped: 0,
      errors: [
        { row: 4, address: '', reason: 'Empty address field' },
        {
          row: 5,
          address: '999.999.999.999',
          reason: 'Invalid IPv4 host address format (no CIDR or IPv6 allowed)',
        },
        {
          row: 6,
          address: '192.168.1.0/24',
          reason: 'Invalid IPv4 host address format (no CIDR or IPv6 allowed)',
        },
        {
          row: 7,
          address: '2001:db8::1',
          reason: 'Invalid IPv4 host address format (no CIDR or IPv6 allowed)',
        },
      ],
    });

    const ips = await harness.db.select().from(schema.ipAddresses);
    expect(ips).toHaveLength(1);
    expect(ips[0].address.split('/')[0]).toBe('10.30.0.1');

    const [{ value: outcomeRows }] = await harness.db
      .select({ value: count() })
      .from(schema.ipImportRowOutcomes);
    expect(Number(outcomeRows)).toBe(0);
  });

  it('is retry-idempotent for the same jobId and returns identical counts without duplicating ip_history', async () => {
    const otherJobId = randomUUID();
    const [preExisting] = await harness.db
      .insert(schema.ipAddresses)
      .values({ address: '10.40.0.2', status: 'FREE', isArchived: false })
      .returning();
    await harness.db.insert(schema.ipHistory).values({
      ipId: preExisting.id,
      fromStatus: 'FREE',
      toStatus: 'FREE',
      action: 'CREATE',
      reason: `Bulk CSV import (job:${otherJobId})`,
      actorId,
    });

    const jobId = randomUUID();
    const csv = [
      'address,notes',
      '10.40.0.1,Inserted by this job',
      '10.40.0.1,In-file duplicate',
      '10.40.0.2,Inserted by other job',
      '10.40.0.3,Also inserted by this job',
      'not-an-ip,Invalid',
    ].join('\n');

    const first = await service.processImportJob(csv, actorId, jobId);
    const retry = await service.processImportJob(csv, actorId, jobId);

    expect(first).toEqual({
      total: 5,
      inserted: 2,
      skipped: 2,
      errors: [
        {
          row: 6,
          address: 'not-an-ip',
          reason: 'Invalid IPv4 host address format (no CIDR or IPv6 allowed)',
        },
      ],
    });
    expect(retry).toEqual(first);

    const jobHistory = await harness.db
      .select()
      .from(schema.ipHistory)
      .where(eq(schema.ipHistory.reason, `Bulk CSV import (job:${jobId})`));
    expect(jobHistory).toHaveLength(2);

    const [{ value: outcomeRows }] = await harness.db
      .select({ value: count() })
      .from(schema.ipImportRowOutcomes);
    expect(Number(outcomeRows)).toBe(0);
  });

  it('handles multi-chunk imports (> 500 rows) atomically in a single transaction', async () => {
    const jobId = randomUUID();
    const rows = ['address,notes'];
    for (let i = 0; i < 650; i++) {
      rows.push(`10.50.${Math.floor(i / 256)}.${i % 256},Row ${i + 1}`);
    }
    const csv = rows.join('\n');

    const first = await service.processImportJob(csv, actorId, jobId);
    expect(first).toEqual({
      total: 650,
      inserted: 650,
      skipped: 0,
      errors: [],
    });

    const retry = await service.processImportJob(csv, actorId, jobId);
    expect(retry).toEqual(first);

    const [{ value: ipCount }] = await harness.db
      .select({ value: count() })
      .from(schema.ipAddresses);
    const [{ value: historyCount }] = await harness.db
      .select({ value: count() })
      .from(schema.ipHistory);
    const [{ value: outcomeRows }] = await harness.db
      .select({ value: count() })
      .from(schema.ipImportRowOutcomes);

    expect(Number(ipCount)).toBe(650);
    expect(Number(historyCount)).toBe(650);
    expect(Number(outcomeRows)).toBe(0);
  });
});
