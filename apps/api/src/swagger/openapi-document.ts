import { SwaggerModule, type OpenAPIObject } from '@nestjs/swagger';
import { Test, type TestingModule } from '@nestjs/testing';
import { AppModule } from '../app.module.js';
import { DRIZZLE_POOL } from '../database/database.module.js';
import { REDIS_CLIENT } from '../redis/redis.constants.js';
import { createSwaggerDocumentConfig } from './swagger-config.js';

export function sortObjectKeysDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => sortObjectKeysDeep(item)) as T;
  }

  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      sorted[key] = sortObjectKeysDeep(record[key]);
    }
    return sorted as T;
  }

  return value;
}

export async function generateOpenApiDocument(): Promise<OpenAPIObject> {
  const previousNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'test';

  let app: Awaited<ReturnType<TestingModule['createNestApplication']>> | undefined;
  try {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(REDIS_CLIENT)
      .useValue({
        ping: async () => 'PONG',
        quit: async () => 'OK',
      })
      .overrideProvider(DRIZZLE_POOL)
      .useValue({
        end: async () => {},
      })
      .compile();

    app = moduleFixture.createNestApplication({ logger: false });
    const document = SwaggerModule.createDocument(app, createSwaggerDocumentConfig());
    return sortObjectKeysDeep(document);
  } finally {
    if (app) {
      await app.close().catch(() => {});
    }
    if (previousNodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = previousNodeEnv;
    }
  }
}
