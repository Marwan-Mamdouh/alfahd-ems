import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Logger } from '@nestjs/common';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool, type PoolClient } from 'pg';

export const DEFAULT_ADVISORY_LOCK_ID = 849201731;
export const DEFAULT_LOCK_TIMEOUT = '30s';
const LOCK_TIMEOUT_PATTERN = /^\d+(?:ms|s|min|h|d)?$/i;
const DEFAULT_MIGRATIONS_SCHEMA = 'drizzle';
const DEFAULT_MIGRATIONS_TABLE = '__drizzle_migrations';
const DEFAULT_MIGRATIONS_FOLDER = fileURLToPath(new URL('../../drizzle', import.meta.url));
const LOCAL_DB_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);

export interface RunMigrationsOptions {
  migrationsFolder?: string;
  migrationsSchema?: string;
  migrationsTable?: string;
  advisoryLockId?: number;
  lockTimeout?: string;
  logger?: Pick<Logger, 'log' | 'warn' | 'error'>;
}

export interface RunMigrationsResult {
  appliedCount: number;
  totalTrackedCount: number;
}

export interface ShouldSkipMigrationOptions {
  nodeEnv?: string;
  runMigrationsOnBoot?: 'true' | 'false';
  databaseUrl?: string;
  force?: boolean;
}

export interface ShouldSkipMigrationResult {
  skip: boolean;
  reason?: string;
}

function quoteIdentifier(identifier: string): string {
  return `"${identifier.replace(/"/g, '""')}"`;
}

function formatQualifiedTable(migrationsSchema: string, migrationsTable: string): string {
  return `${quoteIdentifier(migrationsSchema)}.${quoteIdentifier(migrationsTable)}`;
}

function extractDatabaseHost(databaseUrl: string): string | null {
  try {
    return new URL(databaseUrl).hostname.replace(/^\[|\]$/g, '').toLowerCase();
  } catch {
    const match = databaseUrl.match(/@(\[[^\]]+\]|[^:/?#]+)(?::\d+)?(?:\/|\?|$)/);
    return match ? match[1].replace(/^\[|\]$/g, '').toLowerCase() : null;
  }
}

export function shouldSkipAutoMigrations(
  options: ShouldSkipMigrationOptions,
): ShouldSkipMigrationResult {
  if (options.force) {
    return { skip: false };
  }

  if (options.runMigrationsOnBoot === 'false') {
    return { skip: true, reason: 'RUN_MIGRATIONS_ON_BOOT=false' };
  }

  if (options.runMigrationsOnBoot === 'true') {
    return { skip: false };
  }

  if (options.nodeEnv === 'test') {
    return { skip: true, reason: 'NODE_ENV=test' };
  }

  if (options.databaseUrl) {
    const host = extractDatabaseHost(options.databaseUrl);
    if (host && LOCAL_DB_HOSTS.has(host)) {
      return {
        skip: true,
        reason: `local database host (${host}); run "pnpm db:migrate" or set RUN_MIGRATIONS_ON_BOOT=true to run automatically`,
      };
    }
  }

  return { skip: false };
}

async function getTrackedMigrationsCount(
  client: PoolClient,
  qualifiedTable: string,
): Promise<number> {
  const regResult = await client.query<{ table_name: string | null }>(
    'SELECT to_regclass($1) AS table_name',
    [qualifiedTable],
  );
  if (!regResult.rows[0]?.table_name) {
    return 0;
  }

  const result = await client.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM ${qualifiedTable}`,
  );
  return Number(result.rows[0]?.count ?? '0');
}

export async function runDatabaseMigrations(
  connectionString: string,
  options: RunMigrationsOptions = {},
): Promise<RunMigrationsResult> {
  const logger = options.logger ?? new Logger('DatabaseMigrator');
  const migrationsFolder = options.migrationsFolder ?? DEFAULT_MIGRATIONS_FOLDER;
  const migrationsSchema = options.migrationsSchema ?? DEFAULT_MIGRATIONS_SCHEMA;
  const migrationsTable = options.migrationsTable ?? DEFAULT_MIGRATIONS_TABLE;
  const advisoryLockId = options.advisoryLockId ?? DEFAULT_ADVISORY_LOCK_ID;
  const lockTimeout = options.lockTimeout ?? DEFAULT_LOCK_TIMEOUT;
  if (!LOCK_TIMEOUT_PATTERN.test(lockTimeout)) {
    throw new Error(
      `Invalid lockTimeout value "${lockTimeout}"; expected PostgreSQL interval like "30s" or "5000ms".`,
    );
  }
  const qualifiedTable = formatQualifiedTable(migrationsSchema, migrationsTable);
  const journalPath = path.join(migrationsFolder, 'meta', '_journal.json');

  if (!fs.existsSync(journalPath)) {
    throw new Error(`Drizzle migrations journal not found at ${journalPath}`);
  }

  const pool = new Pool({ connectionString, max: 1 });
  pool.on('error', (poolError) => {
    logger.error(`Unexpected migration pool error: ${poolError.message}`);
  });

  let client: PoolClient | undefined;
  let lockAcquired = false;
  let destroyClient = false;

  try {
    client = await pool.connect();
    await client.query(`SET lock_timeout = '${lockTimeout}'`);
    await client.query('SELECT pg_advisory_lock($1)', [advisoryLockId]);
    lockAcquired = true;
    await client.query('RESET lock_timeout');

    const countBeforeMigrate = await getTrackedMigrationsCount(client, qualifiedTable);

    await migrate(drizzle(client), {
      migrationsFolder,
      migrationsSchema,
      migrationsTable,
    });

    const countAfterMigrate = await getTrackedMigrationsCount(client, qualifiedTable);
    const appliedCount = Math.max(0, countAfterMigrate - countBeforeMigrate);

    if (appliedCount > 0) {
      logger.log(
        `Applied ${appliedCount} new database migration(s) (total tracked: ${countAfterMigrate}).`,
      );
    } else {
      logger.log(`Database migrations are up to date (total tracked: ${countAfterMigrate}).`);
    }

    return {
      appliedCount,
      totalTrackedCount: countAfterMigrate,
    };
  } catch (error) {
    destroyClient = true;
    throw error;
  } finally {
    if (lockAcquired && client) {
      try {
        await client.query('SELECT pg_advisory_unlock($1)', [advisoryLockId]);
      } catch (unlockError) {
        logger.warn(`Failed to release migration advisory lock: ${String(unlockError)}`);
      }
    }
    if (client) {
      client.release(destroyClient ? true : undefined);
    }
    await pool.end();
  }
}
