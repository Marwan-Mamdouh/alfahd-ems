import { describe, it, expect, vi } from 'vitest';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type * as schema from '../../../database/schema/index.js';
import { technicianLocations, type TechnicianLocation } from '../../../database/schema/index.js';
import { TechnicianLocationsRepository } from './technician-locations.repository.js';

function makeLocation(overrides: Partial<TechnicianLocation> = {}): TechnicianLocation {
  return {
    technicianId: '11111111-1111-4111-8111-111111111111',
    lat: 30.0444,
    lng: 31.2357,
    accuracyM: 8.5,
    activeTicketId: '22222222-2222-4222-8222-222222222222',
    updatedAt: new Date('2026-10-11T08:00:00.000Z'),
    ...overrides,
  };
}

describe('TechnicianLocationsRepository', () => {
  it('upserts technician location targeting technicianId PK and returns persisted row', async () => {
    const row = makeLocation();
    const returning = vi.fn().mockResolvedValue([row]);
    const onConflictDoUpdate = vi.fn().mockReturnValue({ returning });
    const values = vi.fn().mockReturnValue({ onConflictDoUpdate });
    const dbMock = {
      insert: vi.fn().mockReturnValue({ values }),
    };

    const repo = new TechnicianLocationsRepository(
      dbMock as unknown as NodePgDatabase<typeof schema>,
    );
    const result = await repo.upsert({
      technicianId: row.technicianId,
      lat: row.lat,
      lng: row.lng,
      accuracyM: row.accuracyM,
      activeTicketId: row.activeTicketId,
      updatedAt: row.updatedAt,
    });

    expect(result).toEqual(row);
    expect(dbMock.insert).toHaveBeenCalledWith(technicianLocations);
    expect(values).toHaveBeenCalledWith({
      technicianId: row.technicianId,
      lat: row.lat,
      lng: row.lng,
      accuracyM: row.accuracyM,
      activeTicketId: row.activeTicketId,
      updatedAt: row.updatedAt,
    });
    expect(onConflictDoUpdate).toHaveBeenCalledWith({
      target: technicianLocations.technicianId,
      set: {
        lat: row.lat,
        lng: row.lng,
        accuracyM: row.accuracyM,
        activeTicketId: row.activeTicketId,
        updatedAt: row.updatedAt,
      },
    });
  });

  it('defaults nullable fields to null during upsert', async () => {
    const row = makeLocation({ accuracyM: null, activeTicketId: null });
    const returning = vi.fn().mockResolvedValue([row]);
    const onConflictDoUpdate = vi.fn().mockReturnValue({ returning });
    const values = vi.fn().mockReturnValue({ onConflictDoUpdate });
    const dbMock = {
      insert: vi.fn().mockReturnValue({ values }),
    };

    const repo = new TechnicianLocationsRepository(
      dbMock as unknown as NodePgDatabase<typeof schema>,
    );
    await repo.upsert({
      technicianId: row.technicianId,
      lat: row.lat,
      lng: row.lng,
      updatedAt: row.updatedAt,
    });

    expect(onConflictDoUpdate).toHaveBeenCalledWith({
      target: technicianLocations.technicianId,
      set: {
        lat: row.lat,
        lng: row.lng,
        accuracyM: null,
        activeTicketId: null,
        updatedAt: row.updatedAt,
      },
    });
  });

  it('finds a single technician location or returns null when missing', async () => {
    const row = makeLocation();
    const limit = vi.fn().mockResolvedValueOnce([row]).mockResolvedValueOnce([]);
    const where = vi.fn().mockReturnValue({ limit });
    const from = vi.fn().mockReturnValue({ where });
    const dbMock = { select: vi.fn().mockReturnValue({ from }) };

    const repo = new TechnicianLocationsRepository(
      dbMock as unknown as NodePgDatabase<typeof schema>,
    );

    await expect(repo.findByTechnicianId(row.technicianId)).resolves.toEqual(row);
    await expect(repo.findByTechnicianId('missing')).resolves.toBeNull();
  });

  it('short-circuits findByTechnicianIds when array is empty and queries otherwise', async () => {
    const row = makeLocation();
    const where = vi.fn().mockResolvedValue([row]);
    const from = vi.fn().mockReturnValue({ where });
    const dbMock = { select: vi.fn().mockReturnValue({ from }) };

    const repo = new TechnicianLocationsRepository(
      dbMock as unknown as NodePgDatabase<typeof schema>,
    );

    await expect(repo.findByTechnicianIds([])).resolves.toEqual([]);
    expect(dbMock.select).not.toHaveBeenCalled();

    await expect(repo.findByTechnicianIds([row.technicianId])).resolves.toEqual([row]);
    expect(dbMock.select).toHaveBeenCalledTimes(1);
  });

  it('returns all technician locations ordered by updatedAt desc', async () => {
    const row = makeLocation();
    const orderBy = vi.fn().mockResolvedValue([row]);
    const from = vi.fn().mockReturnValue({ orderBy });
    const dbMock = { select: vi.fn().mockReturnValue({ from }) };

    const repo = new TechnicianLocationsRepository(
      dbMock as unknown as NodePgDatabase<typeof schema>,
    );
    await expect(repo.findAll()).resolves.toEqual([row]);
    expect(orderBy).toHaveBeenCalledTimes(1);
  });
});
