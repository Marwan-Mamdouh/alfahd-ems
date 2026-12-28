import type {
  AssignmentSuggestionScoreDetailsDto,
  TechnicianBatchSnapshotDto,
  TicketPriority,
  TicketType,
} from '@alfahd/types';
import { haversineDistanceMeters } from '../../common/utils/geo.utils.js';

export interface RedistributionTicketInput {
  id: string;
  type: TicketType;
  priority: TicketPriority;
  createdAt: Date;
  gpsLat: number | null;
  gpsLng: number | null;
}

export interface RedistributionCandidateInput {
  id: string;
  warehouseId: string | null;
  warehouseLat: number | null;
  warehouseLng: number | null;
  monthlyCompletedInstalls: number;
  activeTicketsCount: number;
  lastLocationLat: number | null;
  lastLocationLng: number | null;
  lastLocationUpdatedAt: Date | null;
}

export interface RedistributionSettingsInput {
  dailyCap: number;
  loadPenaltyKm: number;
}

export interface RedistributionSuggestionProposal {
  ticketId: string;
  suggestedTechnicianId: string;
  scoreDetails: AssignmentSuggestionScoreDetailsDto;
}

export interface RedistributionBatchOutput {
  suggestions: RedistributionSuggestionProposal[];
  unplacedTicketIds: string[];
  technicianSnapshots: Record<string, TechnicianBatchSnapshotDto>;
}

const PRIORITY_RANK: Record<TicketPriority, number> = {
  URGENT: 0,
  HIGH: 1,
  MEDIUM: 2,
  LOW: 3,
};

interface CandidateState {
  input: RedistributionCandidateInput & {
    warehouseId: string;
    warehouseLat: number;
    warehouseLng: number;
  };
  batchTotalCount: number;
  batchInstallCount: number;
  originLat: number;
  originLng: number;
  warehouseFallback: boolean;
}

function totalLoad(s: CandidateState): number {
  return s.input.activeTicketsCount + s.batchTotalCount;
}

function totalInstalls(s: CandidateState): number {
  return s.input.monthlyCompletedInstalls + s.batchInstallCount;
}

/**
 * Deterministic bulk technician redistribution engine:
 * - Only considers checked-in eligible technicians (pre-filtered by caller) with valid warehouse GPS under `dailyCap`.
 * - For `INSTALLATION` tickets, prefers lowest monthly completed installs (installation equity).
 * - Scores remaining candidates by `distanceKm + activeLoad * loadPenaltyKm`, using a fresh live ping
 *   within `gpsOfflineThresholdSec` or falling back to assigned warehouse GPS (`warehouseFallback = true`).
 */
export function computeRedistributionBatch(
  tickets: RedistributionTicketInput[],
  candidates: RedistributionCandidateInput[],
  settings: RedistributionSettingsInput,
  now: Date,
  gpsOfflineThresholdSec: number,
): RedistributionBatchOutput {
  const thresholdMs = gpsOfflineThresholdSec * 1000;
  const technicianSnapshots: Record<string, TechnicianBatchSnapshotDto> = {};
  const states: CandidateState[] = [];

  for (const candidate of candidates) {
    if (
      candidate.warehouseId === null ||
      candidate.warehouseLat === null ||
      candidate.warehouseLng === null
    ) {
      continue;
    }

    const hasFreshPing =
      candidate.lastLocationLat !== null &&
      candidate.lastLocationLng !== null &&
      candidate.lastLocationUpdatedAt !== null &&
      now.getTime() - candidate.lastLocationUpdatedAt.getTime() <= thresholdMs;

    technicianSnapshots[candidate.id] = {
      monthlyCompletedInstalls: candidate.monthlyCompletedInstalls,
      activeLoadAtRun: candidate.activeTicketsCount,
      warehouseId: candidate.warehouseId,
    };

    states.push({
      input: {
        ...candidate,
        warehouseId: candidate.warehouseId,
        warehouseLat: candidate.warehouseLat,
        warehouseLng: candidate.warehouseLng,
      },
      batchTotalCount: 0,
      batchInstallCount: 0,
      originLat: hasFreshPing ? candidate.lastLocationLat! : candidate.warehouseLat,
      originLng: hasFreshPing ? candidate.lastLocationLng! : candidate.warehouseLng,
      warehouseFallback: !hasFreshPing,
    });
  }

  const orderedTickets = [...tickets].sort((a, b) => {
    const pDiff = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
    if (pDiff !== 0) return pDiff;

    const aIsInstall = a.type === 'INSTALLATION' ? 0 : 1;
    const bIsInstall = b.type === 'INSTALLATION' ? 0 : 1;
    if (aIsInstall !== bIsInstall) return aIsInstall - bIsInstall;

    const timeDiff = a.createdAt.getTime() - b.createdAt.getTime();
    if (timeDiff !== 0) return timeDiff;

    return a.id.localeCompare(b.id);
  });

  const suggestions: RedistributionSuggestionProposal[] = [];
  const unplacedTicketIds: string[] = [];

  for (const ticket of orderedTickets) {
    if (ticket.gpsLat === null || ticket.gpsLng === null) {
      unplacedTicketIds.push(ticket.id);
      continue;
    }

    let eligible = states.filter((s) => totalLoad(s) < settings.dailyCap);
    if (eligible.length === 0) {
      unplacedTicketIds.push(ticket.id);
      continue;
    }

    if (ticket.type === 'INSTALLATION') {
      const minInstalls = Math.min(...eligible.map(totalInstalls));
      eligible = eligible.filter((s) => totalInstalls(s) === minInstalls);
    }

    const scored = eligible.map((s) => {
      const distanceKm =
        haversineDistanceMeters(s.originLat, s.originLng, ticket.gpsLat!, ticket.gpsLng!) / 1000;
      const activeLoad = totalLoad(s);
      const score = distanceKm + activeLoad * settings.loadPenaltyKm;
      return { state: s, distanceKm, activeLoad, score };
    });

    scored.sort((a, b) => {
      if (a.score !== b.score) return a.score - b.score;
      if (a.activeLoad !== b.activeLoad) return a.activeLoad - b.activeLoad;
      return a.state.input.id.localeCompare(b.state.input.id);
    });

    const winner = scored[0];
    const monthlyInstalls = totalInstalls(winner.state);

    winner.state.batchTotalCount += 1;
    if (ticket.type === 'INSTALLATION') {
      winner.state.batchInstallCount += 1;
    }

    suggestions.push({
      ticketId: ticket.id,
      suggestedTechnicianId: winner.state.input.id,
      scoreDetails: {
        rule:
          ticket.type === 'INSTALLATION' ? 'REDISTRIBUTION_EQUITY_SCORE' : 'REDISTRIBUTION_SCORE',
        monthlyInstalls,
        activeLoad: winner.activeLoad,
        distanceKm: Number(winner.distanceKm.toFixed(3)),
        warehouseFallback: winner.state.warehouseFallback,
      },
    });
  }

  return { suggestions, unplacedTicketIds, technicianSnapshots };
}
