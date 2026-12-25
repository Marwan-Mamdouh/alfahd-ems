import { formatTicketDate } from "@/components/tickets/ticket-badges";
import type { TicketRoutePointDto } from "@/phase3-proposal/contracts";

const NO_UPDATE_LABEL = "لم يُسجّل تحديث";

/**
 * Validates WGS-84 GPS coordinates and returns `[lat, lng]` or `null`
 * so callers can narrow coordinates without unsafe type casts.
 */
export function getValidCoordinates(
  lat: number | null | undefined,
  lng: number | null | undefined
): [number, number] | null {
  if (
    typeof lat !== "number" ||
    typeof lng !== "number" ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return null;
  }
  return [lat, lng];
}

/** Returns true when both latitude and longitude are finite WGS-84 numbers. */
export function hasValidCoordinates(
  lat: number | null | undefined,
  lng: number | null | undefined
): boolean {
  return getValidCoordinates(lat, lng) !== null;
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

/**
 * Formats a tracking timestamp in Arabic, falling back to `"لم يُسجّل تحديث"`
 * when the timestamp is missing or invalid.
 */
export function formatTrackingTimestamp(value: string | null | undefined): string {
  if (!value) return NO_UPDATE_LABEL;
  const formatted = formatTicketDate(value);
  return formatted === "—" ? NO_UPDATE_LABEL : formatted;
}
