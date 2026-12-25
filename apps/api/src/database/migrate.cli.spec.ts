import { describe, expect, it, vi } from 'vitest';
import type { Logger } from '@nestjs/common';
import { parseMigrationCliEnv, runMigrationCli, runMigrationCliMain } from './migrate.cli.js';

describe('migrate.cli', () => {
  const mockLogger: Pick<Logger, 'log' | 'warn' | 'error'> = {
    log: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  };

  it('rejects invalid RUN_MIGRATIONS_ON_BOOT, empty MIGRATION_DATABASE_URL, and empty DRIZZLE_MIGRATIONS_FOLDER', () => {
    expect(() =>
      parseMigrationCliEnv({
        RUN_MIGRATIONS_ON_BOOT: 'False',
        DATABASE_URL: 'postgresql://u:p@remote.db:5432/db',
      }),
    ).toThrow();
    expect(() =>
      parseMigrationCliEnv({
        RUN_MIGRATIONS_ON_BOOT: '0',
        DATABASE_URL: 'postgresql://u:p@remote.db:5432/db',
      }),
    ).toThrow();
    expect(() =>
      parseMigrationCliEnv({
        MIGRATION_DATABASE_URL: '',
        DATABASE_URL: 'postgresql://u:p@remote.db:5432/db',
      }),
    ).toThrow();
    expect(() =>
      parseMigrationCliEnv({
        DRIZZLE_MIGRATIONS_FOLDER: '',
        DATABASE_URL: 'postgresql://u:p@remote.db:5432/db',
      }),
    ).toThrow();
  });

  it('fails fast before calling runMigrations when env is invalid', async () => {
    const runMigrations = vi.fn();

    await expect(
      runMigrationCli(
        {
          NODE_ENV: 'production',
          RUN_MIGRATIONS_ON_BOOT: 'False',
          DATABASE_URL: 'postgresql://u:p@remote.db:5432/db',
        },
        ['node', 'migrate.cli.js'],
        { runMigrations, logger: mockLogger },
      ),
    ).rejects.toThrow();

    expect(runMigrations).not.toHaveBeenCalled();
  });

  it('prefers MIGRATION_DATABASE_URL over DATABASE_URL and forwards DRIZZLE_MIGRATIONS_FOLDER', async () => {
    const runMigrations = vi.fn().mockResolvedValue({ appliedCount: 1, totalTrackedCount: 1 });

    await runMigrationCli(
      {
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://app:pass@remote.db:5432/db',
        MIGRATION_DATABASE_URL: 'postgresql://owner:pass@remote.db:5432/db',
        DRIZZLE_MIGRATIONS_FOLDER: '/custom/drizzle',
      },
      ['node', 'migrate.cli.js'],
      { runMigrations, logger: mockLogger },
    );

    expect(runMigrations).toHaveBeenCalledWith('postgresql://owner:pass@remote.db:5432/db', {
      migrationsFolder: '/custom/drizzle',
      logger: mockLogger,
    });
  });

  it('skips when RUN_MIGRATIONS_ON_BOOT=false and overrides with --force', async () => {
    const runMigrations = vi.fn().mockResolvedValue({ appliedCount: 0, totalTrackedCount: 0 });

    await runMigrationCli(
      {
        NODE_ENV: 'production',
        RUN_MIGRATIONS_ON_BOOT: 'false',
        DATABASE_URL: 'postgresql://u:p@remote.db:5432/db',
      },
      ['node', 'migrate.cli.js'],
      { runMigrations, logger: mockLogger },
    );
    expect(runMigrations).not.toHaveBeenCalled();

    await runMigrationCli(
      {
        NODE_ENV: 'production',
        RUN_MIGRATIONS_ON_BOOT: 'false',
        DATABASE_URL: 'postgresql://u:p@remote.db:5432/db',
      },
      ['node', 'migrate.cli.js', '--force'],
      { runMigrations, logger: mockLogger },
    );
    expect(runMigrations).toHaveBeenCalledTimes(1);
  });

  it('throws when neither MIGRATION_DATABASE_URL nor DATABASE_URL is set', async () => {
    const runMigrations = vi.fn();

    await expect(
      runMigrationCli({ NODE_ENV: 'production' }, ['node', 'migrate.cli.js'], {
        runMigrations,
        logger: mockLogger,
      }),
    ).rejects.toThrow('MIGRATION_DATABASE_URL or DATABASE_URL');
    expect(runMigrations).not.toHaveBeenCalled();
  });

  it('rejects invalid NODE_ENV before calling runMigrations and accepts custom env with NODE_ENV=development', async () => {
    const runMigrations = vi.fn().mockResolvedValue({ appliedCount: 0, totalTrackedCount: 0 });

    await expect(
      runMigrationCli(
        {
          NODE_ENV: 'staging',
          DATABASE_URL: 'postgresql://u:p@remote.db:5432/db',
        },
        ['node', 'migrate.cli.js'],
        { runMigrations, logger: mockLogger },
      ),
    ).rejects.toThrow();

    expect(runMigrations).not.toHaveBeenCalled();

    await runMigrationCli(
      {
        NODE_ENV: 'development',
        DATABASE_URL: 'postgresql://u:p@remote.db:5432/db',
      },
      ['node', 'migrate.cli.js'],
      { runMigrations, logger: mockLogger },
    );

    expect(runMigrations).toHaveBeenCalledTimes(1);
  });

  it('runMigrationCliMain exits with code 1 and logs error on rejection, and does not exit on success', async () => {
    const exit = vi.fn();
    const cliLogger: Pick<Logger, 'error'> = {
      error: vi.fn(),
    };

    await runMigrationCliMain(() => Promise.resolve(), exit, cliLogger);
    expect(exit).not.toHaveBeenCalled();
    expect(cliLogger.error).not.toHaveBeenCalled();

    const failure = new Error('Migration boom');
    await runMigrationCliMain(() => Promise.reject(failure), exit, cliLogger);
    expect(cliLogger.error).toHaveBeenCalledWith(
      'Database migration failed; aborting startup.',
      failure.stack,
    );
    expect(exit).toHaveBeenCalledWith(1);
  });
});
