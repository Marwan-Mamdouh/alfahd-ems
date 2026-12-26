import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { UnrecoverableError, type Queue } from 'bullmq';
import { isUUID } from 'class-validator';
import { and, eq, inArray } from 'drizzle-orm';
import {
  PUSH_NOTIFICATION_TYPES,
  type DeviceTokenDto,
  type PushNotificationType,
  type RegisterDeviceTokenDto,
  type SendPushJobPayload,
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

const VALID_PUSH_TYPES = new Set<string>(PUSH_NOTIFICATION_TYPES);

function isValidPushJobPayload(
  payload: SendPushJobPayload | undefined,
): payload is SendPushJobPayload {
  return Boolean(
    payload &&
    typeof payload.recipientUserId === 'string' &&
    isUUID(payload.recipientUserId) &&
    typeof payload.type === 'string' &&
    VALID_PUSH_TYPES.has(payload.type) &&
    typeof payload.title === 'string' &&
    payload.title.trim().length > 0 &&
    typeof payload.body === 'string' &&
    payload.body.trim().length > 0,
  );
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

    const bulkJobs = jobs.map((job) => {
      if (!isValidPushJobPayload(job)) {
        throw new BadRequestException('Invalid push notification job payload');
      }
      return {
        name: job.type,
        data: {
          ...job,
          data: normalizePushData(job.data, job.type),
        },
        opts: notificationJobRetentionOptions,
      };
    });

    await this.notificationsQueue.addBulk(bulkJobs);
  }

  async deliverPush(payload: SendPushJobPayload): Promise<PushDeliverySummary> {
    if (!isValidPushJobPayload(payload)) {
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
    let deactivatedCount = 0;

    for (const batch of batches) {
      const result = await this.pushProvider.sendMulticast({
        tokens: batch,
        title: payload.title,
        body: payload.body,
        data,
      });
      successCount += result.successCount;
      failureCount += result.failureCount;

      if (result.invalidTokens.length > 0) {
        const uniqueInvalid = [...new Set(result.invalidTokens)];
        const deactivated = await this.db
          .update(deviceTokens)
          .set({ isActive: false, updatedAt: this.clockService.now() })
          .where(and(inArray(deviceTokens.token, uniqueInvalid), eq(deviceTokens.isActive, true)))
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
