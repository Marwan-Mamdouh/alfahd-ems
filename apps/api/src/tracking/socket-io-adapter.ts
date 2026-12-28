import { Logger, type INestApplication } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import type { Redis } from 'ioredis';
import type { Server, ServerOptions } from 'socket.io';
import { corsOrigins } from '../config/refresh-cookie.js';
import { buildRedisClient } from '../redis/redis.constants.js';

/**
 * Single-node Socket.io adapter that enforces the explicit `corsOrigins`
 * allowlist instead of reflecting arbitrary origins.
 */
export class CorsIoAdapter extends IoAdapter {
  constructor(
    app: INestApplication,
    protected readonly configService: ConfigService,
  ) {
    super(app);
  }

  override createIOServer(port: number, options?: ServerOptions): Server {
    const origins = corsOrigins({
      CORS_ORIGINS: this.configService.get<string>('CORS_ORIGINS'),
      FRONTEND_URL: this.configService.get<string>('FRONTEND_URL') ?? 'http://localhost:3001',
    });
    return super.createIOServer(port, {
      ...options,
      cors: {
        origin: origins,
        credentials: true,
      },
    } as ServerOptions) as Server;
  }
}

/**
 * Opt-in Socket.io Redis pub/sub adapter for multi-replica deployments (>1 API replica).
 * Single-node deployments use `CorsIoAdapter` (ADR 0002).
 */
export class RedisIoAdapter extends CorsIoAdapter {
  private readonly redisLogger = new Logger(RedisIoAdapter.name);
  private adapterConstructor: ReturnType<typeof createAdapter> | undefined;
  private pubClient: Redis | undefined;
  private subClient: Redis | undefined;

  async connectToRedis(): Promise<void> {
    const pubClient = buildRedisClient(this.configService);
    const subClient = pubClient.duplicate();

    const onError = (err: Error) => {
      this.redisLogger.error(`Redis pub/sub client error: ${err.message}`);
    };
    pubClient.on('error', onError);
    subClient.on('error', onError);

    try {
      await Promise.all([pubClient.ping(), subClient.ping()]);
    } catch (err) {
      await Promise.allSettled([pubClient.quit(), subClient.quit()]);
      throw err;
    }

    this.pubClient = pubClient;
    this.subClient = subClient;
    this.adapterConstructor = createAdapter(pubClient, subClient);
  }

  override createIOServer(port: number, options?: ServerOptions): Server {
    const server = super.createIOServer(port, options);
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
 * Defaults to the single-node `CorsIoAdapter` unless `SOCKETIO_REDIS_ADAPTER_ENABLED=true`.
 */
export async function createSocketIoAdapter(
  app: INestApplication,
  configService: ConfigService,
): Promise<IoAdapter> {
  const redisAdapterEnabled = configService.get<boolean>('SOCKETIO_REDIS_ADAPTER_ENABLED') === true;

  if (!redisAdapterEnabled) {
    return new CorsIoAdapter(app, configService);
  }

  const adapter = new RedisIoAdapter(app, configService);
  await adapter.connectToRedis();
  return adapter;
}
