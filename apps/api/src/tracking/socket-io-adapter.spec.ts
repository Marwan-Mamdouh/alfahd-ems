import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { createSocketIoAdapter, RedisIoAdapter } from './socket-io-adapter.js';

const mockPubClient = {
  duplicate: vi.fn(),
  ping: vi.fn().mockResolvedValue('PONG'),
  quit: vi.fn().mockResolvedValue('OK'),
};
const mockSubClient = {
  ping: vi.fn().mockResolvedValue('PONG'),
  quit: vi.fn().mockResolvedValue('OK'),
};

vi.mock('../redis/redis.constants.js', () => ({
  buildRedisClient: vi.fn(() => {
    mockPubClient.duplicate.mockReturnValue(mockSubClient);
    return mockPubClient;
  }),
}));

vi.mock('@socket.io/redis-adapter', () => ({
  createAdapter: vi.fn(() => vi.fn()),
}));

function makeConfigService(enabled?: boolean): ConfigService {
  return {
    get: vi.fn((key: string) => {
      if (key === 'SOCKETIO_REDIS_ADAPTER_ENABLED') return enabled;
      return undefined;
    }),
  } as unknown as ConfigService;
}

describe('createSocketIoAdapter', () => {
  const mockApp = {
    getHttpServer: vi.fn(),
  } as unknown as INestApplication;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns stock IoAdapter and creates no Redis pub/sub clients when flag is unset', async () => {
    const adapter = await createSocketIoAdapter(mockApp, makeConfigService(undefined));

    expect(adapter).toBeInstanceOf(IoAdapter);
    expect(adapter).not.toBeInstanceOf(RedisIoAdapter);
    expect(mockPubClient.duplicate).not.toHaveBeenCalled();
  });

  it('returns stock IoAdapter and creates no Redis pub/sub clients when flag is false', async () => {
    const adapter = await createSocketIoAdapter(mockApp, makeConfigService(false));

    expect(adapter).toBeInstanceOf(IoAdapter);
    expect(adapter).not.toBeInstanceOf(RedisIoAdapter);
    expect(mockPubClient.duplicate).not.toHaveBeenCalled();
  });

  it('returns RedisIoAdapter and connects pub/sub clients when flag is true', async () => {
    const adapter = await createSocketIoAdapter(mockApp, makeConfigService(true));

    expect(adapter).toBeInstanceOf(RedisIoAdapter);
    expect(mockPubClient.duplicate).toHaveBeenCalledTimes(1);
    expect(mockPubClient.ping).toHaveBeenCalledTimes(1);
  });
});
