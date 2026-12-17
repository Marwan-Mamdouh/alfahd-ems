import { describe, it, expect, vi } from 'vitest';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type * as schema from '../../../database/schema/index.js';
import { ticketRoutes, type TicketRoute } from '../../../database/schema/index.js';
import { TicketRoutesRepository } from './ticket-routes.repository.js';

function makeRoutePoint(overrides: Partial<TicketRoute> = {}): TicketRoute {
  return {
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    technicianId: '11111111-1111-4111-8111-111111111111',
    ticketId: '22222222-2222-4222-8222-222222222222',
    lat: 30.0444,
    lng: 31.2357,
    recordedAt: new Date('2026-10-11T08:00:00.000Z'),
    ...overrides,
  };
}

describe('TicketRoutesRepository', () => {
  it('appends a route point with nullable ticketId', async () => {
    const row = makeRoutePoint({ ticketId: null });
    const returning = vi.fn().mockResolvedValue([row]);
    const values = vi.fn().mockReturnValue({ returning });
    const dbMock = { insert: vi.fn().mockReturnValue({ values }) };

    const repo = new TicketRoutesRepository(dbMock as unknown as NodePgDatabase<typeof schema>);
    const result = await repo.appendPoint({
      technicianId: row.technicianId,
      lat: row.lat,
      lng: row.lng,
      recordedAt: row.recordedAt,
    });

    expect(result).toEqual(row);
    expect(dbMock.insert).toHaveBeenCalledWith(ticketRoutes);
    expect(values).toHaveBeenCalledWith({
      technicianId: row.technicianId,
      ticketId: null,
      lat: row.lat,
      lng: row.lng,
      recordedAt: row.recordedAt,
    });
  });

  it('finds ordered route points by ticketId', async () => {
    const row = makeRoutePoint();
    const orderBy = vi.fn().mockResolvedValue([row]);
    const where = vi.fn().mockReturnValue({ orderBy });
    const from = vi.fn().mockReturnValue({ where });
    const dbMock = { select: vi.fn().mockReturnValue({ from }) };

    const repo = new TicketRoutesRepository(dbMock as unknown as NodePgDatabase<typeof schema>);

    await expect(repo.findByTicketId(row.ticketId!)).resolves.toEqual([row]);
    expect(orderBy).toHaveBeenCalledTimes(1);
  });

  it('deletes stale route points in bounded batches and short-circuits non-positive batchSize', async () => {
    const limit = vi.fn().mockReturnValue({ subQuery: true });
    const selectWhere = vi.fn().mockReturnValue({ limit });
    const selectFrom = vi.fn().mockReturnValue({ where: selectWhere });

    const returning = vi.fn().mockResolvedValue([{ id: 'r1' }, { id: 'r2' }]);
    const deleteWhere = vi.fn().mockReturnValue({ returning });

    const dbMock = {
      select: vi.fn().mockReturnValue({ from: selectFrom }),
      delete: vi.fn().mockReturnValue({ where: deleteWhere }),
    };

    const repo = new TicketRoutesRepository(dbMock as unknown as NodePgDatabase<typeof schema>);
    const cutoff = new Date('2025-10-11T00:00:00.000Z');

    await expect(repo.deleteOlderThan(cutoff, 0)).resolves.toBe(0);
    await expect(repo.deleteOlderThan(cutoff, -5)).resolves.toBe(0);
    expect(dbMock.delete).not.toHaveBeenCalled();

    await expect(repo.deleteOlderThan(cutoff, 500)).resolves.toBe(2);
    expect(limit).toHaveBeenCalledWith(500);
    expect(dbMock.delete).toHaveBeenCalledWith(ticketRoutes);
  });
});
