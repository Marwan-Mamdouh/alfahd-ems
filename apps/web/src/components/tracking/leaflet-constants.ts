import type { TicketRoutePointDto } from "@/phase3-proposal/contracts";

export const OSM_TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
export const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

export const DEFAULT_MAP_CENTER: [number, number] = [30.0444, 31.2357];
export const DEFAULT_MAP_ZOOM = 11;

export function hasValidCoordinates(
  lat: number | null | undefined,
  lng: number | null | undefined
): boolean {
  return (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

/**
 * Filters invalid coordinates into a new array while preserving the exact
 * chronological/sequence ordering supplied by the backend (`GET /tracking/tickets/:id/route`).
 * Never mutates the caller's array or interpolates synthetic points.
 */
export function filterValidRoutePoints(
  points: readonly TicketRoutePointDto[]
): TicketRoutePointDto[] {
  return points.filter((pt) => hasValidCoordinates(pt.lat, pt.lng));
}
