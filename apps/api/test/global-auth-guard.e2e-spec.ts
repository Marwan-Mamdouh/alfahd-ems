import { Controller, Get, INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { Role } from '@alfahd/types';
import request from 'supertest';
import { afterAll, beforeAll, describe, it, vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { Public } from '../src/auth/decorators/public.decorator.js';
import { Roles } from '../src/auth/decorators/roles.decorator.js';
import { REDIS_CLIENT } from '../src/redis/redis.constants.js';

@Controller('__test-global-guard')
class TestGlobalGuardController {
  @Get('protected')
  protectedRoute() {
    return { ok: true };
  }

  @Get('admin-only')
  @Roles(Role.ADMIN)
  adminOnlyRoute() {
    return { ok: true };
  }

  @Get('public')
  @Public()
  publicRoute() {
    return { ok: true };
  }
}

describe('Global APP_GUARD enforcement (e2e)', () => {
  let app: INestApplication;
  let jwtService: JwtService;

  beforeAll(async () => {
    const redisClient = {
      ping: vi.fn().mockResolvedValue('PONG'),
      quit: vi.fn().mockResolvedValue('OK'),
    };

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [TestGlobalGuardController],
    })
      .overrideProvider(REDIS_CLIENT)
      .useValue(redisClient)
      .compile();

    app = moduleFixture.createNestApplication();
    await app.init();
    jwtService = app.get(JwtService);
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  function signToken(role: Role): string {
    return jwtService.sign({
      sub: '11111111-1111-4111-8111-111111111111',
      email: 'test@alfahd.local',
      role,
      jti: 'test-token-id',
    });
  }

  it('allows unauthenticated access to @Public() routes', async () => {
    await request(app.getHttpServer()).get('/__test-global-guard/public').expect(200);
  });

  it('rejects unauthenticated requests to controllers without @UseGuards (401)', async () => {
    await request(app.getHttpServer()).get('/__test-global-guard/protected').expect(401);
  });

  it('rejects wrong role on @Roles(Role.ADMIN) route (403)', async () => {
    const token = signToken(Role.TECHNICIAN);
    await request(app.getHttpServer())
      .get('/__test-global-guard/admin-only')
      .set('Authorization', `Bearer ${token}`)
      .expect(403);
  });

  it('allows authenticated ADMIN on @Roles(Role.ADMIN) route (200)', async () => {
    const token = signToken(Role.ADMIN);
    await request(app.getHttpServer())
      .get('/__test-global-guard/admin-only')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
  });
});
