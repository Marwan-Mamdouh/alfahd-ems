import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Logger } from '@nestjs/common';
import { z } from 'zod';
import { runDatabaseMigrations, shouldSkipAutoMigrations } from './run-migrations.js';

export const migrationCliEnvSchema = z.object({
  DATABASE_URL: z.string().url().optional(),
  MIGRATION_DATABASE_URL: z.string().url().optional(),
  RUN_MIGRATIONS_ON_BOOT: z.enum(['true', 'false']).optional(),
  DRIZZLE_MIGRATIONS_FOLDER: z.string().min(1).optional(),
  NODE_ENV: z.string().optional(),
});

export type MigrationCliEnv = z.infer<typeof migrationCliEnvSchema>;

export function parseMigrationCliEnv(env: NodeJS.ProcessEnv): MigrationCliEnv {
  return migrationCliEnvSchema.parse({
    DATABASE_URL: env.DATABASE_URL,
    MIGRATION_DATABASE_URL: env.MIGRATION_DATABASE_URL,
    RUN_MIGRATIONS_ON_BOOT: env.RUN_MIGRATIONS_ON_BOOT,
    DRIZZLE_MIGRATIONS_FOLDER: env.DRIZZLE_MIGRATIONS_FOLDER,
    NODE_ENV: env.NODE_ENV,
  });
}

export interface RunMigrationCliDeps {
  runMigrations?: typeof runDatabaseMigrations;
  logger?: Pick<Logger, 'log' | 'warn' | 'error'>;
}

export async function runMigrationCli(
  env: NodeJS.ProcessEnv = process.env,
  argv: string[] = process.argv,
  deps: RunMigrationCliDeps = {},
): Promise<void> {
  if (env.NODE_ENV !== 'production') {
    await import('dotenv/config').catch(() => undefined);
  }

  const logger = deps.logger ?? new Logger('DatabaseMigrationCLI');
  const parsedEnv = parseMigrationCliEnv(env);
  const force = argv.includes('--force');
  const connectionString = parsedEnv.MIGRATION_DATABASE_URL ?? parsedEnv.DATABASE_URL;
  const migrationsFolder = parsedEnv.DRIZZLE_MIGRATIONS_FOLDER;

  const decision = shouldSkipAutoMigrations({
    nodeEnv: parsedEnv.NODE_ENV,
    runMigrationsOnBoot: parsedEnv.RUN_MIGRATIONS_ON_BOOT,
    databaseUrl: connectionString,
    force,
  });

  if (decision.skip) {
    logger.log(`Skipping automatic migrations: ${decision.reason}`);
    return;
  }

  if (!connectionString) {
    throw new Error(
      'MIGRATION_DATABASE_URL or DATABASE_URL environment variable is required to run migrations.',
    );
  }

  logger.log('Running Drizzle database migrations...');
  const runner = deps.runMigrations ?? runDatabaseMigrations;
  await runner(connectionString, {
    migrationsFolder,
    logger,
  });
}

const isDirectExecution =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  runMigrationCli().catch((error: unknown) => {
    const logger = new Logger('DatabaseMigrationCLI');
    logger.error(
      'Database migration failed; aborting startup.',
      error instanceof Error ? error.stack : String(error),
    );
    process.exit(1);
  });
}
