import { describe, expect, it } from 'vitest';
import {
  computeMorningBatch,
  type MorningBatchTechnicianInput,
  type MorningBatchTicketInput,
} from './morning-batch.engine.js';

function makeTech(
  id: string,
  overrides: Partial<MorningBatchTechnicianInput> = {},
): MorningBatchTechnicianInput {
  return {
    id,
    warehouseId: 'wh-1',
    warehouseLat: 30.0444,
    warehouseLng: 31.2357,
    monthlyCompletedInstalls: 0,
    activeTicketsCount: 0,
    ...overrides,
  };
}

function makeTicket(
  id: string,
  overrides: Partial<MorningBatchTicketInput> = {},
): MorningBatchTicketInput {
  return {
    id,
    type: 'INSTALLATION',
    priority: 'MEDIUM',
    createdAt: new Date('2026-12-19T06:00:00.000Z'),
    gpsLat: 30.05,
    gpsLng: 31.24,
    ...overrides,
  };
}

describe('computeMorningBatch (B2)', () => {
  it('prefers monthly installation equity over shorter distance', () => {
    const closeTechWithMoreInstalls = makeTech('tech-close', {
      warehouseLat: 30.05,
      warehouseLng: 31.24,
      monthlyCompletedInstalls: 5,
    });
    const farTechWithFewerInstalls = makeTech('tech-equity', {
      warehouseLat: 30.2,
      warehouseLng: 31.5,
      monthlyCompletedInstalls: 2,
    });

    const result = computeMorningBatch(
      [makeTicket('t-1', { type: 'INSTALLATION', gpsLat: 30.0501, gpsLng: 31.2401 })],
      [closeTechWithMoreInstalls, farTechWithFewerInstalls],
      8,
    );

    expect(result.suggestions).toHaveLength(1);
    expect(result.suggestions[0].suggestedTechnicianId).toBe('tech-equity');
  });

  it('places tickets missing customer GPS into unplacedTicketIds', () => {
    const result = computeMorningBatch(
      [makeTicket('t-no-gps', { gpsLat: null, gpsLng: null })],
      [makeTech('tech-1')],
      8,
    );

    expect(result.suggestions).toHaveLength(0);
    expect(result.unplacedTicketIds).toEqual(['t-no-gps']);
  });

  it('overflows tickets into unplacedTicketIds when all technicians reach dailyCap', () => {
    const result = computeMorningBatch(
      [makeTicket('t-1'), makeTicket('t-2')],
      [makeTech('tech-1', { activeTicketsCount: 7 })],
      8,
    );

    expect(result.suggestions).toHaveLength(1);
    expect(result.unplacedTicketIds).toEqual(['t-2']);
  });

  it('orders tickets by priority, then INSTALLATION first, then createdAt ASC', () => {
    const result = computeMorningBatch(
      [
        makeTicket('low-complaint', {
          type: 'COMPLAINT',
          priority: 'LOW',
          createdAt: new Date('2026-12-19T01:00:00.000Z'),
        }),
        makeTicket('high-maint', {
          type: 'MAINTENANCE',
          priority: 'HIGH',
          createdAt: new Date('2026-12-19T02:00:00.000Z'),
        }),
        makeTicket('high-install', {
          type: 'INSTALLATION',
          priority: 'HIGH',
          createdAt: new Date('2026-12-19T03:00:00.000Z'),
        }),
        makeTicket('urgent-complaint', {
          type: 'COMPLAINT',
          priority: 'URGENT',
          createdAt: new Date('2026-12-19T04:00:00.000Z'),
        }),
      ],
      [makeTech('tech-1')],
      8,
    );

    expect(result.suggestions.map((s) => s.ticketId)).toEqual([
      'urgent-complaint',
      'high-install',
      'high-maint',
      'low-complaint',
    ]);
  });

  it('clusters nearby tickets to the same technician when equity and load tie', () => {
    const techNorth = makeTech('tech-north', { warehouseLat: 30.1, warehouseLng: 31.3 });
    const techSouth = makeTech('tech-south', { warehouseLat: 29.9, warehouseLng: 31.1 });

    const result = computeMorningBatch(
      [
        makeTicket('t-north-1', { gpsLat: 30.101, gpsLng: 31.301 }),
        makeTicket('t-south-1', { gpsLat: 29.901, gpsLng: 31.101 }),
      ],
      [techNorth, techSouth],
      8,
    );

    expect(result.suggestions[0].suggestedTechnicianId).toBe('tech-north');
    expect(result.suggestions[1].suggestedTechnicianId).toBe('tech-south');
  });

  it('uses ticket-only running centroid after the 1st ticket and sets warehouseFallback accurately', () => {
    const techA = makeTech('tech-a', {
      warehouseId: 'wh-1',
      warehouseLat: 30.0,
      warehouseLng: 31.0,
    });
    const techB = makeTech('tech-b', {
      warehouseId: 'wh-1',
      warehouseLat: 30.0,
      warehouseLng: 31.0,
    });

    const result = computeMorningBatch(
      [
        // Ticket 1 goes to tech-a (tie-break by id), far north from warehouse.
        makeTicket('t-1', {
          type: 'MAINTENANCE',
          priority: 'HIGH',
          gpsLat: 30.5,
          gpsLng: 31.5,
          createdAt: new Date('2026-12-19T05:00:00.000Z'),
        }),
        // Ticket 2 goes to tech-b (load balance: 0 < 1), near warehouse.
        makeTicket('t-2', {
          type: 'MAINTENANCE',
          priority: 'HIGH',
          gpsLat: 30.01,
          gpsLng: 31.01,
          createdAt: new Date('2026-12-19T05:01:00.000Z'),
        }),
        // Ticket 3 is right next to t-1; ticket-only centroid keeps it with tech-a (warehouseFallback=false).
        makeTicket('t-3', {
          type: 'MAINTENANCE',
          priority: 'HIGH',
          gpsLat: 30.501,
          gpsLng: 31.501,
          createdAt: new Date('2026-12-19T05:02:00.000Z'),
        }),
      ],
      [techA, techB],
      8,
    );

    expect(result.suggestions[0].suggestedTechnicianId).toBe('tech-a');
    expect(result.suggestions[0].scoreDetails.warehouseFallback).toBe(true);
    expect(result.suggestions[1].suggestedTechnicianId).toBe('tech-b');
    expect(result.suggestions[1].scoreDetails.warehouseFallback).toBe(true);
    expect(result.suggestions[2].suggestedTechnicianId).toBe('tech-a');
    expect(result.suggestions[2].scoreDetails.warehouseFallback).toBe(false);
    expect(result.suggestions[2].scoreDetails.distanceKm).toBeLessThan(1);
  });

  it('excludes warehouse from centroid after 1st ticket and uses arithmetic mean for multi-ticket centroids', () => {
    const techA = makeTech('tech-a', {
      warehouseId: 'wh-1',
      warehouseLat: 30.0,
      warehouseLng: 31.0,
    });
    const techB = makeTech('tech-b', {
      warehouseId: 'wh-1',
      warehouseLat: 30.0,
      warehouseLng: 31.0,
    });

    const result = computeMorningBatch(
      [
        // t-1 goes to tech-a (tie-break by id).
        makeTicket('t-1', {
          type: 'MAINTENANCE',
          priority: 'HIGH',
          gpsLat: 30.6,
          gpsLng: 31.0,
          createdAt: new Date('2026-12-19T05:00:00.000Z'),
        }),
        // t-2 goes to tech-b (load balance: 0 < 1).
        makeTicket('t-2', {
          type: 'MAINTENANCE',
          priority: 'HIGH',
          gpsLat: 30.2,
          gpsLng: 31.0,
          createdAt: new Date('2026-12-19T05:01:00.000Z'),
        }),
        // t-3 at 30.36 MUST pick tech-b (|30.2 - 30.36| = 0.16 < |30.6 - 30.36| = 0.24);
        // a warehouse-inclusive centroid for tech-a (0.5 * (30.0 + 30.6) = 30.30) would pick tech-a.
        makeTicket('t-3', {
          type: 'MAINTENANCE',
          priority: 'HIGH',
          gpsLat: 30.36,
          gpsLng: 31.0,
          createdAt: new Date('2026-12-19T05:02:00.000Z'),
        }),
        // t-4 goes to tech-a (load balance: 1 < 2), bringing both techs to 2 tickets.
        makeTicket('t-4', {
          type: 'MAINTENANCE',
          priority: 'HIGH',
          gpsLat: 30.6,
          gpsLng: 31.0,
          createdAt: new Date('2026-12-19T05:03:00.000Z'),
        }),
        // t-5 sits at the exact arithmetic mean of tech-b's 2 tickets: (30.2 + 30.36) / 2 = 30.28.
        makeTicket('t-5', {
          type: 'MAINTENANCE',
          priority: 'HIGH',
          gpsLat: 30.28,
          gpsLng: 31.0,
          createdAt: new Date('2026-12-19T05:04:00.000Z'),
        }),
      ],
      [techA, techB],
      8,
    );

    expect(result.suggestions.map((s) => s.suggestedTechnicianId)).toEqual([
      'tech-a',
      'tech-b',
      'tech-b',
      'tech-a',
      'tech-b',
    ]);
    expect(result.suggestions[2].scoreDetails.warehouseFallback).toBe(false);
    expect(result.suggestions[4].scoreDetails.warehouseFallback).toBe(false);
    expect(result.suggestions[4].scoreDetails.distanceKm).toBe(0);
  });

  it('scopes to the nearest warehouse first and spills over when that warehouse is at dailyCap', () => {
    const nearTech = makeTech('tech-near', {
      warehouseId: 'wh-near',
      warehouseLat: 30.05,
      warehouseLng: 31.25,
      monthlyCompletedInstalls: 10,
      activeTicketsCount: 0,
    });
    const farTech = makeTech('tech-far', {
      warehouseId: 'wh-far',
      warehouseLat: 30.5,
      warehouseLng: 31.7,
      monthlyCompletedInstalls: 0,
      activeTicketsCount: 0,
    });

    const result = computeMorningBatch(
      [
        makeTicket('t-1', { gpsLat: 30.051, gpsLng: 31.251 }),
        makeTicket('t-2', {
          gpsLat: 30.052,
          gpsLng: 31.252,
          createdAt: new Date('2026-12-19T05:01:00.000Z'),
        }),
      ],
      [nearTech, farTech],
      1, // dailyCap = 1 forces t-2 to spill over to wh-far
    );

    expect(result.suggestions[0].suggestedTechnicianId).toBe('tech-near');
    expect(result.suggestions[1].suggestedTechnicianId).toBe('tech-far');
  });

  it('excludes technicians missing warehouseId or warehouse GPS from suggestions and snapshots', () => {
    const noWh = makeTech('tech-no-wh', { warehouseId: null });
    const noGps = makeTech('tech-no-gps', { warehouseLat: null, warehouseLng: null });
    const valid = makeTech('tech-valid', {
      warehouseId: 'wh-1',
      warehouseLat: 30.05,
      warehouseLng: 31.25,
    });

    const result = computeMorningBatch(
      [makeTicket('t-1', { gpsLat: 30.051, gpsLng: 31.251 })],
      [noWh, noGps, valid],
      8,
    );

    expect(result.suggestions[0].suggestedTechnicianId).toBe('tech-valid');
    expect(Object.keys(result.technicianSnapshots)).toEqual(['tech-valid']);
  });
});
