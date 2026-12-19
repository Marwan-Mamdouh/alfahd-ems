import type {
  AssignmentSuggestionScoreDetailsDto,
  TechnicianBatchSnapshotDto,
  TicketPriority,
  TicketType,
} from '@alfahd/types';
import { haversineDistanceMeters } from '../../common/utils/geo.utils.js';

export interface MorningBatchTicketInput {
  id: string;
  type: TicketType;
  priority: TicketPriority;
  createdAt: Date;
  gpsLat: number | null;
  gpsLng: number | null;
}

export interface MorningBatchTechnicianInput {
  id: string;
  warehouseId: string | null;
  warehouseLat: number | null;
  warehouseLng: number | null;
  monthlyCompletedInstalls: number;
  activeTicketsCount: number;
}

export interface ProposedSuggestionInput {
  ticketId: string;
  suggestedTechnicianId: string;
  scoreDetails: AssignmentSuggestionScoreDetailsDto;
}

export interface MorningBatchOutput {
  suggestions: ProposedSuggestionInput[];
  unplacedTicketIds: string[];
  technicianSnapshots: Record<string, TechnicianBatchSnapshotDto>;
}

const PRIORITY_RANK: Record<TicketPriority, number> = {
  URGENT: 0,
  HIGH: 1,
  MEDIUM: 2,
  LOW: 3,
};

interface TechState {
  input: MorningBatchTechnicianInput;
  batchTotalCount: number;
  batchInstallCount: number;
  /** Running centroid points initialized with the assigned warehouse coordinates (when available). */
  clusterPoints: Array<{ lat: number; lng: number }>;
}

/** Computes the arithmetic mean centroid of all points, or `null` when empty. */
function computeCentroid(points: Array<{ lat: number; lng: number }>): {
  lat: number;
  lng: number;
} | null {
  if (points.length === 0) {
    return null;
  }
  const sum = points.reduce((acc, p) => ({ lat: acc.lat + p.lat, lng: acc.lng + p.lng }), {
    lat: 0,
    lng: 0,
  });
  return { lat: sum.lat / points.length, lng: sum.lng / points.length };
}

/**
 * Deterministic 4-rule morning batch suggestion engine:
 * 1. Morning eligibility: active tech under `dailyCap` (check-in NOT required).
 * 2. Monthly installation equity: for `INSTALLATION` tickets, minimize `monthlyCompletedInstalls + batchInstallCount`.
 * 3. Overall load balance: minimize `activeTicketsCount + batchTotalCount`.
 * 4. Proximity clustering: shortest Haversine distance (km) to the tech's running cluster centroid.
 */
export function computeMorningBatch(
  tickets: MorningBatchTicketInput[],
  technicians: MorningBatchTechnicianInput[],
  dailyCap: number,
): MorningBatchOutput {
  const technicianSnapshots: Record<string, TechnicianBatchSnapshotDto> = {};
  const states: TechState[] = technicians.map((tech) => {
    technicianSnapshots[tech.id] = {
      monthlyCompletedInstalls: tech.monthlyCompletedInstalls,
      activeLoadAtRun: tech.activeTicketsCount,
      warehouseId: tech.warehouseId,
    };

    const clusterPoints: Array<{ lat: number; lng: number }> = [];
    if (tech.warehouseLat !== null && tech.warehouseLng !== null) {
      clusterPoints.push({ lat: tech.warehouseLat, lng: tech.warehouseLng });
    }

    return {
      input: tech,
      batchTotalCount: 0,
      batchInstallCount: 0,
      clusterPoints,
    };
  });

  // Order: URGENT > HIGH > MEDIUM > LOW, then INSTALLATION first, then createdAt ASC.
  const orderedTickets = [...tickets].sort((a, b) => {
    const pDiff = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
    if (pDiff !== 0) return pDiff;

    const aIsInstall = a.type === 'INSTALLATION' ? 0 : 1;
    const bIsInstall = b.type === 'INSTALLATION' ? 0 : 1;
    if (aIsInstall !== bIsInstall) return aIsInstall - bIsInstall;

    return a.createdAt.getTime() - b.createdAt.getTime();
  });

  const suggestions: ProposedSuggestionInput[] = [];
  const unplacedTicketIds: string[] = [];

  for (const ticket of orderedTickets) {
    if (ticket.gpsLat === null || ticket.gpsLng === null) {
      unplacedTicketIds.push(ticket.id);
      continue;
    }

    // Rule 1: Eligible under dailyCap (morning batch does NOT require check-in).
    let candidates = states.filter(
      (s) => s.input.activeTicketsCount + s.batchTotalCount < dailyCap,
    );
    if (candidates.length === 0) {
      unplacedTicketIds.push(ticket.id);
      continue;
    }

    // Rule 2: Monthly installation equity (INSTALLATION tickets only).
    if (ticket.type === 'INSTALLATION') {
      const minInstalls = Math.min(
        ...candidates.map((s) => s.input.monthlyCompletedInstalls + s.batchInstallCount),
      );
      candidates = candidates.filter(
        (s) => s.input.monthlyCompletedInstalls + s.batchInstallCount === minInstalls,
      );
    }

    // Rule 3: Overall load balance.
    const minLoad = Math.min(
      ...candidates.map((s) => s.input.activeTicketsCount + s.batchTotalCount),
    );
    candidates = candidates.filter(
      (s) => s.input.activeTicketsCount + s.batchTotalCount === minLoad,
    );

    // Rule 4: Proximity clustering via running centroid Haversine distance (km).
    const scored = candidates.map((s) => {
      const centroid = computeCentroid(s.clusterPoints);
      const distanceKm = centroid
        ? haversineDistanceMeters(centroid.lat, centroid.lng, ticket.gpsLat!, ticket.gpsLng!) / 1000
        : null;
      return { state: s, distanceKm };
    });

    scored.sort((a, b) => {
      const distA = a.distanceKm ?? Number.POSITIVE_INFINITY;
      const distB = b.distanceKm ?? Number.POSITIVE_INFINITY;
      if (distA !== distB) return distA - distB;
      return a.state.input.id.localeCompare(b.state.input.id);
    });

    const winner = scored[0];
    const monthlyInstalls =
      winner.state.input.monthlyCompletedInstalls + winner.state.batchInstallCount;
    const activeLoad = winner.state.input.activeTicketsCount + winner.state.batchTotalCount;

    winner.state.batchTotalCount += 1;
    if (ticket.type === 'INSTALLATION') {
      winner.state.batchInstallCount += 1;
    }
    winner.state.clusterPoints.push({ lat: ticket.gpsLat, lng: ticket.gpsLng });

    suggestions.push({
      ticketId: ticket.id,
      suggestedTechnicianId: winner.state.input.id,
      scoreDetails: {
        rule: ticket.type === 'INSTALLATION' ? 'EQUITY_LOAD_PROXIMITY' : 'LOAD_PROXIMITY',
        monthlyInstalls,
        activeLoad,
        distanceKm: winner.distanceKm !== null ? Number(winner.distanceKm.toFixed(3)) : null,
        warehouseFallback: winner.state.clusterPoints.length > 1,
      },
    });
  }

  return { suggestions, unplacedTicketIds, technicianSnapshots };
}
