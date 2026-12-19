import { Inject, Injectable } from '@nestjs/common';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { eq } from 'drizzle-orm';
import * as schema from '../../../database/schema/index.js';
import type {
  NewSystemSettingHistory,
  SystemSetting,
  SystemSettingHistory,
} from '../../../database/schema/index.js';
import { DRIZZLE } from '../../../database/database.module.js';

@Injectable()
export class DispatchRepository {
  constructor(@Inject(DRIZZLE) private readonly db: NodePgDatabase<typeof schema>) {}

  /** Returns the caller-supplied transaction client when present, otherwise the default database handle. */
  private getClient(tx?: NodePgDatabase<typeof schema>): NodePgDatabase<typeof schema> {
    return tx ?? this.db;
  }

  /** Fetches a `system_settings` row by its unique key, or `null` if not yet persisted. */
  async findSettingByKey(
    key: string,
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<SystemSetting | null> {
    const client = this.getClient(tx);
    const [row] = await client
      .select()
      .from(schema.systemSettings)
      .where(eq(schema.systemSettings.key, key))
      .limit(1);

    return row ?? null;
  }

  /** Inserts or updates a `system_settings` row by key and returns the persisted record. */
  async upsertSetting(
    key: string,
    value: Record<string, unknown>,
    updatedBy: string,
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<SystemSetting> {
    const client = this.getClient(tx);
    const now = new Date();
    const [row] = await client
      .insert(schema.systemSettings)
      .values({ key, value, updatedBy, updatedAt: now })
      .onConflictDoUpdate({
        target: schema.systemSettings.key,
        set: { value, updatedBy, updatedAt: now },
      })
      .returning();

    return row;
  }

  /** Appends an audit entry to `system_setting_history`. */
  async insertSettingHistory(
    data: Omit<NewSystemSettingHistory, 'id'>,
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<SystemSettingHistory> {
    const client = this.getClient(tx);
    const [row] = await client.insert(schema.systemSettingHistory).values(data).returning();
    return row;
  }
}
