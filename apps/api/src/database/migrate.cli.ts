import { Logger } from '@nestjs/common';
import { runDatabaseMigrations, shouldSkipAutoMigrations } from './run-migrations.js';

async function main(): Promise<void> {
  if (process.env.NODE_ENV !== 'production') {
    await import('dotenv/config').catch(() => undefined);
  }
  const logger = new Logger('DatabaseMigrationCLI');
  const force = process.argv.includes('--force');
  const connectionString = process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL;
  const migrationsFolder = process.env.DRIZZLE_MIGRATIONS_FOLDER || undefined;

  const decision = shouldSkipAutoMigrations({
    nodeEnv: process.env.NODE_ENV,
    runMigrationsOnBoot: process.env.RUN_MIGRATIONS_ON_BOOT,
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
  await runDatabaseMigrations(connectionString, {
    migrationsFolder,
    logger,
  });
}

main().catch((error: unknown) => {
  const logger = new Logger('DatabaseMigrationCLI');
  logger.error(
    'Database migration failed; aborting startup.',
    error instanceof Error ? error.stack : String(error),
  );
  process.exit(1);
});
