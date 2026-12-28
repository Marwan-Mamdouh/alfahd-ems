import { describe, expect, it } from 'vitest';
import { computeIntradaySuggestion, isWithinWorkHours } from './intraday-suggestion.engine.js';

describe('intraday-suggestion.engine', () => {
  const now = new Date('2026-12-20T10:00:00.000Z'); // 12:00 Africa/Cairo

  it('evaluates work hours inclusively in Africa/Cairo timezone', () => {
    // 07:00Z = 09:00 Africa/Cairo (start boundary)
    expect(isWithinWorkHours(new Date('2026-12-20T07:00:00.000Z'), '09:00', '17:00')).toBe(true);
    // 06:59Z = 08:59 Africa/Cairo (before start)
    expect(isWithinWorkHours(new Date('2026-12-20T06:59:00.000Z'), '09:00', '17:00')).toBe(false);
    // 15:00:00Z = 17:00:00 Africa/Cairo (end boundary)
    expect(isWithinWorkHours(new Date('2026-12-20T15:00:00.000Z'), '09:00', '17:00')).toBe(true);
    // 15:00:01Z = 17:00:01 Africa/Cairo (just past end boundary)
    expect(isWithinWorkHours(new Date('2026-12-20T15:00:01.000Z'), '09:00', '17:00')).toBe(false);
    // 15:01Z = 17:01 Africa/Cairo (after end)
    expect(isWithinWorkHours(new Date('2026-12-20T15:01:00.000Z'), '09:00', '17:00')).toBe(false);
  });

  it('uses fresh live ping (<=180s) instead of warehouse GPS', () => {
    const result = computeIntradaySuggestion(
      { id: 'tkt-1', gpsLat: 30.05, gpsLng: 31.24 },
      [
        {
          id: 'tech-live',
          warehouseId: 'wh-1',
          warehouseLat: 30.2,
          warehouseLng: 31.4,
          monthlyCompletedInstalls: 2,
          activeTicketsCount: 0,
          lastLocationLat: 30.0505,
          lastLocationLng: 31.2405,
          lastLocationUpdatedAt: new Date(now.getTime() - 120 * 1000), // 120s fresh
        },
        {
          id: 'tech-far',
          warehouseId: 'wh-1',
          warehouseLat: 30.08,
          warehouseLng: 31.28,
          monthlyCompletedInstalls: 0,
          activeTicketsCount: 0,
          lastLocationLat: null,
          lastLocationLng: null,
          lastLocationUpdatedAt: null,
        },
      ],
      { dailyCap: 8, loadPenaltyKm: 3 },
      now,
      180,
    );

    expect(result?.suggestedTechnicianId).toBe('tech-live');
    expect(result?.scoreDetails.warehouseFallback).toBe(false);
    expect(result?.scoreDetails.rule).toBe('INTRADAY_PROXIMITY_LOAD');
  });

  it('falls back to warehouse GPS when ping is stale (>180s)', () => {
    const result = computeIntradaySuggestion(
      { id: 'tkt-1', gpsLat: 30.05, gpsLng: 31.24 },
      [
        {
          id: 'tech-stale',
          warehouseId: 'wh-1',
          warehouseLat: 30.05,
          warehouseLng: 31.24,
          monthlyCompletedInstalls: 1,
          activeTicketsCount: 0,
          lastLocationLat: 30.2,
          lastLocationLng: 31.4,
          lastLocationUpdatedAt: new Date(now.getTime() - 181 * 1000), // 181s stale
        },
      ],
      { dailyCap: 8, loadPenaltyKm: 3 },
      now,
      180,
    );

    expect(result?.suggestedTechnicianId).toBe('tech-stale');
    expect(result?.scoreDetails.warehouseFallback).toBe(true);
    expect(result?.scoreDetails.distanceKm).toBe(0);
  });

  it('shifts preference to a slightly farther lightly-loaded technician using loadPenaltyKm', () => {
    const result = computeIntradaySuggestion(
      { id: 'tkt-1', gpsLat: 30.05, gpsLng: 31.24 },
      [
        {
          id: 'tech-close-loaded',
          warehouseId: 'wh-1',
          warehouseLat: 30.05,
          warehouseLng: 31.24,
          monthlyCompletedInstalls: 0,
          activeTicketsCount: 3, // penalty = 3 * 3 = 9 km
          lastLocationLat: 30.05,
          lastLocationLng: 31.24,
          lastLocationUpdatedAt: now,
        },
        {
          id: 'tech-far-free',
          warehouseId: 'wh-1',
          warehouseLat: 30.06,
          warehouseLng: 31.25,
          monthlyCompletedInstalls: 0,
          activeTicketsCount: 0, // ~1.47 km score < 9 km score
          lastLocationLat: 30.06,
          lastLocationLng: 31.25,
          lastLocationUpdatedAt: now,
        },
      ],
      { dailyCap: 8, loadPenaltyKm: 3 },
      now,
      180,
    );

    expect(result?.suggestedTechnicianId).toBe('tech-far-free');
  });

  it('falls back to warehouse GPS when ping is missing', () => {
    const result = computeIntradaySuggestion(
      { id: 'tkt-1', gpsLat: 30.05, gpsLng: 31.24 },
      [
        {
          id: 'tech-no-ping',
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
      { dailyCap: 8, loadPenaltyKm: 3 },
      now,
      180,
    );

    expect(result?.suggestedTechnicianId).toBe('tech-no-ping');
    expect(result?.scoreDetails.warehouseFallback).toBe(true);
    expect(result?.scoreDetails.distanceKm).toBe(0);
  });

  it('tie-breaks equal composite score by fewest activeLoad then deterministic id', () => {
    // Both have score = 0 + 1*3 = 3 vs 3 + 0*3 = 3? Use exact 0 distance to make floating point exact:
    // tech-b: distance 0, activeLoad 1, loadPenaltyKm 0 -> score 0
    // tech-a: distance 0, activeLoad 0, loadPenaltyKm 0 -> score 0 (wins on fewest activeLoad)
    const loadTie = computeIntradaySuggestion(
      { id: 'tkt-1', gpsLat: 30.05, gpsLng: 31.24 },
      [
        {
          id: 'tech-b',
          warehouseId: 'wh-1',
          warehouseLat: 30.05,
          warehouseLng: 31.24,
          monthlyCompletedInstalls: 0,
          activeTicketsCount: 1,
          lastLocationLat: 30.05,
          lastLocationLng: 31.24,
          lastLocationUpdatedAt: now,
        },
        {
          id: 'tech-a',
          warehouseId: 'wh-1',
          warehouseLat: 30.05,
          warehouseLng: 31.24,
          monthlyCompletedInstalls: 0,
          activeTicketsCount: 0,
          lastLocationLat: 30.05,
          lastLocationLng: 31.24,
          lastLocationUpdatedAt: now,
        },
      ],
      { dailyCap: 8, loadPenaltyKm: 0 },
      now,
      180,
    );
    expect(loadTie?.suggestedTechnicianId).toBe('tech-a');

    // Equal score and equal activeLoad -> deterministic id.localeCompare ('tech-alpha' < 'tech-zeta')
    const idTie = computeIntradaySuggestion(
      { id: 'tkt-1', gpsLat: 30.05, gpsLng: 31.24 },
      [
        {
          id: 'tech-zeta',
          warehouseId: 'wh-1',
          warehouseLat: 30.05,
          warehouseLng: 31.24,
          monthlyCompletedInstalls: 0,
          activeTicketsCount: 1,
          lastLocationLat: 30.05,
          lastLocationLng: 31.24,
          lastLocationUpdatedAt: now,
        },
        {
          id: 'tech-alpha',
          warehouseId: 'wh-1',
          warehouseLat: 30.05,
          warehouseLng: 31.24,
          monthlyCompletedInstalls: 0,
          activeTicketsCount: 1,
          lastLocationLat: 30.05,
          lastLocationLng: 31.24,
          lastLocationUpdatedAt: now,
        },
      ],
      { dailyCap: 8, loadPenaltyKm: 3 },
      now,
      180,
    );
    expect(idTie?.suggestedTechnicianId).toBe('tech-alpha');
  });

  it('returns null when customer lacks GPS or all candidates are at dailyCap', () => {
    expect(
      computeIntradaySuggestion(
        { id: 'tkt-1', gpsLat: null, gpsLng: null },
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
        { dailyCap: 8, loadPenaltyKm: 3 },
        now,
        180,
      ),
    ).toBeNull();

    expect(
      computeIntradaySuggestion(
        { id: 'tkt-1', gpsLat: 30.05, gpsLng: 31.24 },
        [
          {
            id: 'tech-full',
            warehouseId: 'wh-1',
            warehouseLat: 30.05,
            warehouseLng: 31.24,
            monthlyCompletedInstalls: 0,
            activeTicketsCount: 8,
            lastLocationLat: null,
            lastLocationLng: null,
            lastLocationUpdatedAt: null,
          },
        ],
        { dailyCap: 8, loadPenaltyKm: 3 },
        now,
        180,
      ),
    ).toBeNull();
  });
});
