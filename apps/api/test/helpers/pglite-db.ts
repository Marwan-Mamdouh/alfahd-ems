import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import type { TestingModuleBuilder } from '@nestjs/testing';
import { drizzle, type PgliteDatabase } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { DRIZZLE, DRIZZLE_POOL } from '../../src/database/database.module.js';
import * as schema from '../../src/database/schema/index.js';

const MIGRATIONS_FOLDER = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../drizzle',
);

export type PgliteTestDbClient = PgliteDatabase<typeof schema>;

export interface PgliteTestDb {
  client: PGlite;
  db: PgliteTestDbClient;
  reset: () => Promise<void>;
  close: () => Promise<void>;
}

let templateSnapshotPromise: Promise<File | Blob> | undefined;

async function buildTemplateSnapshot(): Promise<File | Blob> {
  const client = await PGlite.create();
  try {
    const db = drizzle(client, { schema });
    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
    return await client.dumpDataDir('none');
  } finally {
    await client.close();
  }
}

function getTemplateSnapshot(): Promise<File | Blob> {
  if (!templateSnapshotPromise) {
    templateSnapshotPromise = buildTemplateSnapshot().catch((error: unknown) => {
      templateSnapshotPromise = undefined;
      throw error;
    });
  }
  return templateSnapshotPromise;
}

export async function createPgliteTestDb(): Promise<PgliteTestDb> {
  const snapshot = await getTemplateSnapshot();
  const client = await PGlite.create({ loadDataDir: snapshot });
  const db = drizzle(client, { schema });

  const reset = async (): Promise<void> => {
    const result = await client.query<{ tablename: string }>(
      "SELECT tablename FROM pg_tables WHERE schemaname = 'public'",
    );
    if (result.rows.length === 0) return;

    const quotedTables = result.rows
      .map((row) => `"${row.tablename.replace(/"/g, '""')}"`)
      .join(', ');
    await client.exec(`TRUNCATE TABLE ${quotedTables} RESTART IDENTITY CASCADE`);
  };

  const close = async (): Promise<void> => {
    await client.close();
  };

  return { client, db, reset, close };
}

export function overridePgliteDatabase(
  builder: TestingModuleBuilder,
  harness: PgliteTestDb,
): TestingModuleBuilder {
  return builder
    .overrideProvider(DRIZZLE)
    .useValue(harness.db)
    .overrideProvider(DRIZZLE_POOL)
    .useValue({ end: async () => {} });
}
