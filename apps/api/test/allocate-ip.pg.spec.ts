/**
 * Opt-in real-Postgres concurrency spec for `IpService.allocateForTicket()` (`FOR UPDATE SKIP LOCKED`).
 *
 * Skips unless `RUN_REAL_IP_TESTS=1` and `DATABASE_URL` are set.
 *
 * Example:
 *   RUN_REAL_IP_TESTS=1 DATABASE_URL=postgres://alfahd:alfahd@localhost:5432/alfahd_ems \
 *     pnpm --filter @alfahd/api test -- test/allocate-ip.pg.spec.ts
 */
import { randomUUID } from 'node:crypto';
import { ConflictException } from '@nestjs/common';
import { Role } from '@alfahd/types';
import { drizzle } from 'drizzle-orm/node-postgres';
import { and, eq, inArray } from 'drizzle-orm';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as schema from '../src/database/schema/index.js';
import type { Db } from '../src/database/database.module.js';
import type { JwtUser } from '../src/auth/strategies/jwt.strategy.js';
import type { CustomersService } from '../src/modules/customers/customers.service.js';
import type { NotificationsService } from '../src/notifications/notifications.service.js';
import type { StorageService } from '../src/storage/storage.interface.js';
import type { UsersService } from '../src/users/users.service.js';
import { IpService } from '../src/modules/ip-management/ip.service.js';
import type { RoutersService } from '../src/modules/routers/routers.service.js';
import { TicketsService } from '../src/modules/tickets/tickets.service.js';

const shouldRun = process.env.RUN_REAL_IP_TESTS === '1' && Boolean(process.env.DATABASE_URL);

describe.skipIf(!shouldRun)('IpService.allocateForTicket concurrency (real Postgres)', () => {
  let pool: Pool;
  let db: Db;
  let ipService: IpService;
  let ticketsService: TicketsService;
  const actorId = randomUUID();
  const createdIpIds: string[] = [];
  const createdTicketIds: string[] = [];
  const createdCustomerIds: string[] = [];

  beforeAll(async () => {
    pool = new Pool({ connectionString: process.env.DATABASE_URL });
    db = drizzle(pool, { schema }) as unknown as Db;
    ipService = new IpService(db);
    ticketsService = new TicketsService(
      db,
      { enqueuePush: async () => undefined } as unknown as NotificationsService,
      {} as unknown as StorageService,
      {} as unknown as CustomersService,
      {} as unknown as UsersService,
      ipService,
      {} as unknown as RoutersService,
    );

    await db.insert(schema.users).values({
      id: actorId,
      name: 'PG Concurrency Tech',
      email: `pg-alloc-${actorId}@alfahd.local`,
      passwordHash: 'hash',
      role: Role.TECHNICIAN,
      department: 'TECHNICAL',
      status: 'ACTIVE',
      isActive: true,
    });
  });

  afterAll(async () => {
    if (createdIpIds.length > 0) {
      await db.delete(schema.ipHistory).where(inArray(schema.ipHistory.ipId, createdIpIds));
    }
    if (createdTicketIds.length > 0) {
      await db
        .delete(schema.ticketStatusHistory)
        .where(inArray(schema.ticketStatusHistory.ticketId, createdTicketIds));
      await db.delete(schema.tickets).where(inArray(schema.tickets.id, createdTicketIds));
    }
    if (createdCustomerIds.length > 0) {
      await db.delete(schema.customers).where(inArray(schema.customers.id, createdCustomerIds));
    }
    if (createdIpIds.length > 0) {
      await db.delete(schema.ipAddresses).where(inArray(schema.ipAddresses.id, createdIpIds));
    }
    await db.delete(schema.users).where(eq(schema.users.id, actorId));
    await pool.end();
  });

  it('assigns distinct IPs to two competing transactions via FOR UPDATE SKIP LOCKED', async () => {
    const inserted = await db
      .insert(schema.ipAddresses)
      .values([
        { address: '198.51.100.10', status: 'FREE', isArchived: false },
        { address: '198.51.100.11', status: 'FREE', isArchived: false },
      ])
      .returning({ id: schema.ipAddresses.id });
    createdIpIds.push(...inserted.map((r) => r.id));

    const [a, b] = await Promise.all([
      db.transaction((tx) =>
        ipService.allocateForTicket(randomUUID(), 'TCK-CONC-0001', actorId, tx),
      ),
      db.transaction((tx) =>
        ipService.allocateForTicket(randomUUID(), 'TCK-CONC-0002', actorId, tx),
      ),
    ]);

    expect(a.ipAddress.id).not.toBe(b.ipAddress.id);
    expect(a.ipAddress.status).toBe('RESERVED');
    expect(b.ipAddress.status).toBe('RESERVED');
  });

  it('throws IP_POOL_EXHAUSTED for the losing transaction when only one IP is FREE', async () => {
    const [inserted] = await db
      .insert(schema.ipAddresses)
      .values({ address: '198.51.100.20', status: 'FREE', isArchived: false })
      .returning({ id: schema.ipAddresses.id });
    createdIpIds.push(inserted.id);

    const results = await Promise.allSettled([
      db.transaction((tx) =>
        ipService.allocateForTicket(randomUUID(), 'TCK-RACE-0001', actorId, tx),
      ),
      db.transaction((tx) =>
        ipService.allocateForTicket(randomUUID(), 'TCK-RACE-0002', actorId, tx),
      ),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(ConflictException);
  });

  it('allocates only one IP for two concurrent requests on the same ticket via FOR UPDATE', async () => {
    const customerId = randomUUID();
    const ticketId = randomUUID();
    createdCustomerIds.push(customerId);
    createdTicketIds.push(ticketId);

    await db.insert(schema.customers).values({
      id: customerId,
      name: 'PG Concurrency Customer',
      phone: '+201001234568',
      address: '1 Test St, Cairo',
      gpsLat: 30.0444,
      gpsLng: 31.2357,
      status: 'ACTIVE',
    });

    await db.insert(schema.tickets).values({
      id: ticketId,
      ticketNumber: `TCK-PG-${ticketId.slice(0, 8)}`,
      customerId,
      type: 'INSTALLATION',
      status: 'IN_PROGRESS',
      priority: 'MEDIUM',
      description: 'Concurrent same-ticket allocation',
      assignedTechnicianId: actorId,
      createdByUserId: actorId,
    });

    const insertedIps = await db
      .insert(schema.ipAddresses)
      .values([
        { address: '198.51.100.30', status: 'FREE', isArchived: false },
        { address: '198.51.100.31', status: 'FREE', isArchived: false },
      ])
      .returning({ id: schema.ipAddresses.id });
    createdIpIds.push(...insertedIps.map((r) => r.id));

    const techUser: JwtUser = {
      userId: actorId,
      email: `pg-alloc-${actorId}@alfahd.local`,
      role: Role.TECHNICIAN,
      tokenId: randomUUID(),
    };

    const [first, second] = await Promise.all([
      ticketsService.allocateIp(ticketId, techUser),
      ticketsService.allocateIp(ticketId, techUser),
    ]);

    expect(first.ipAddress.id).toBe(second.ipAddress.id);
    expect([first.alreadyAllocated, second.alreadyAllocated].sort()).toEqual([false, true]);

    const reserveHistory = await db
      .select()
      .from(schema.ipHistory)
      .where(
        and(eq(schema.ipHistory.ipId, first.ipAddress.id), eq(schema.ipHistory.action, 'RESERVE')),
      );
    expect(reserveHistory).toHaveLength(1);
  });
});
