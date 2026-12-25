import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Logger } from '@nestjs/common';

const mocks = vi.hoisted(() => ({
  existsSync: vi.fn(),
  migrate: vi.fn(),
  drizzle: vi.fn(),
  poolConnect: vi.fn(),
  poolEnd: vi.fn(),
  poolOn: vi.fn(),
  clientQuery: vi.fn(),
  clientRelease: vi.fn(),
}));

vi.mock('node:fs', () => ({
  existsSync: mocks.existsSync,
}));

vi.mock('drizzle-orm/node-postgres/migrator', () => ({
  migrate: mocks.migrate,
}));

vi.mock('drizzle-orm/node-postgres', () => ({
  drizzle: mocks.drizzle,
}));

vi.mock('pg', () => ({
  Pool: vi.fn().mockImplementation(function PoolMock() {
    return {
      connect: mocks.poolConnect,
      end: mocks.poolEnd,
      on: mocks.poolOn,
    };
  }),
}));

import {
  DEFAULT_ADVISORY_LOCK_ID,
  runDatabaseMigrations,
  shouldSkipAutoMigrations,
} from './run-migrations.js';

describe('shouldSkipAutoMigrations', () => {
  it('skips when NODE_ENV=test unless forced or RUN_MIGRATIONS_ON_BOOT=true', () => {
    expect(
      shouldSkipAutoMigrations({
        nodeEnv: 'test',
        databaseUrl: 'postgres://u:p@remote.db:5432/db',
      }),
    ).toEqual({
      skip: true,
      reason: 'NODE_ENV=test',
    });
    expect(
      shouldSkipAutoMigrations({
        nodeEnv: 'test',
        runMigrationsOnBoot: 'true',
        databaseUrl: 'postgres://u:p@remote.db:5432/db',
      }),
    ).toEqual({ skip: false });
    expect(
      shouldSkipAutoMigrations({
        nodeEnv: 'test',
        databaseUrl: 'postgres://u:p@remote.db:5432/db',
        force: true,
      }),
    ).toEqual({ skip: false });
  });

  it('skips when RUN_MIGRATIONS_ON_BOOT=false', () => {
    expect(
      shouldSkipAutoMigrations({
        nodeEnv: 'production',
        runMigrationsOnBoot: 'false',
        databaseUrl: 'postgres://u:p@db.railway.internal:5432/alfahd_ems',
      }),
    ).toEqual({
      skip: true,
      reason: 'RUN_MIGRATIONS_ON_BOOT=false',
    });
  });

  it('skips local postgres hosts by default unless RUN_MIGRATIONS_ON_BOOT=true', () => {
    expect(
      shouldSkipAutoMigrations({
        nodeEnv: 'development',
        databaseUrl: 'postgres://user:pass@localhost:5432/alfahd_ems',
      }).skip,
    ).toBe(true);
    expect(
      shouldSkipAutoMigrations({
        nodeEnv: 'development',
        databaseUrl: 'postgres://user:pass@127.0.0.1:5432/alfahd_ems',
      }).skip,
    ).toBe(true);
    expect(
      shouldSkipAutoMigrations({
        nodeEnv: 'development',
        databaseUrl: 'postgresql://user:pass@[::1]:5432/alfahd_ems',
      }).skip,
    ).toBe(true);
    expect(
      shouldSkipAutoMigrations({
        nodeEnv: 'development',
        runMigrationsOnBoot: 'true',
        databaseUrl: 'postgres://user:pass@localhost:5432/alfahd_ems',
      }),
    ).toEqual({ skip: false });
  });

  it('runs for remote database URLs (including passwords with special characters)', () => {
    expect(
      shouldSkipAutoMigrations({
        nodeEnv: 'production',
        databaseUrl:
          'postgresql://postgres.ref:;pw~test@aws-0-eu-west-1.pooler.example.com:5432/postgres',
      }),
    ).toEqual({ skip: false });
  });
});

describe('runDatabaseMigrations', () => {
  const mockLogger: Pick<Logger, 'log' | 'warn' | 'error'> = {
    log: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.existsSync.mockReturnValue(true);
    mocks.drizzle.mockReturnValue({ __mockDb: true });
    mocks.migrate.mockResolvedValue(undefined);
    mocks.poolEnd.mockResolvedValue(undefined);
    mocks.poolConnect.mockResolvedValue({
      query: mocks.clientQuery,
      release: mocks.clientRelease,
    });
  });

  it('throws cleanly when meta/_journal.json is missing', async () => {
    mocks.existsSync.mockReturnValue(false);

    await expect(
      runDatabaseMigrations('postgres://u:p@host:5432/db', {
        migrationsFolder: '/app/drizzle',
        logger: mockLogger,
      }),
    ).rejects.toThrow('Drizzle migrations journal not found');

    expect(mocks.poolConnect).not.toHaveBeenCalled();
  });

  it('runs migrations on a fresh database and reports applied count', async () => {
    let trackedCount = 0;
    mocks.migrate.mockImplementation(() => {
      trackedCount = 7;
      return Promise.resolve();
    });

    mocks.clientQuery.mockImplementation((sqlText: string) => {
      if (sqlText.includes('to_regclass')) {
        return Promise.resolve({
          rows: [{ table_name: trackedCount > 0 ? '"drizzle"."__drizzle_migrations"' : null }],
        });
      }
      if (sqlText.includes('COUNT(*)')) {
        return Promise.resolve({ rows: [{ count: String(trackedCount) }] });
      }
      return Promise.resolve({ rows: [] });
    });

    const result = await runDatabaseMigrations('postgres://u:p@host:5432/db', {
      migrationsFolder: '/app/drizzle',
      logger: mockLogger,
    });

    expect(result).toEqual({ appliedCount: 7, totalTrackedCount: 7 });
    expect(mocks.poolOn).toHaveBeenCalledWith('error', expect.any(Function));
    expect(mocks.clientQuery).toHaveBeenCalledWith("SET lock_timeout = '30s'");
    expect(mocks.clientQuery).toHaveBeenCalledWith('RESET lock_timeout');
    const setLockIdx = mocks.clientQuery.mock.calls.findIndex(
      ([sql]) => sql === "SET lock_timeout = '30s'",
    );
    const lockIdx = mocks.clientQuery.mock.calls.findIndex(
      ([sql]) => sql === 'SELECT pg_advisory_lock($1)',
    );
    const resetLockIdx = mocks.clientQuery.mock.calls.findIndex(
      ([sql]) => sql === 'RESET lock_timeout',
    );
    expect(setLockIdx).toBeGreaterThanOrEqual(0);
    expect(lockIdx).toBeGreaterThan(setLockIdx);
    expect(resetLockIdx).toBeGreaterThan(lockIdx);
    expect(mocks.clientQuery.mock.invocationCallOrder[resetLockIdx]).toBeLessThan(
      mocks.migrate.mock.invocationCallOrder[0],
    );
    expect(mocks.migrate).toHaveBeenCalledWith(
      { __mockDb: true },
      {
        migrationsFolder: '/app/drizzle',
        migrationsSchema: 'drizzle',
        migrationsTable: '__drizzle_migrations',
      },
    );
    expect(mocks.clientQuery).toHaveBeenCalledWith('SELECT pg_advisory_lock($1)', [
      DEFAULT_ADVISORY_LOCK_ID,
    ]);
    expect(mocks.clientQuery).toHaveBeenCalledWith('SELECT pg_advisory_unlock($1)', [
      DEFAULT_ADVISORY_LOCK_ID,
    ]);
    expect(mocks.clientRelease).toHaveBeenCalledTimes(1);
    expect(mocks.poolEnd).toHaveBeenCalledTimes(1);
  });

  it('supports custom migrationsSchema, migrationsTable, and advisoryLockId', async () => {
    let trackedCount = 4;
    mocks.migrate.mockImplementation(() => {
      trackedCount = 7;
      return Promise.resolve();
    });

    mocks.clientQuery.mockImplementation((sqlText: string) => {
      if (sqlText.includes('to_regclass')) {
        return Promise.resolve({ rows: [{ table_name: '"custom_schema"."custom_migrations"' }] });
      }
      if (sqlText.includes('COUNT(*)')) {
        return Promise.resolve({ rows: [{ count: String(trackedCount) }] });
      }
      return Promise.resolve({ rows: [] });
    });

    const result = await runDatabaseMigrations('postgres://u:p@host:5432/db', {
      migrationsFolder: '/custom/migrations',
      migrationsSchema: 'custom_schema',
      migrationsTable: 'custom_migrations',
      advisoryLockId: 999001,
      logger: mockLogger,
    });

    expect(result).toEqual({ appliedCount: 3, totalTrackedCount: 7 });
    expect(mocks.migrate).toHaveBeenCalledWith(
      { __mockDb: true },
      {
        migrationsFolder: '/custom/migrations',
        migrationsSchema: 'custom_schema',
        migrationsTable: 'custom_migrations',
      },
    );
    expect(mocks.clientQuery).toHaveBeenCalledWith('SELECT pg_advisory_lock($1)', [999001]);
    expect(mocks.clientQuery).toHaveBeenCalledWith('SELECT pg_advisory_unlock($1)', [999001]);
  });

  it('reports zero applied when database is already up to date', async () => {
    mocks.clientQuery.mockImplementation((sqlText: string) => {
      if (sqlText.includes('to_regclass')) {
        return Promise.resolve({ rows: [{ table_name: '"drizzle"."__drizzle_migrations"' }] });
      }
      if (sqlText.includes('COUNT(*)')) {
        return Promise.resolve({ rows: [{ count: '7' }] });
      }
      return Promise.resolve({ rows: [] });
    });

    const result = await runDatabaseMigrations('postgres://u:p@host:5432/db', {
      migrationsFolder: '/app/drizzle',
      logger: mockLogger,
    });

    expect(result).toEqual({ appliedCount: 0, totalTrackedCount: 7 });
    expect(mockLogger.log).toHaveBeenCalledWith(
      'Database migrations are up to date (total tracked: 7).',
    );
  });

  it('always releases advisory lock, client, and pool even when migrate throws', async () => {
    mocks.migrate.mockRejectedValue(new Error('Migration SQL syntax failure'));
    mocks.clientQuery.mockImplementation((sqlText: string) => {
      if (sqlText.includes('to_regclass')) {
        return Promise.resolve({ rows: [{ table_name: '"drizzle"."__drizzle_migrations"' }] });
      }
      if (sqlText.includes('COUNT(*)')) {
        return Promise.resolve({ rows: [{ count: '4' }] });
      }
      return Promise.resolve({ rows: [] });
    });

    await expect(
      runDatabaseMigrations('postgres://u:p@host:5432/db', {
        migrationsFolder: '/app/drizzle',
        logger: mockLogger,
      }),
    ).rejects.toThrow('Migration SQL syntax failure');

    expect(mocks.clientQuery).toHaveBeenCalledWith('SELECT pg_advisory_unlock($1)', [
      DEFAULT_ADVISORY_LOCK_ID,
    ]);
    expect(mocks.clientRelease).toHaveBeenCalledWith(true);
    expect(mocks.poolEnd).toHaveBeenCalledTimes(1);
  });

  it('closes pool even when pool.connect() throws', async () => {
    mocks.poolConnect.mockRejectedValueOnce(new Error('Connection refused'));

    await expect(
      runDatabaseMigrations('postgres://u:p@host:5432/db', {
        migrationsFolder: '/app/drizzle',
        logger: mockLogger,
      }),
    ).rejects.toThrow('Connection refused');

    expect(mocks.clientRelease).not.toHaveBeenCalled();
    expect(mocks.poolEnd).toHaveBeenCalledTimes(1);
  });

  it('logs unexpected pool errors via pool error handler', async () => {
    mocks.clientQuery.mockImplementation((sqlText: string) => {
      if (sqlText.includes('to_regclass')) {
        return Promise.resolve({ rows: [{ table_name: '"drizzle"."__drizzle_migrations"' }] });
      }
      if (sqlText.includes('COUNT(*)')) {
        return Promise.resolve({ rows: [{ count: '1' }] });
      }
      return Promise.resolve({ rows: [] });
    });

    await runDatabaseMigrations('postgres://u:p@host:5432/db', {
      migrationsFolder: '/app/drizzle',
      logger: mockLogger,
    });

    const errorHandler = mocks.poolOn.mock.calls.find(([event]) => event === 'error')?.[1] as
      ((err: Error) => void) | undefined;
    expect(errorHandler).toBeDefined();
    errorHandler?.(new Error('terminating connection due to administrator command'));
    expect(mockLogger.error).toHaveBeenCalledWith(
      'Unexpected migration pool error: terminating connection due to administrator command',
    );
  });

  it('does not call pg_advisory_unlock and still destroys client and ends pool when pg_advisory_lock fails', async () => {
    mocks.clientQuery.mockImplementation((sqlText: string) => {
      if (sqlText.includes('pg_advisory_lock')) {
        return Promise.reject(new Error('canceling statement due to lock timeout'));
      }
      return Promise.resolve({ rows: [] });
    });

    await expect(
      runDatabaseMigrations('postgres://u:p@host:5432/db', {
        migrationsFolder: '/app/drizzle',
        logger: mockLogger,
      }),
    ).rejects.toThrow('canceling statement due to lock timeout');

    expect(mocks.clientQuery).not.toHaveBeenCalledWith('SELECT pg_advisory_unlock($1)', [
      DEFAULT_ADVISORY_LOCK_ID,
    ]);
    expect(mocks.clientRelease).toHaveBeenCalledWith(true);
    expect(mocks.poolEnd).toHaveBeenCalledTimes(1);
  });

  it('rejects invalid lockTimeout values before connecting to pool', async () => {
    await expect(
      runDatabaseMigrations('postgres://u:p@host:5432/db', {
        migrationsFolder: '/app/drizzle',
        lockTimeout: '30s; DROP TABLE users',
        logger: mockLogger,
      }),
    ).rejects.toThrow('Invalid lockTimeout value');

    expect(mocks.poolConnect).not.toHaveBeenCalled();
  });
});
