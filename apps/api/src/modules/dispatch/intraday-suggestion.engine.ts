import type {
  AssignmentSuggestionScoreDetailsDto,
  TechnicianBatchSnapshotDto,
} from '@alfahd/types';
import { isWithinWorkHours } from '../../common/services/clock.service.js';
import { haversineDistanceMeters } from '../../common/utils/geo.utils.js';
import { resolveCandidateOrigin, type CheckedInCandidateInput } from './candidate-origin.js';

export { isWithinWorkHours };

export interface IntradayTicketInput {
  id: string;
  gpsLat: number | null;
  gpsLng: number | null;
}

export type IntradayCandidateInput = CheckedInCandidateInput;

export interface IntradaySettingsInput {
  dailyCap: number;
  loadPenaltyKm: number;
}

export interface IntradaySuggestionOutput {
  suggestedTechnicianId: string;
  scoreDetails: AssignmentSuggestionScoreDetailsDto;
  technicianSnapshots: Record<string, TechnicianBatchSnapshotDto>;
}

/**
 * Computes the single best checked-in eligible technician for a newly created `PENDING` ticket:
 * - Score = `distanceKm + activeLoad * loadPenaltyKm` (lowest wins).
 * - Uses latest `technician_locations` ping when within `gpsOfflineThresholdSec` (default 180s),
 *   otherwise falls back to `assignedWarehouse` GPS (`warehouseFallback = true`).
 * - Tie-breaks by fewest `activeLoad`, then deterministic `id.localeCompare`.
 */
export function computeIntradaySuggestion(
  ticket: IntradayTicketInput,
  candidates: IntradayCandidateInput[],
  settings: IntradaySettingsInput,
  now: Date,
  gpsOfflineThresholdSec = 180,
): IntradaySuggestionOutput | null {
  if (ticket.gpsLat === null || ticket.gpsLng === null) {
    return null;
  }

  const thresholdMs = gpsOfflineThresholdSec * 1000;
  const technicianSnapshots: Record<string, TechnicianBatchSnapshotDto> = {};
  const scored: Array<{
    id: string;
    monthlyInstalls: number;
    activeLoad: number;
    distanceKm: number;
    score: number;
    warehouseFallback: boolean;
  }> = [];

  for (const candidate of candidates) {
    if (
      candidate.warehouseId === null ||
      candidate.warehouseLat === null ||
      candidate.warehouseLng === null
    ) {
      continue;
    }

    technicianSnapshots[candidate.id] = {
      monthlyCompletedInstalls: candidate.monthlyCompletedInstalls,
      activeLoadAtRun: candidate.activeTicketsCount,
      warehouseId: candidate.warehouseId,
    };

    if (candidate.activeTicketsCount >= settings.dailyCap) {
      continue;
    }

    const { originLat, originLng, warehouseFallback } = resolveCandidateOrigin(
      {
        ...candidate,
        warehouseLat: candidate.warehouseLat,
        warehouseLng: candidate.warehouseLng,
      },
      now,
      thresholdMs,
    );
    const distanceKm =
      haversineDistanceMeters(originLat, originLng, ticket.gpsLat, ticket.gpsLng) / 1000;
    const score = distanceKm + candidate.activeTicketsCount * settings.loadPenaltyKm;

    scored.push({
      id: candidate.id,
      monthlyInstalls: candidate.monthlyCompletedInstalls,
      activeLoad: candidate.activeTicketsCount,
      distanceKm,
      score,
      warehouseFallback,
    });
  }

  if (scored.length === 0) {
    return null;
  }

  scored.sort((a, b) => {
    if (a.score !== b.score) return a.score - b.score;
    if (a.activeLoad !== b.activeLoad) return a.activeLoad - b.activeLoad;
    return a.id.localeCompare(b.id);
  });

  const winner = scored[0];
  return {
    suggestedTechnicianId: winner.id,
    scoreDetails: {
      rule: 'INTRADAY_PROXIMITY_LOAD',
      monthlyInstalls: winner.monthlyInstalls,
      activeLoad: winner.activeLoad,
      distanceKm: Number(winner.distanceKm.toFixed(3)),
      warehouseFallback: winner.warehouseFallback,
    },
    technicianSnapshots,
  };
}
