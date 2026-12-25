import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getMessaging, type Messaging } from 'firebase-admin/messaging';

export const FCM_MAX_BATCH_SIZE = 500;
export const PUSH_PROVIDER = 'PUSH_PROVIDER';

export const STALE_FCM_ERROR_CODES = new Set<string>([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
]);

export interface PushMulticastPayload {
  tokens: string[];
  title: string;
  body: string;
  data: Record<string, string>;
}

export interface PushMulticastResult {
  successCount: number;
  failureCount: number;
  invalidTokens: string[];
}

export interface PushDeliverySummary {
  tokenCount: number;
  batchCount: number;
  successCount: number;
  failureCount: number;
  deactivatedCount: number;
}

export interface PushProvider {
  sendMulticast(payload: PushMulticastPayload): Promise<PushMulticastResult>;
}

const FIREBASE_APP_NAME = 'alfahd-fcm';

export function createFirebaseMessagingFromConfig(configService: ConfigService): Messaging {
  const existingApp = getApps().find((app) => app.name === FIREBASE_APP_NAME);
  if (existingApp) {
    return getMessaging(existingApp);
  }

  const projectId = configService.getOrThrow<string>('FIREBASE_PROJECT_ID');
  const clientEmail = configService.getOrThrow<string>('FIREBASE_CLIENT_EMAIL');
  const privateKey = configService.getOrThrow<string>('FIREBASE_PRIVATE_KEY').replace(/\\n/g, '\n');

  const app = initializeApp(
    {
      credential: cert({
        projectId,
        clientEmail,
        privateKey,
      }),
    },
    FIREBASE_APP_NAME,
  );

  return getMessaging(app);
}

export class NoopPushProvider implements PushProvider {
  private readonly logger = new Logger(NoopPushProvider.name);

  async sendMulticast(payload: PushMulticastPayload): Promise<PushMulticastResult> {
    this.logger.log(
      `[noop push] type=${payload.data.type ?? 'UNKNOWN'} tokens=${payload.tokens.length} title="${payload.title}" deepLink=${payload.data.deepLink ?? ''}`,
    );

    return {
      successCount: payload.tokens.length,
      failureCount: 0,
      invalidTokens: [],
    };
  }
}

export class FcmPushProvider implements PushProvider {
  private readonly logger = new Logger(FcmPushProvider.name);

  constructor(private readonly messaging: Messaging) {}

  async sendMulticast(payload: PushMulticastPayload): Promise<PushMulticastResult> {
    if (payload.tokens.length === 0) {
      return { successCount: 0, failureCount: 0, invalidTokens: [] };
    }

    const batchResponse = await this.messaging.sendEachForMulticast({
      tokens: payload.tokens,
      notification: {
        title: payload.title,
        body: payload.body,
      },
      data: payload.data,
    });

    const invalidTokens: string[] = [];
    batchResponse.responses.forEach((response, index) => {
      if (response.success) {
        return;
      }
      const code = response.error?.code;
      if (code && STALE_FCM_ERROR_CODES.has(code)) {
        const token = payload.tokens[index];
        if (token) {
          invalidTokens.push(token);
        }
        return;
      }
      this.logger.warn(
        `FCM multicast item failed with non-stale error code=${code ?? 'unknown'}: ${response.error?.message ?? 'unknown error'}`,
      );
    });

    return {
      successCount: batchResponse.successCount,
      failureCount: batchResponse.failureCount,
      invalidTokens,
    };
  }
}
