import { Inject, Injectable } from '@nestjs/common';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { and, eq, inArray } from 'drizzle-orm';
import type { DevicePlatform } from '@alfahd/types';
import * as schema from '../../../database/schema/index.js';
import { deviceTokens, type DeviceToken } from '../../../database/schema/index.js';
import { DRIZZLE } from '../../../database/database.module.js';

export interface UpsertDeviceTokenInput {
  userId: string;
  deviceId: string;
  token: string;
  platform?: DevicePlatform;
  now?: Date;
}

@Injectable()
export class DeviceTokensRepository {
  constructor(@Inject(DRIZZLE) private readonly db: NodePgDatabase<typeof schema>) {}

  private getClient(tx?: NodePgDatabase<typeof schema>): NodePgDatabase<typeof schema> {
    return tx ?? this.db;
  }

  async upsertToken(
    data: UpsertDeviceTokenInput,
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<DeviceToken> {
    const client = this.getClient(tx);
    const timestamp = data.now ?? new Date();
    const platform: DevicePlatform = data.platform ?? 'ANDROID';

    const [row] = await client
      .insert(deviceTokens)
      .values({
        userId: data.userId,
        deviceId: data.deviceId,
        token: data.token,
        platform,
        isActive: true,
        lastSeenAt: timestamp,
        createdAt: timestamp,
        updatedAt: timestamp,
      })
      .onConflictDoUpdate({
        target: [deviceTokens.userId, deviceTokens.deviceId],
        set: {
          token: data.token,
          platform,
          isActive: true,
          lastSeenAt: timestamp,
          updatedAt: timestamp,
        },
      })
      .returning();

    return row;
  }

  async deactivateForUserDevice(
    userId: string,
    deviceId: string,
    now?: Date,
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<DeviceToken | null> {
    const client = this.getClient(tx);
    const [row] = await client
      .update(deviceTokens)
      .set({
        isActive: false,
        updatedAt: now ?? new Date(),
      })
      .where(and(eq(deviceTokens.userId, userId), eq(deviceTokens.deviceId, deviceId)))
      .returning();

    return row ?? null;
  }

  async findActiveByUserId(
    userId: string,
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<DeviceToken[]> {
    const client = this.getClient(tx);
    return client
      .select()
      .from(deviceTokens)
      .where(and(eq(deviceTokens.userId, userId), eq(deviceTokens.isActive, true)));
  }

  async findActiveByUserIds(
    userIds: string[],
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<DeviceToken[]> {
    if (userIds.length === 0) {
      return [];
    }

    const client = this.getClient(tx);
    return client
      .select()
      .from(deviceTokens)
      .where(and(inArray(deviceTokens.userId, userIds), eq(deviceTokens.isActive, true)));
  }

  async deactivateByTokens(
    tokens: string[],
    now?: Date,
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<number> {
    if (tokens.length === 0) {
      return 0;
    }

    const client = this.getClient(tx);
    const updated = await client
      .update(deviceTokens)
      .set({
        isActive: false,
        updatedAt: now ?? new Date(),
      })
      .where(and(inArray(deviceTokens.token, tokens), eq(deviceTokens.isActive, true)))
      .returning({ id: deviceTokens.id });

    return updated.length;
  }
}
