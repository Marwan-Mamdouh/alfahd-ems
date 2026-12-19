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
});
