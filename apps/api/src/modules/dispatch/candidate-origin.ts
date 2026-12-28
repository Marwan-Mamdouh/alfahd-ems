export interface CheckedInCandidateInput {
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

export interface CandidateOrigin {
  originLat: number;
  originLng: number;
  warehouseFallback: boolean;
}

/**
 * Resolves a candidate technician's origin coordinates: uses the latest live ping when
 * `updatedAt` is within `thresholdMs` of `now`, otherwise falls back to assigned warehouse GPS.
 */
export function resolveCandidateOrigin(
  candidate: CheckedInCandidateInput & {
    warehouseLat: number;
    warehouseLng: number;
  },
  now: Date,
  thresholdMs: number,
): CandidateOrigin {
  const hasFreshPing =
    candidate.lastLocationLat !== null &&
    candidate.lastLocationLng !== null &&
    candidate.lastLocationUpdatedAt !== null &&
    now.getTime() - candidate.lastLocationUpdatedAt.getTime() <= thresholdMs;

  if (hasFreshPing) {
    return {
      originLat: candidate.lastLocationLat!,
      originLng: candidate.lastLocationLng!,
      warehouseFallback: false,
    };
  }

  return {
    originLat: candidate.warehouseLat,
    originLng: candidate.warehouseLng,
    warehouseFallback: true,
  };
}
