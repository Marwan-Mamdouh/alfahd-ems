/**
 * Opt-in real-Postgres concurrency spec for `TicketsService.createTicket()` ticket numbering
 * (`pg_advisory_xact_lock`).
 *
 * Skips unless `RUN_REAL_TICKET_TESTS=1` and `DATABASE_URL` are set.
 */
import { randomUUID } from 'node:crypto';
import { drizzle } from 'drizzle-orm/node-postgres';
import { eq } from 'drizzle-orm';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Role } from '@alfahd/types';
import * as schema from '../src/database/schema/index.js';
import type { Db } from '../src/database/database.module.js';
import { TicketsService } from '../src/modules/tickets/tickets.service.js';
import { CustomersService } from '../src/modules/customers/customers.service.js';
import type { EmailService } from '../src/email/email.service.js';
import type { NotificationsService } from '../src/notifications/notifications.service.js';
import type { SessionService } from '../src/redis/session.service.js';
import type { StorageService } from '../src/storage/storage.interface.js';
import { UsersService } from '../src/users/users.service.js';
import { IpService } from '../src/modules/ip-management/ip.service.js';
import type { RoutersService } from '../src/modules/routers/routers.service.js';

const shouldRun = process.env.RUN_REAL_TICKET_TESTS === '1' && Boolean(process.env.DATABASE_URL);

describe.skipIf(!shouldRun)('TicketsService.createTicket numbering concurrency (Postgres)', () => {
  let pool: Pool;
  let db: Db;
  let service: TicketsService;
  const customerId = randomUUID();
  const csUserId = randomUUID();

  beforeAll(async () => {
    pool = new Pool({ connectionString: process.env.DATABASE_URL });
    db = drizzle(pool, { schema }) as unknown as Db;
    service = new TicketsService(
      db,
      { enqueuePush: async () => undefined } as unknown as NotificationsService,
      {} as StorageService,
      new CustomersService(db),
      new UsersService(db, {} as EmailService, {} as SessionService),
      new IpService(db),
      {} as RoutersService,
    );

    await db.insert(schema.users).values({
      id: csUserId,
      name: 'CS Concurrency',
      email: `cs-${csUserId}@alfahd.local`,
      passwordHash: 'hash',
      role: Role.CS,
      department: 'CUSTOMER_SERVICE',
      status: 'ACTIVE',
      isActive: true,
    });
    await db.insert(schema.customers).values({
      id: customerId,
      name: 'Concurrency Customer',
      phone: '+201000000000',
      address: 'Cairo',
      status: 'ACTIVE',
    });
  });

  afterAll(async () => {
    await db.delete(schema.tickets).where(eq(schema.tickets.customerId, customerId));
    await db.delete(schema.customers).where(eq(schema.customers.id, customerId));
    await db.delete(schema.users).where(eq(schema.users.id, csUserId));
    await pool.end();
  });

  it('generates unique sequential ticket numbers under concurrent requests', async () => {
    const user = {
      userId: csUserId,
      email: `cs-${csUserId}@alfahd.local`,
      role: Role.CS,
      department: 'CUSTOMER_SERVICE',
      tokenId: randomUUID(),
    };

    const results = await Promise.all([
      service.createTicket({ customerId, type: 'MAINTENANCE', description: 'Job 1' }, user),
      service.createTicket({ customerId, type: 'MAINTENANCE', description: 'Job 2' }, user),
      service.createTicket({ customerId, type: 'MAINTENANCE', description: 'Job 3' }, user),
    ]);

    const suffixes = results
      .map((r) => Number.parseInt(r.ticketNumber.split('-').pop() ?? '', 10))
      .sort((a, b) => a - b);
    expect(suffixes).toHaveLength(3);
    expect(new Set(suffixes).size).toBe(3);
    expect(suffixes[1]).toBe(suffixes[0] + 1);
    expect(suffixes[2]).toBe(suffixes[1] + 1);
  });
});
