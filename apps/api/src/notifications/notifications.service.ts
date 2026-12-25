import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { UnrecoverableError, type Queue } from 'bullmq';
import { and, eq, inArray } from 'drizzle-orm';
import type {
  DeviceTokenDto,
  PushNotificationType,
  RegisterDeviceTokenDto,
  SendPushJobPayload,
} from '@alfahd/types';
import { ClockService } from '../common/services/clock.service.js';
import { DRIZZLE, type Db, type DbOrTx } from '../database/database.module.js';
import { deviceTokens, type DeviceToken } from '../database/schema/index.js';
import {
  FCM_MAX_BATCH_SIZE,
  PUSH_PROVIDER,
  type PushDeliverySummary,
  type PushProvider,
} from './push-provider.js';

export const notificationJobRetentionOptions = {
  removeOnComplete: { age: 24 * 60 * 60, count: 1000 },
  removeOnFail: { age: 7 * 24 * 60 * 60 },
};

function toDeviceTokenDto(row: DeviceToken): DeviceTokenDto {
  return {
    id: row.id,
    userId: row.userId,
    deviceId: row.deviceId,
    token: row.token,
    platform: row.platform,
    isActive: row.isActive,
    lastSeenAt: row.lastSeenAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function isForeignKeyViolation(error: unknown): boolean {
  const wrapped = error as { code?: string; cause?: { code?: string } };
  return (wrapped.cause ?? wrapped)?.code === '23503';
}

function normalizePushData(
  data: Record<string, unknown> | undefined,
  type: PushNotificationType,
): Record<string, string> {
  const normalized: Record<string, string> = {};
  if (data && typeof data === 'object') {
    for (const [key, value] of Object.entries(data)) {
      if (value !== undefined && value !== null) {
        normalized[key] = String(value);
      }
    }
  }
  if (!normalized.type) {
    normalized.type = type;
  }
  return normalized;
}

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

@Injectable()
export class NotificationsService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    private readonly clockService: ClockService,
    @InjectQueue('notifications') private readonly notificationsQueue: Queue,
    @Inject(PUSH_PROVIDER) private readonly pushProvider: PushProvider,
  ) {}

  async registerDeviceToken(
    userId: string,
    dto: RegisterDeviceTokenDto,
    dbOrTx: DbOrTx = this.db,
  ): Promise<DeviceTokenDto> {
    const now = this.clockService.now();
    const platform = dto.platform ?? 'ANDROID';

    try {
      const [row] = await dbOrTx
        .insert(deviceTokens)
        .values({
          userId,
          deviceId: dto.deviceId,
          token: dto.token,
          platform,
          isActive: true,
          lastSeenAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [deviceTokens.userId, deviceTokens.deviceId],
          set: {
            token: dto.token,
            platform,
            isActive: true,
            lastSeenAt: now,
            updatedAt: now,
          },
        })
        .returning();

      return toDeviceTokenDto(row);
    } catch (error) {
      if (isForeignKeyViolation(error)) {
        throw new NotFoundException('User not found');
      }
      throw error;
    }
  }

  async deactivateDeviceToken(
    userId: string,
    deviceId: string,
    dbOrTx: DbOrTx = this.db,
  ): Promise<void> {
    const now = this.clockService.now();
    const [updated] = await dbOrTx
      .update(deviceTokens)
      .set({ isActive: false, updatedAt: now })
      .where(and(eq(deviceTokens.userId, userId), eq(deviceTokens.deviceId, deviceId)))
      .returning({ id: deviceTokens.id });

    if (!updated) {
      throw new NotFoundException('Device token not found');
    }
  }

  async enqueuePush(jobs: SendPushJobPayload[]): Promise<void> {
    if (jobs.length === 0) {
      return;
    }

    await this.notificationsQueue.addBulk(
      jobs.map((job) => ({
        name: job.type,
        data: {
          ...job,
          data: normalizePushData(job.data, job.type),
        },
        opts: notificationJobRetentionOptions,
      })),
    );
  }

  async deliverPush(payload: SendPushJobPayload): Promise<PushDeliverySummary> {
    if (
      !payload ||
      typeof payload.recipientUserId !== 'string' ||
      !payload.recipientUserId.trim() ||
      typeof payload.type !== 'string' ||
      typeof payload.title !== 'string' ||
      typeof payload.body !== 'string'
    ) {
      throw new UnrecoverableError('Invalid push notification job payload');
    }

    const activeRows = await this.db
      .selectDistinct({ token: deviceTokens.token })
      .from(deviceTokens)
      .where(
        and(eq(deviceTokens.userId, payload.recipientUserId), eq(deviceTokens.isActive, true)),
      );

    const tokens = activeRows.map((row) => row.token);
    if (tokens.length === 0) {
      return {
        tokenCount: 0,
        batchCount: 0,
        successCount: 0,
        failureCount: 0,
        deactivatedCount: 0,
      };
    }

    const data = normalizePushData(payload.data, payload.type);
    const batches = chunkArray(tokens, FCM_MAX_BATCH_SIZE);

    let successCount = 0;
    let failureCount = 0;
    const staleTokens = new Set<string>();

    for (const batch of batches) {
      const result = await this.pushProvider.sendMulticast({
        tokens: batch,
        title: payload.title,
        body: payload.body,
        data,
      });
      successCount += result.successCount;
      failureCount += result.failureCount;
      for (const token of result.invalidTokens) {
        staleTokens.add(token);
      }
    }

    let deactivatedCount = 0;
    if (staleTokens.size > 0) {
      const now = this.clockService.now();
      for (const staleBatch of chunkArray([...staleTokens], FCM_MAX_BATCH_SIZE)) {
        const deactivated = await this.db
          .update(deviceTokens)
          .set({ isActive: false, updatedAt: now })
          .where(and(inArray(deviceTokens.token, staleBatch), eq(deviceTokens.isActive, true)))
          .returning({ id: deviceTokens.id });
        deactivatedCount += deactivated.length;
      }
    }

    return {
      tokenCount: tokens.length,
      batchCount: batches.length,
      successCount,
      failureCount,
      deactivatedCount,
    };
  }
}
