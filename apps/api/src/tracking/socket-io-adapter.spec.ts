import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { CorsIoAdapter, createSocketIoAdapter, RedisIoAdapter } from './socket-io-adapter.js';

const mockPubClient = {
  duplicate: vi.fn(),
  on: vi.fn(),
  ping: vi.fn().mockResolvedValue('PONG'),
  quit: vi.fn().mockResolvedValue('OK'),
};
const mockSubClient = {
  on: vi.fn(),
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

function makeConfigService(values: Record<string, unknown> = {}): ConfigService {
  return {
    get: vi.fn((key: string) => values[key]),
  } as unknown as ConfigService;
}

describe('createSocketIoAdapter', () => {
  const mockApp = {
    getHttpServer: vi.fn(),
  } as unknown as INestApplication;

  beforeEach(() => {
    vi.clearAllMocks();
    mockPubClient.ping.mockResolvedValue('PONG');
    mockSubClient.ping.mockResolvedValue('PONG');
  });

  it('returns CorsIoAdapter (IoAdapter) and creates no Redis pub/sub clients when flag is unset', async () => {
    const adapter = await createSocketIoAdapter(mockApp, makeConfigService());

    expect(adapter).toBeInstanceOf(IoAdapter);
    expect(adapter).toBeInstanceOf(CorsIoAdapter);
    expect(adapter).not.toBeInstanceOf(RedisIoAdapter);
    expect(mockPubClient.duplicate).not.toHaveBeenCalled();
  });

  it('returns CorsIoAdapter (IoAdapter) and creates no Redis pub/sub clients when flag is false', async () => {
    const adapter = await createSocketIoAdapter(
      mockApp,
      makeConfigService({ SOCKETIO_REDIS_ADAPTER_ENABLED: false }),
    );

    expect(adapter).toBeInstanceOf(IoAdapter);
    expect(adapter).toBeInstanceOf(CorsIoAdapter);
    expect(adapter).not.toBeInstanceOf(RedisIoAdapter);
    expect(mockPubClient.duplicate).not.toHaveBeenCalled();
  });

  it('returns RedisIoAdapter, attaches error handlers, and connects pub/sub clients when flag is true', async () => {
    const adapter = await createSocketIoAdapter(
      mockApp,
      makeConfigService({ SOCKETIO_REDIS_ADAPTER_ENABLED: true }),
    );

    expect(adapter).toBeInstanceOf(RedisIoAdapter);
    expect(mockPubClient.duplicate).toHaveBeenCalledTimes(1);
    expect(mockPubClient.on).toHaveBeenCalledWith('error', expect.any(Function));
    expect(mockSubClient.on).toHaveBeenCalledWith('error', expect.any(Function));
    expect(mockPubClient.ping).toHaveBeenCalledTimes(1);
    expect(mockSubClient.ping).toHaveBeenCalledTimes(1);
  });

  it('quits both Redis clients when ping fails during connectToRedis', async () => {
    mockSubClient.ping.mockRejectedValueOnce(new Error('Redis down'));
    const adapter = new RedisIoAdapter(mockApp, makeConfigService());

    await expect(adapter.connectToRedis()).rejects.toThrow('Redis down');
    expect(mockPubClient.quit).toHaveBeenCalledTimes(1);
    expect(mockSubClient.quit).toHaveBeenCalledTimes(1);
  });

  it('configures explicit corsOrigins allowlist on created Socket.io server', () => {
    const superCreateSpy = vi
      .spyOn(IoAdapter.prototype, 'createIOServer')
      .mockReturnValue({} as never);

    const defaultAdapter = new CorsIoAdapter(mockApp, makeConfigService());
    defaultAdapter.createIOServer(0);
    expect(superCreateSpy).toHaveBeenLastCalledWith(0, {
      cors: {
        origin: ['http://localhost:3001'],
        credentials: true,
      },
    });

    const customAdapter = new CorsIoAdapter(
      mockApp,
      makeConfigService({
        CORS_ORIGINS: 'https://ops.alfahd.example, https://admin.alfahd.example',
      }),
    );
    customAdapter.createIOServer(0);
    expect(superCreateSpy).toHaveBeenLastCalledWith(0, {
      cors: {
        origin: ['https://ops.alfahd.example', 'https://admin.alfahd.example'],
        credentials: true,
      },
    });

    superCreateSpy.mockRestore();
  });
});
