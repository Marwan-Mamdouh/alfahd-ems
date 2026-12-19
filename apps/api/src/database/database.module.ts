import { Global, Inject, Injectable, Module, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema/index.js';

export const DRIZZLE = 'DRIZZLE';
export const DRIZZLE_POOL = 'DRIZZLE_POOL';

export type Db = NodePgDatabase<typeof schema>;
export type DbTx = Parameters<Parameters<Db['transaction']>[0]>[0];
export type DbOrTx = Db | DbTx;

@Injectable()
export class DatabaseService implements OnModuleDestroy {
  private ended = false;

  constructor(
    @Inject(DRIZZLE) readonly db: Db,
    @Inject(DRIZZLE_POOL) private readonly pool: Pool,
  ) {}

  async onModuleDestroy() {
    if (this.ended) return;
    this.ended = true;
    await this.pool.end();
  }
}

@Global()
@Module({
  providers: [
    {
      provide: DRIZZLE_POOL,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        new Pool({ connectionString: config.getOrThrow<string>('DATABASE_URL') }),
    },
    {
      provide: DRIZZLE,
      inject: [DRIZZLE_POOL],
      useFactory: (pool: Pool) => drizzle(pool, { schema }),
    },
    DatabaseService,
  ],
  exports: [DRIZZLE, DRIZZLE_POOL, DatabaseService],
})
export class DatabaseModule {}
