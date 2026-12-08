"use client";

import { MapPinOff, Wifi, WifiOff } from "lucide-react";
import { StatusBadge, type StatusBadgeConfig } from "@/components/shared/status-badge";
import type { TrackingAvailabilityState } from "@/phase3-proposal/contracts";

export const TRACKING_AVAILABILITY_CONFIG: Record<TrackingAvailabilityState, StatusBadgeConfig> = {
  ONLINE: {
    label: "متصل الآن",
    className:
      "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300",
    icon: Wifi,
  },
  OFFLINE: {
    label: "غير متصل",
    className:
      "border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300",
    icon: WifiOff,
  },
  LOCATION_UNAVAILABLE: {
    label: "الموقع غير متاح",
    className:
      "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300",
    icon: MapPinOff,
  },
};

export function TrackingStatusBadge({ availability }: { availability: TrackingAvailabilityState }) {
  const config = TRACKING_AVAILABILITY_CONFIG[availability];
  if (!config) return null;
  return (
    <StatusBadge config={config} data-testid={`tracking-status-${availability.toLowerCase()}`} />
  );
}
