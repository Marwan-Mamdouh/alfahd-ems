import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import cookieParser from 'cookie-parser';
import argon2 from 'argon2';
import { vi } from 'vitest';
import { AppModule } from './../src/app.module.js';
import { HttpExceptionFilter } from './../src/common/filters/http-exception.filter.js';
import { ResponseInterceptor } from './../src/common/interceptors/response.interceptor.js';
import { DRIZZLE } from './../src/database/database.module.js';
import { employeeStatusHistory } from './../src/database/schema/index.js';
import { ARGON2_OPTIONS } from './../src/database/schema/mappers.js';

const ADMIN_ID = '11111111-1111-4111-8111-111111111111';
const CS_ID = '22222222-2222-4222-8222-222222222222';
const TECH_ID = '33333333-3333-4333-8333-333333333333';
const WAREHOUSE_ID = '55555555-5555-4555-8555-555555555555';
const PASSWORD = 'securePassword123';

interface FakeUser {
  id: string;
  email: string;
  passwordHash: string;
  role: 'ADMIN' | 'WAREHOUSE_STAFF' | 'CS' | 'TECHNICIAN';
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Users e2e with an in-memory database double.
 *
 * Two things are worth asserting here that unit tests cannot cover: the response
 * envelope (every endpoint is wrapped in `data`, including the `{ok: true}` ones
 * — an easy thing to misread from the contract doc), and the RBAC boundary,
 * since the dashboard's client-side RoleGuard is a usability affordance only and
 * this is the actual enforcement.
 */
describe('Users (e2e)', () => {
  let app: INestApplication;
  let rows: FakeUser[];
  let redisKeys: Map<string, string>;
  let redisSets: Map<string, Set<string>>;
  let redisZsets: Map<string, Map<string, number>>;

  const admin: FakeUser = {
    id: ADMIN_ID,
    email: 'admin@fahdgroup.com',
    passwordHash: '',
    role: 'ADMIN',
    isActive: true,
    createdAt: new Date('2026-09-27T10:00:00.000Z'),
    updatedAt: new Date('2026-09-27T10:00:00.000Z'),
  };
  const csUser: FakeUser = {
    id: CS_ID,
    email: 'cs@fahdgroup.com',
    passwordHash: '',
    role: 'CS',
    isActive: true,
    createdAt: new Date('2026-09-28T10:00:00.000Z'),
    updatedAt: new Date('2026-09-28T10:00:00.000Z'),
  };
  const technician: FakeUser = {
    id: TECH_ID,
    email: 'tech@fahdgroup.com',
    passwordHash: '',
    role: 'TECHNICIAN',
    isActive: true,
    createdAt: new Date('2026-09-29T10:00:00.000Z'),
    updatedAt: new Date('2026-09-29T10:00:00.000Z'),
  };
  const warehouseUser: FakeUser = {
    id: WAREHOUSE_ID,
    email: 'warehouse@fahdgroup.com',
    passwordHash: '',
    role: 'WAREHOUSE_STAFF',
    isActive: true,
    createdAt: new Date('2026-09-30T10:00:00.000Z'),
    updatedAt: new Date('2026-09-30T10:00:00.000Z'),
  };

  /** Token minting mirrors AuthService: a JWT whose `role` drives RolesGuard. */
  async function tokenFor(user: FakeUser): Promise<string> {
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: user.email, password: PASSWORD })
      .expect(200);
    return res.body.data.accessToken as string;
  }

  function refreshCookieFrom(res: request.Response): string {
    const cookies = res.headers['set-cookie'] as unknown as string[] | undefined;
    const cookie = cookies?.find((c) => c.startsWith('refresh_token='));
    if (!cookie) throw new Error('no refresh_token cookie set');
    return cookie.split(';')[0];
  }

  async function loginAs(user: FakeUser): Promise<{ accessToken: string; cookie: string }> {
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: user.email, password: PASSWORD })
      .expect(200);
    return { accessToken: res.body.data.accessToken as string, cookie: refreshCookieFrom(res) };
  }

  beforeEach(async () => {
    const hash = await argon2.hash(PASSWORD, ARGON2_OPTIONS);
    admin.passwordHash = hash;
    csUser.passwordHash = hash;
    technician.passwordHash = hash;
    rows = [admin, csUser, technician];

    /**
     * Decode a Drizzle `eq(column, value)` clause into a predicate.
     *
     * The services always filter with `eq(users.<column>, <literal>)`, so reading
     * the column name and the bound value out of the SQL node is enough to make
     * the double behave like a real table. Ignoring the clause would make every
     * lookup return the first row, which quietly turns every login into an ADMIN
     * and makes RBAC assertions meaningless.
     */
    const predicateFromClause = (clause: unknown) => {
      const chunks = (clause as { queryChunks?: unknown[] })?.queryChunks ?? [];
      let column: string | undefined;
      let value: unknown;
      for (const chunk of chunks) {
        const candidate = chunk as {
          name?: unknown;
          value?: unknown;
          constructor?: { name?: string };
        };
        if (typeof candidate?.name === 'string' && candidate.constructor?.name === 'PgUUID') {
          column = candidate.name;
        } else if (
          candidate?.constructor?.name === 'PgVarchar' &&
          typeof candidate.name === 'string'
        ) {
          column = candidate.name;
        } else if (candidate?.constructor?.name === 'Param' && 'value' in candidate) {
          value = candidate.value;
        }
      }
      if (!column) return () => true;
      return (row: FakeUser) => row[column as keyof FakeUser] === value;
    };

    const dbStub = {
      transaction: vi.fn(async <T>(cb: (tx: unknown) => Promise<T>): Promise<T> => cb(dbStub)),
      select: vi.fn((fields?: Record<string, unknown>) => {
        const project = (row: FakeUser) => {
          if (!fields) return row;
          return Object.fromEntries(
            Object.keys(fields).map((key) => [key, row[key as keyof FakeUser]]),
          );
        };
        const all = () => rows.map(project);
        const filtered = (clause: unknown) => rows.filter(predicateFromClause(clause)).map(project);

        return {
          from: vi.fn(() => ({
            where: vi.fn((clause: unknown) => {
              const limit = vi.fn(async (count?: number) => {
                const found = filtered(clause);
                return count === undefined ? found : found.slice(0, count);
              });
              const whereResult = {
                limit,
                for: vi.fn(() => ({ limit })),
                // `db.select().from(users)` without a where clause is awaited directly.
                then: async (resolve: (r: unknown[]) => unknown) => resolve(all()),
              };
              return whereResult;
            }),
            // Supports the await-then-thenable used by UsersService.findAll.
            then: async (resolve: (r: unknown[]) => unknown) => resolve(all()),
          })),
        };
      }),
      insert: vi.fn((table?: unknown) => ({
        values: vi.fn((values: Partial<FakeUser>) => {
          if (table === employeeStatusHistory) {
            return {
              returning: vi.fn(async () => [values]),
              then: async (resolve: (r: unknown[]) => unknown) => resolve([values]),
            };
          }
          return {
            returning: vi.fn(async () => {
              const created: FakeUser = {
                id: '44444444-4444-4444-8444-444444444444',
                email: values.email ?? 'new@fahdgroup.com',
                passwordHash: values.passwordHash ?? '',
                role: values.role ?? 'TECHNICIAN',
                isActive: true,
                createdAt: new Date('2026-10-01T10:00:00.000Z'),
                updatedAt: new Date('2026-10-01T10:00:00.000Z'),
              };
              rows.push(created);
              return [created];
            }),
          };
        }),
      })),
      update: vi.fn(() => ({
        set: vi.fn((values: Partial<FakeUser>) => ({
          where: vi.fn((clause: unknown) => {
            const matches = rows.filter(predicateFromClause(clause));
            rows = rows.map((row) => (matches.includes(row) ? { ...row, ...values } : row));
            const updated = matches.map((row) => ({ ...row, ...values }));
            return {
              then: async (resolve: (r: unknown[]) => unknown) => resolve(updated),
              returning: vi.fn(async () => updated),
            };
          }),
        })),
      })),
    };

    /**
     * Stateful Redis double: `set`/`get`/`del` persist into `redisKeys`,
     * set commands into `redisSets`, and sorted-set commands (the
     * `rt:user_tokens:{userId}` session index, scored by expiry) into
     * `redisZsets` — so tests can assert on session key lifecycles (e.g.
     * revocation on deactivation) rather than only on call shapes.
     */
    redisKeys = new Map<string, string>();
    redisSets = new Map<string, Set<string>>();
    redisZsets = new Map<string, Map<string, number>>();
    const redisStub = {
      eval: vi.fn(async (_script: string, _numKeys: number, key: string, arg1: string | number) => {
        if (_script.includes('local tokenIds')) {
          const generationKey = `rt:user_generation:${String(arg1)}`;
          redisKeys.set(generationKey, String(Number(redisKeys.get(generationKey) ?? 0) + 1));
          const tokens = [...(redisZsets.get(key)?.keys() ?? [])];
          for (const token of tokens) {
            redisKeys.delete(`rt:token:${token}`);
            redisKeys.delete(`rt:token_generation:${token}`);
            redisKeys.set(`rv:${token}`, String(arg1));
          }
          redisZsets.delete(key);
          return tokens.length;
        }
        if (_script.includes('GETDEL')) {
          const userId = redisKeys.get(key) ?? null;
          if (userId) {
            redisKeys.delete(key);
            redisKeys.set(String(arg1), userId);
          }
          return userId;
        }
        // RateLimitGuard's script is irrelevant to this suite; it never needs to trip.
        return 0;
      }),
      set: vi.fn(async (key: string, value: string) => {
        redisKeys.set(key, value);
        return 'OK';
      }),
      get: vi.fn(async (key: string) => redisKeys.get(key) ?? null),
      getdel: vi.fn(async (key: string) => {
        const value = redisKeys.get(key) ?? null;
        redisKeys.delete(key);
        return value;
      }),
      exists: vi.fn(async (key: string) => (redisKeys.has(key) ? 1 : 0)),
      smembers: vi.fn(async (key: string) => [...(redisSets.get(key) ?? [])]),
      // ZRANGE 0 -1: every member ordered by ascending score (expiry).
      zrange: vi.fn(async (key: string) => {
        const zset = redisZsets.get(key);
        if (!zset) return [];
        return [...zset.entries()].sort((a, b) => a[1] - b[1]).map(([member]) => member);
      }),
      scan: vi.fn(async () => ['0', []]),
      pipeline: vi.fn(() => {
        let count = 0;
        const pipeline = {
          del: vi.fn((key: string) => {
            redisKeys.delete(key);
            redisSets.delete(key);
            redisZsets.delete(key);
            return pipeline;
          }),
          set: vi.fn((key: string, value: string) => {
            redisKeys.set(key, value);
            return pipeline;
          }),
          sadd: vi.fn((key: string, member: string) => {
            if (!redisSets.has(key)) redisSets.set(key, new Set());
            redisSets.get(key)!.add(member);
            return pipeline;
          }),
          srem: vi.fn((key: string, member: string) => {
            redisSets.get(key)?.delete(member);
            return pipeline;
          }),
          zadd: vi.fn((key: string, score: number, member: string) => {
            count += 1;
            if (!redisZsets.has(key)) redisZsets.set(key, new Map());
            redisZsets.get(key)!.set(member, score);
            return pipeline;
          }),
          zrem: vi.fn((key: string, member: string) => {
            redisZsets.get(key)?.delete(member);
            return pipeline;
          }),
          zremrangebyscore: vi.fn((key: string, min: number, max: number) => {
            const zset = redisZsets.get(key);
            if (zset) {
              for (const [member, score] of [...zset]) {
                if (score >= Number(min) && score <= Number(max)) zset.delete(member);
              }
            }
            return pipeline;
          }),
          zcard: vi.fn(() => pipeline),
          expire: vi.fn(() => pipeline),
          exec: vi.fn(async () => [
            [null, 0],
            [null, 0],
            [null, count],
          ]),
        };
        return pipeline;
      }),
      quit: vi.fn(async () => 'OK'),
      ping: vi.fn(async () => 'PONG'),
    };

    Object.assign(redisStub, { multi: redisStub.pipeline });
    const moduleFixture: TestingModule = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider('REDIS_CLIENT')
      .useValue(redisStub)
      .overrideProvider(DRIZZLE)
      .useValue(dbStub)
      .compile();

    app = moduleFixture.createNestApplication();
    app.use(cookieParser());
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    app.useGlobalFilters(new HttpExceptionFilter());
    app.useGlobalInterceptors(new ResponseInterceptor());
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  describe('GET /users', () => {
    it('returns the full array wrapped in { data } for an ADMIN', async () => {
      const token = await tokenFor(admin);

      const res = await request(app.getHttpServer())
        .get('/users')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data).toHaveLength(3);
    });

    it('returns no pagination metadata', async () => {
      // The dashboard derives all three KPIs client-side, so there must be no
      // `meta`/`total` wrapper to unwrap.
      const token = await tokenFor(admin);

      const res = await request(app.getHttpServer())
        .get('/users')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(res.body.data).not.toHaveProperty('meta');
      expect(res.body).not.toHaveProperty('meta');
    });

    it('emits role "CS" — not "CUSTOMER_SERVICE"', async () => {
      const token = await tokenFor(admin);

      const res = await request(app.getHttpServer())
        .get('/users')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      const cs = res.body.data.find((u: { email: string }) => u.email === csUser.email);
      expect(cs.role).toBe('CS');
    });

    it('returns exactly the canonical UserDto fields', async () => {
      const token = await tokenFor(admin);

      const res = await request(app.getHttpServer())
        .get('/users')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(Object.keys(res.body.data[0]).sort()).toEqual([
        'createdAt',
        'email',
        'id',
        'isActive',
        'role',
      ]);
    });

    it('rejects a non-admin with 403', async () => {
      const token = await tokenFor(csUser);

      await request(app.getHttpServer())
        .get('/users')
        .set('Authorization', `Bearer ${token}`)
        .expect(403);
    });

    it('rejects a request with no token with 401', async () => {
      await request(app.getHttpServer()).get('/users').expect(401);
    });

    it('rejects a tampered token with 401', async () => {
      await request(app.getHttpServer())
        .get('/users')
        .set('Authorization', 'Bearer not.a.jwt')
        .expect(401);
    });
  });

  describe('POST /users', () => {
    it('rejects a duplicate email with 409', async () => {
      const token = await tokenFor(admin);

      await request(app.getHttpServer())
        .post('/users')
        .set('Authorization', `Bearer ${token}`)
        .send({ email: csUser.email, password: PASSWORD, role: 'CS' })
        .expect(409);
    });

    it('requires a password of at least 8 characters', async () => {
      const token = await tokenFor(admin);

      await request(app.getHttpServer())
        .post('/users')
        .set('Authorization', `Bearer ${token}`)
        .send({ email: 'new@fahdgroup.com', password: 'short', role: 'CS' })
        .expect(400);
    });

    it('rejects an unknown role', async () => {
      const token = await tokenFor(admin);

      await request(app.getHttpServer())
        .post('/users')
        .set('Authorization', `Bearer ${token}`)
        .send({ email: 'new@fahdgroup.com', password: PASSWORD, role: 'CUSTOMER_SERVICE' })
        .expect(400);
    });

    it('is ADMIN-only', async () => {
      const token = await tokenFor(technician);

      await request(app.getHttpServer())
        .post('/users')
        .set('Authorization', `Bearer ${token}`)
        .send({ email: 'new@fahdgroup.com', password: PASSWORD, role: 'CS' })
        .expect(403);
    });

    it('returns 201 with the new UserDto on success', async () => {
      const token = await tokenFor(admin);

      const res = await request(app.getHttpServer())
        .post('/users')
        .set('Authorization', `Bearer ${token}`)
        .send({ email: 'new.hire@fahdgroup.com', password: PASSWORD, role: 'CS' })
        .expect(201);

      expect(res.body.data.email).toBe('new.hire@fahdgroup.com');
      expect(res.body.data.role).toBe('CS');
    });
  });

  describe('PATCH /users/:id', () => {
    it('prevents an admin deactivating their own account', async () => {
      const token = await tokenFor(admin);

      const res = await request(app.getHttpServer())
        .patch(`/users/${ADMIN_ID}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ isActive: false })
        .expect(400);

      expect(res.body.message).toBe('Admin cannot deactivate their own account');
    });

    it('deactivates another user (soft-delete, never a hard delete)', async () => {
      const token = await tokenFor(admin);

      await request(app.getHttpServer())
        .patch(`/users/${TECH_ID}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ isActive: false })
        .expect(200);

      const deactivated = rows.find((row) => row.id === TECH_ID);
      expect(deactivated?.isActive).toBe(false);
      // The row still exists — constitution principle IV.
      expect(rows.some((row) => row.id === TECH_ID)).toBe(true);
    });

    it('revokes all live Redis sessions when a user is deactivated (HARD-02)', async () => {
      // Seed a real session for the technician (login → createSession), which
      // writes `rt:token:{tokenId}` and indexes it in the
      // `rt:user_tokens:{userId}` sorted set, scored by expiry.
      await tokenFor(technician);
      const userTokensKey = `rt:user_tokens:${TECH_ID}`;
      expect(redisZsets.has(userTokensKey)).toBe(true);
      const seededTokenIds = [...(redisZsets.get(userTokensKey) ?? new Map()).keys()];
      expect(seededTokenIds.length).toBeGreaterThan(0);
      for (const tokenId of seededTokenIds) {
        expect(redisKeys.get(`rt:token:${tokenId}`)).toBe(TECH_ID);
      }

      const token = await tokenFor(admin);
      await request(app.getHttpServer())
        .patch(`/users/${TECH_ID}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ isActive: false })
        .expect(200);

      // Session keys, the index, and the revocation denylist (which now stores
      // the owning userId for attribution) must all reflect the deactivation —
      // no session survives until TTL expiry.
      expect(redisZsets.has(userTokensKey)).toBe(false);
      for (const tokenId of seededTokenIds) {
        expect(redisKeys.has(`rt:token:${tokenId}`)).toBe(false);
        expect(redisKeys.get(`rv:${tokenId}`)).toBe(TECH_ID); // HARD-03 attribution
      }
      // No live session key still points at the deactivated account (the rv:*
      // denylist entries legitimately store its userId now).
      for (const [key, value] of redisKeys) {
        if (key.startsWith('rt:token:')) expect(value).not.toBe(TECH_ID);
      }
    });

    it('rejects a non-UUID user id with 400 instead of a 500 DB crash (SEC-13)', async () => {
      const token = await tokenFor(admin);

      const res = await request(app.getHttpServer())
        .get('/users/not-a-uuid')
        .set('Authorization', `Bearer ${token}`)
        .expect(400);

      expect(res.body.error).toBeDefined();
      expect(res.body.statusCode).toBe(400);
    });

    it('rejects a duplicate email with 409', async () => {
      const token = await tokenFor(admin);

      await request(app.getHttpServer())
        .patch(`/users/${TECH_ID}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ email: csUser.email })
        .expect(409);
    });

    it('is ADMIN-only', async () => {
      const token = await tokenFor(csUser);

      await request(app.getHttpServer())
        .patch(`/users/${TECH_ID}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ role: 'WAREHOUSE_STAFF' })
        .expect(403);
    });
  });

  describe('PATCH /auth/change-password', () => {
    it('works for all four roles and returns { data: { ok: true } }', async () => {
      warehouseUser.passwordHash = await argon2.hash(PASSWORD, ARGON2_OPTIONS);
      rows.push(warehouseUser);

      for (const user of [admin, csUser, technician, warehouseUser]) {
        const { accessToken } = await loginAs(user);
        const newPassword = `newSecurePass_${user.role}_123`;

        const res = await request(app.getHttpServer())
          .patch('/auth/change-password')
          .set('Authorization', `Bearer ${accessToken}`)
          .send({ oldPassword: PASSWORD, newPassword })
          .expect(200);

        expect(res.body).toEqual({ data: { ok: true } });
      }
    });

    it('rejects a wrong current password with 400 and leaves sessions untouched', async () => {
      const { accessToken, cookie } = await loginAs(csUser);

      const res = await request(app.getHttpServer())
        .patch('/auth/change-password')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ oldPassword: 'wrongPassword123', newPassword: 'brandNewPassword123' })
        .expect(400);

      expect(res.body.message).toBe('Old password is incorrect');

      // Refresh cookie still succeeds
      await request(app.getHttpServer()).post('/auth/refresh').set('Cookie', cookie).expect(200);
    });

    it('rejects a new password identical to the current one with 400 and leaves sessions untouched', async () => {
      const { accessToken, cookie } = await loginAs(csUser);

      const res = await request(app.getHttpServer())
        .patch('/auth/change-password')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ oldPassword: PASSWORD, newPassword: PASSWORD })
        .expect(400);

      expect(res.body.message).toBe('New password must differ from the current password');

      // Refresh cookie still succeeds — nothing was revoked
      await request(app.getHttpServer()).post('/auth/refresh').set('Cookie', cookie).expect(200);
    });

    it('invalidates all other sessions on success and applies the new password', async () => {
      const first = await loginAs(admin);
      const second = await loginAs(admin);
      const newPassword = 'brandNewPassword123';

      const res = await request(app.getHttpServer())
        .patch('/auth/change-password')
        .set('Authorization', `Bearer ${first.accessToken}`)
        .send({ oldPassword: PASSWORD, newPassword })
        .expect(200);

      expect(res.body).toEqual({ data: { ok: true } });

      // Refresh cookies from both sessions are invalidated
      await request(app.getHttpServer())
        .post('/auth/refresh')
        .set('Cookie', first.cookie)
        .expect(401);

      await request(app.getHttpServer())
        .post('/auth/refresh')
        .set('Cookie', second.cookie)
        .expect(401);

      // Login with new password succeeds
      await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: admin.email, password: newPassword })
        .expect(200);
    });

    it('requires an access token (rejects with 401)', async () => {
      await request(app.getHttpServer())
        .patch('/auth/change-password')
        .send({ oldPassword: PASSWORD, newPassword: 'brandNewPassword123' })
        .expect(401);
    });

    it('validates password length (rejects short new password with 400)', async () => {
      const { accessToken } = await loginAs(csUser);

      await request(app.getHttpServer())
        .patch('/auth/change-password')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ oldPassword: PASSWORD, newPassword: 'short' })
        .expect(400);
    });

    it('confirms the old route is gone (POST /users/change-password returns 404)', async () => {
      const { accessToken } = await loginAs(csUser);

      await request(app.getHttpServer())
        .post('/users/change-password')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ oldPassword: PASSWORD, newPassword: 'brandNewPassword123' })
        .expect(404);
    });
  });
});
