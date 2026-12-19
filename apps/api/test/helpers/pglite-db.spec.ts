import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Test } from '@nestjs/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DatabaseModule, DatabaseService } from '../../src/database/database.module.js';
import { attendanceRecords, users } from '../../src/database/schema/index.js';
import { createPgliteTestDb, overridePgliteDatabase, type PgliteTestDb } from './pglite-db.js';

function getPgErrorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const err = error as { code?: unknown; cause?: { code?: unknown } };
  if (typeof err.code === 'string') return err.code;
  if (typeof err.cause?.code === 'string') return err.cause.code;
  return undefined;
}

const journalPath = path.resolve(import.meta.dirname, '../../drizzle/meta/_journal.json');
const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as { entries: unknown[] };
const expectedMigrationCount = journal.entries.length;

describe('PGLite test database harness', () => {
  let harness: PgliteTestDb;

  beforeAll(async () => {
    harness = await createPgliteTestDb();
  }, 60_000);

  beforeEach(async () => {
    await harness.reset();
  });

  afterAll(async () => {
    await harness?.close();
  });

  it('applies all drizzle migrations cleanly without Docker', async () => {
    const result = await harness.db.execute(
      sql`SELECT count(*)::int AS count FROM drizzle.__drizzle_migrations`,
    );
    const count = Number(result.rows[0]?.count ?? 0);
    expect(expectedMigrationCount).toBeGreaterThanOrEqual(1);
    expect(count).toBe(expectedMigrationCount);

    const tables = await harness.db.execute(
      sql`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`,
    );
    const names = tables.rows.map((row) => String(row.tablename));
    expect(names).toContain('users');
    expect(names).toContain('warehouses');
    expect(names).toContain('routers');
    expect(names).toContain('tickets');
  });

  it('enforces unique constraints with Postgres error code 23505', async () => {
    await harness.db.insert(users).values({
      name: 'Alice',
      email: 'dup@alfahd.local',
      passwordHash: 'hashed',
      role: 'ADMIN',
    });

    let caught: unknown;
    try {
      await harness.db.insert(users).values({
        name: 'Bob',
        email: 'dup@alfahd.local',
        passwordHash: 'hashed',
        role: 'CS',
      });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeDefined();
    expect(getPgErrorCode(caught)).toBe('23505');
  });

  it('enforces foreign key constraints with Postgres error code 23503', async () => {
    let caught: unknown;
    try {
      await harness.db.insert(attendanceRecords).values({
        userId: '00000000-0000-4000-8000-000000000099',
        workDate: '2026-01-15',
        checkInAt: new Date('2026-01-15T08:00:00.000Z'),
        checkInLat: 30.0444,
        checkInLng: 31.2357,
        checkInDistanceM: 12,
        status: 'ON_TIME',
      });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeDefined();
    expect(getPgErrorCode(caught)).toBe('23503');
  });

  it('clears persisted rows on reset() with zero cross-test leakage', async () => {
    await harness.db.insert(users).values({
      name: 'Temp User',
      email: 'temp@alfahd.local',
      passwordHash: 'hashed',
      role: 'TECHNICIAN',
    });

    const beforeReset = await harness.db.select().from(users);
    expect(beforeReset).toHaveLength(1);

    await harness.reset();

    const afterReset = await harness.db.select().from(users);
    expect(afterReset).toHaveLength(0);

    const migrationsAfterReset = await harness.db.execute(
      sql`SELECT count(*)::int AS count FROM drizzle.__drizzle_migrations`,
    );
    expect(expectedMigrationCount).toBeGreaterThanOrEqual(1);
    expect(Number(migrationsAfterReset.rows[0]?.count ?? 0)).toBe(expectedMigrationCount);
  });

  it('overrides DRIZZLE and DRIZZLE_POOL safely for NestJS modules', async () => {
    const moduleRef = await overridePgliteDatabase(
      Test.createTestingModule({
        imports: [DatabaseModule],
      }),
      harness,
    ).compile();

    const dbService = moduleRef.get(DatabaseService);
    expect(dbService.db).toBe(harness.db);

    await expect(moduleRef.close()).resolves.toBeUndefined();
  });
});
