import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { ConfigService } from '@nestjs/config';

const { certMock, getAppsMock, initializeAppMock, getMessagingMock } = vi.hoisted(() => ({
  certMock: vi.fn((creds: unknown) => ({ creds })),
  getAppsMock: vi.fn<() => Array<{ name: string }>>(() => []),
  initializeAppMock: vi.fn((options: unknown, name: string) => ({ options, name })),
  getMessagingMock: vi.fn((app: unknown) => ({ app, sendEachForMulticast: vi.fn() })),
}));

vi.mock('firebase-admin/app', () => ({
  cert: certMock,
  getApps: getAppsMock,
  initializeApp: initializeAppMock,
}));

vi.mock('firebase-admin/messaging', () => ({
  getMessaging: getMessagingMock,
}));

import { FcmPushProvider, createFirebaseMessagingFromConfig } from './push-provider.js';

describe('PushProvider Firebase initialization', () => {
  beforeEach(() => {
    certMock.mockClear();
    getAppsMock.mockReset().mockReturnValue([]);
    initializeAppMock.mockClear();
    getMessagingMock.mockClear();
  });

  it('initializes Firebase app with escaped private key newlines converted and reuses existing app', () => {
    const configService = {
      getOrThrow: vi.fn((key: string) => {
        if (key === 'FIREBASE_PROJECT_ID') return 'proj-1';
        if (key === 'FIREBASE_CLIENT_EMAIL') return 'svc@proj-1.iam.gserviceaccount.com';
        if (key === 'FIREBASE_PRIVATE_KEY') {
          return '-----BEGIN PRIVATE KEY-----\\nline1\\nline2\\n-----END PRIVATE KEY-----\\n';
        }
        throw new Error(`Unexpected key: ${key}`);
      }),
    } as unknown as ConfigService;

    const firstMessaging = createFirebaseMessagingFromConfig(configService);
    expect(certMock).toHaveBeenCalledWith({
      projectId: 'proj-1',
      clientEmail: 'svc@proj-1.iam.gserviceaccount.com',
      privateKey: '-----BEGIN PRIVATE KEY-----\nline1\nline2\n-----END PRIVATE KEY-----\n',
    });
    expect(initializeAppMock).toHaveBeenCalledTimes(1);
    expect(getMessagingMock).toHaveBeenCalledTimes(1);
    expect(firstMessaging).toBeDefined();

    getAppsMock.mockReturnValue([{ name: 'alfahd-fcm' }]);
    createFirebaseMessagingFromConfig(configService);
    expect(initializeAppMock).toHaveBeenCalledTimes(1);
    expect(getMessagingMock).toHaveBeenCalledTimes(2);
  });

  it('FcmPushProvider returns zero counts without calling Firebase when tokens array is empty', async () => {
    const sendEachForMulticast = vi.fn();
    const provider = new FcmPushProvider({ sendEachForMulticast } as never);

    const result = await provider.sendMulticast({
      tokens: [],
      title: 'Empty',
      body: 'No tokens',
      data: { type: 'BATCH_CONFIRMED' },
    });

    expect(sendEachForMulticast).not.toHaveBeenCalled();
    expect(result).toEqual({ successCount: 0, failureCount: 0, invalidTokens: [] });
  });
});
