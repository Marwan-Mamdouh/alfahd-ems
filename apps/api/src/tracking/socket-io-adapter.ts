import type { INestApplication } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import type { Redis } from 'ioredis';
import type { Server, ServerOptions } from 'socket.io';
import { buildRedisClient } from '../redis/redis.constants.js';

/**
 * Opt-in Socket.io Redis pub/sub adapter for multi-replica deployments (>1 API replica).
 * Single-node deployments use Nest's stock `IoAdapter` (ADR 0002).
 */
export class RedisIoAdapter extends IoAdapter {
  private adapterConstructor: ReturnType<typeof createAdapter> | undefined;
  private pubClient: Redis | undefined;
  private subClient: Redis | undefined;

  constructor(
    app: INestApplication,
    private readonly configService: ConfigService,
  ) {
    super(app);
  }

  async connectToRedis(): Promise<void> {
    const pubClient = buildRedisClient(this.configService);
    const subClient = pubClient.duplicate();

    await Promise.all([pubClient.ping(), subClient.ping()]);

    this.pubClient = pubClient;
    this.subClient = subClient;
    this.adapterConstructor = createAdapter(pubClient, subClient);
  }

  override createIOServer(port: number, options?: ServerOptions): Server {
    const server = super.createIOServer(port, options) as Server;
    if (this.adapterConstructor) {
      server.adapter(this.adapterConstructor);
    }
    return server;
  }

  override async close(server: Server): Promise<void> {
    await Promise.all([
      super.close(server),
      this.pubClient?.quit().catch(() => undefined),
      this.subClient?.quit().catch(() => undefined),
    ]);
  }
}

/**
 * Selects the Socket.io WebSocket adapter from configuration.
 * Defaults to the stock single-node `IoAdapter` unless `SOCKETIO_REDIS_ADAPTER_ENABLED=true`.
 */
export async function createSocketIoAdapter(
  app: INestApplication,
  configService: ConfigService,
): Promise<IoAdapter> {
  const redisAdapterEnabled = configService.get<boolean>('SOCKETIO_REDIS_ADAPTER_ENABLED') === true;

  if (!redisAdapterEnabled) {
    return new IoAdapter(app);
  }

  const adapter = new RedisIoAdapter(app, configService);
  await adapter.connectToRedis();
  return adapter;
}
