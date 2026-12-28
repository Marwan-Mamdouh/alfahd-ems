import { describe, expect, it } from 'vitest';
import { computeRedistributionBatch } from './redistribution.engine.js';

describe('computeRedistributionBatch', () => {
  const now = new Date('2026-12-20T10:00:00.000Z');
  const thresholdSec = 180;

  it('prefers installation equity for INSTALLATION tickets and uses fresh live pings when available', () => {
    const result = computeRedistributionBatch(
      [
        {
          id: 'tkt-1',
          type: 'INSTALLATION',
          priority: 'HIGH',
          createdAt: new Date('2026-12-20T08:00:00.000Z'),
          gpsLat: 30.05,
          gpsLng: 31.24,
        },
      ],
      [
        {
          id: 'tech-a',
          warehouseId: 'wh-1',
          warehouseLat: 30.04,
          warehouseLng: 31.23,
          monthlyCompletedInstalls: 5,
          activeTicketsCount: 0,
          lastLocationLat: 30.05,
          lastLocationLng: 31.24,
          lastLocationUpdatedAt: new Date('2026-12-20T09:59:00.000Z'),
        },
        {
          id: 'tech-b',
          warehouseId: 'wh-1',
          warehouseLat: 30.1,
          warehouseLng: 31.3,
          monthlyCompletedInstalls: 1,
          activeTicketsCount: 2,
          lastLocationLat: 30.06,
          lastLocationLng: 31.25,
          lastLocationUpdatedAt: new Date('2026-12-20T09:58:00.000Z'),
        },
      ],
      { dailyCap: 8, loadPenaltyKm: 3 },
      now,
      thresholdSec,
    );

    expect(result.unplacedTicketIds).toEqual([]);
    expect(result.suggestions).toHaveLength(1);
    expect(result.suggestions[0].suggestedTechnicianId).toBe('tech-b');
    expect(result.suggestions[0].scoreDetails.rule).toBe('REDISTRIBUTION_EQUITY_SCORE');
    expect(result.suggestions[0].scoreDetails.warehouseFallback).toBe(false);
    expect(result.suggestions[0].scoreDetails.monthlyInstalls).toBe(1);
  });

  it('falls back to warehouse GPS when ping is stale (>180s) and scores by distanceKm + load * loadPenaltyKm', () => {
    const result = computeRedistributionBatch(
      [
        {
          id: 'tkt-1',
          type: 'MAINTENANCE',
          priority: 'URGENT',
          createdAt: new Date('2026-12-20T08:00:00.000Z'),
          gpsLat: 30.05,
          gpsLng: 31.24,
        },
      ],
      [
        {
          id: 'tech-loaded',
          warehouseId: 'wh-1',
          warehouseLat: 30.05,
          warehouseLng: 31.24,
          monthlyCompletedInstalls: 0,
          activeTicketsCount: 3,
          lastLocationLat: 30.05,
          lastLocationLng: 31.24,
          lastLocationUpdatedAt: new Date('2026-12-20T09:50:00.000Z'), // stale (600s)
        },
        {
          id: 'tech-light',
          warehouseId: 'wh-1',
          warehouseLat: 30.07,
          warehouseLng: 31.26,
          monthlyCompletedInstalls: 0,
          activeTicketsCount: 0,
          lastLocationLat: null,
          lastLocationLng: null,
          lastLocationUpdatedAt: null,
        },
      ],
      { dailyCap: 8, loadPenaltyKm: 3 },
      now,
      thresholdSec,
    );

    expect(result.suggestions).toHaveLength(1);
    expect(result.suggestions[0].suggestedTechnicianId).toBe('tech-light');
    expect(result.suggestions[0].scoreDetails.rule).toBe('REDISTRIBUTION_SCORE');
    expect(result.suggestions[0].scoreDetails.warehouseFallback).toBe(true);
  });

  it('marks tickets without customer GPS or exceeding dailyCap as unplaced', () => {
    const result = computeRedistributionBatch(
      [
        {
          id: 'tkt-no-gps',
          type: 'MAINTENANCE',
          priority: 'HIGH',
          createdAt: new Date('2026-12-20T08:00:00.000Z'),
          gpsLat: null,
          gpsLng: null,
        },
        {
          id: 'tkt-placed',
          type: 'MAINTENANCE',
          priority: 'MEDIUM',
          createdAt: new Date('2026-12-20T08:01:00.000Z'),
          gpsLat: 30.05,
          gpsLng: 31.24,
        },
        {
          id: 'tkt-overflow',
          type: 'MAINTENANCE',
          priority: 'LOW',
          createdAt: new Date('2026-12-20T08:02:00.000Z'),
          gpsLat: 30.05,
          gpsLng: 31.24,
        },
      ],
      [
        {
          id: 'tech-1',
          warehouseId: 'wh-1',
          warehouseLat: 30.05,
          warehouseLng: 31.24,
          monthlyCompletedInstalls: 0,
          activeTicketsCount: 0,
          lastLocationLat: null,
          lastLocationLng: null,
          lastLocationUpdatedAt: null,
        },
      ],
      { dailyCap: 1, loadPenaltyKm: 3 },
      now,
      thresholdSec,
    );

    expect(result.suggestions.map((s) => s.ticketId)).toEqual(['tkt-placed']);
    expect(result.unplacedTicketIds.sort()).toEqual(['tkt-no-gps', 'tkt-overflow'].sort());
  });
});
