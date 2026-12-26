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
  input: MorningBatchTechnicianInput & {
    warehouseId: string;
    warehouseLat: number;
    warehouseLng: number;
  };
  batchTotalCount: number;
  batchInstallCount: number;
  warehouseCoords: { lat: number; lng: number };
  /** Assigned tickets in this batch only (warehouse excluded after the 1st ticket). */
  assignedTicketPoints: Array<{ lat: number; lng: number }>;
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
 * 1. Nearest-warehouse-first scoping (with spillover) + active tech under `dailyCap` (check-in NOT required).
 * 2. Monthly installation equity: for `INSTALLATION` tickets, minimize `monthlyCompletedInstalls + batchInstallCount`.
 * 3. Overall load balance: minimize `activeTicketsCount + batchTotalCount`.
 * 4. Proximity clustering: shortest Haversine distance (km) to ticket-only centroid (or warehouse GPS for 1st ticket).
 */
export function computeMorningBatch(
  tickets: MorningBatchTicketInput[],
  technicians: MorningBatchTechnicianInput[],
  dailyCap: number,
): MorningBatchOutput {
  const technicianSnapshots: Record<string, TechnicianBatchSnapshotDto> = {};
  const states: TechState[] = [];

  for (const tech of technicians) {
    // Exclude technicians missing warehouse or warehouse GPS.
    if (tech.warehouseId === null || tech.warehouseLat === null || tech.warehouseLng === null) {
      continue;
    }

    technicianSnapshots[tech.id] = {
      monthlyCompletedInstalls: tech.monthlyCompletedInstalls,
      activeLoadAtRun: tech.activeTicketsCount,
      warehouseId: tech.warehouseId,
    };

    states.push({
      input: {
        ...tech,
        warehouseId: tech.warehouseId,
        warehouseLat: tech.warehouseLat,
        warehouseLng: tech.warehouseLng,
      },
      batchTotalCount: 0,
      batchInstallCount: 0,
      warehouseCoords: { lat: tech.warehouseLat, lng: tech.warehouseLng },
      assignedTicketPoints: [],
    });
  }

  // Order: URGENT > HIGH > MEDIUM > LOW, then INSTALLATION first, then createdAt ASC, then id ASC.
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

  const suggestions: ProposedSuggestionInput[] = [];
  const unplacedTicketIds: string[] = [];

  for (const ticket of orderedTickets) {
    if (ticket.gpsLat === null || ticket.gpsLng === null) {
      unplacedTicketIds.push(ticket.id);
      continue;
    }

    const eligible = states.filter(
      (s) => s.input.activeTicketsCount + s.batchTotalCount < dailyCap,
    );
    if (eligible.length === 0) {
      unplacedTicketIds.push(ticket.id);
      continue;
    }

    // Rule 1: Nearest-warehouse-first scoping with spillover to the next nearest warehouse.
    const warehouseDistances = new Map<string, number>();
    for (const s of eligible) {
      if (!warehouseDistances.has(s.input.warehouseId)) {
        warehouseDistances.set(
          s.input.warehouseId,
          haversineDistanceMeters(
            s.warehouseCoords.lat,
            s.warehouseCoords.lng,
            ticket.gpsLat,
            ticket.gpsLng,
          ),
        );
      }
    }
    const rankedWarehouses = [...warehouseDistances.entries()].sort((a, b) =>
      a[1] !== b[1] ? a[1] - b[1] : a[0].localeCompare(b[0]),
    );
    const nearestWarehouseId = rankedWarehouses[0][0];
    let candidates = eligible.filter((s) => s.input.warehouseId === nearestWarehouseId);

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

    // Rule 4: Proximity clustering via ticket-only centroid (warehouse GPS when 0 tickets assigned).
    const scored = candidates.map((s) => {
      const anchor =
        s.assignedTicketPoints.length > 0
          ? computeCentroid(s.assignedTicketPoints)!
          : s.warehouseCoords;
      const distanceKm =
        haversineDistanceMeters(anchor.lat, anchor.lng, ticket.gpsLat!, ticket.gpsLng!) / 1000;
      return { state: s, distanceKm };
    });

    scored.sort((a, b) => {
      if (a.distanceKm !== b.distanceKm) return a.distanceKm - b.distanceKm;
      return a.state.input.id.localeCompare(b.state.input.id);
    });

    const winner = scored[0];
    const monthlyInstalls =
      winner.state.input.monthlyCompletedInstalls + winner.state.batchInstallCount;
    const activeLoad = winner.state.input.activeTicketsCount + winner.state.batchTotalCount;
    // Compute before pushing so it accurately reflects whether the warehouse anchor was used.
    const warehouseFallback = winner.state.assignedTicketPoints.length === 0;

    winner.state.batchTotalCount += 1;
    if (ticket.type === 'INSTALLATION') {
      winner.state.batchInstallCount += 1;
    }
    winner.state.assignedTicketPoints.push({ lat: ticket.gpsLat, lng: ticket.gpsLng });

    suggestions.push({
      ticketId: ticket.id,
      suggestedTechnicianId: winner.state.input.id,
      scoreDetails: {
        rule: ticket.type === 'INSTALLATION' ? 'EQUITY_LOAD_PROXIMITY' : 'LOAD_PROXIMITY',
        monthlyInstalls,
        activeLoad,
        distanceKm: Number(winner.distanceKm.toFixed(3)),
        warehouseFallback,
      },
    });
  }

  return { suggestions, unplacedTicketIds, technicianSnapshots };
}
