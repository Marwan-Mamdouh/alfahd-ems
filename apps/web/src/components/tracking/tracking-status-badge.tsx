"use client";

import { CheckCircle2, Clock, MapPinOff, Wifi, WifiOff } from "lucide-react";
import { StatusBadge, type StatusBadgeConfig } from "@/components/shared/status-badge";

const ONLINE_CONFIG: StatusBadgeConfig = {
  label: "متصل الآن",
  className:
    "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300",
  icon: Wifi,
};

const OFFLINE_CONFIG: StatusBadgeConfig = {
  label: "غير متصل",
  className:
    "border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300",
  icon: WifiOff,
};

const CHECKED_IN_CONFIG: StatusBadgeConfig = {
  label: "مسجل حضور",
  className:
    "border-teal-200 bg-teal-50 text-teal-800 dark:border-teal-800 dark:bg-teal-950/40 dark:text-teal-300",
  icon: CheckCircle2,
};

const NOT_CHECKED_IN_CONFIG: StatusBadgeConfig = {
  label: "غير مسجل حضور",
  className:
    "border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400",
  icon: Clock,
};

const LOCATION_UNAVAILABLE_CONFIG: StatusBadgeConfig = {
  label: "الموقع غير متاح",
  className:
    "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300",
  icon: MapPinOff,
};

export function TrackingConnectionBadge({ isOnline }: { isOnline: boolean }) {
  return (
    <StatusBadge
      config={isOnline ? ONLINE_CONFIG : OFFLINE_CONFIG}
      data-testid={isOnline ? "tracking-connection-online" : "tracking-connection-offline"}
    />
  );
}

export function TrackingAttendanceBadge({ isCheckedIn }: { isCheckedIn: boolean }) {
  return (
    <StatusBadge
      config={isCheckedIn ? CHECKED_IN_CONFIG : NOT_CHECKED_IN_CONFIG}
      data-testid={isCheckedIn ? "tracking-checkin-yes" : "tracking-checkin-no"}
    />
  );
}

export function TrackingLocationUnavailableBadge() {
  return (
    <StatusBadge config={LOCATION_UNAVAILABLE_CONFIG} data-testid="tracking-location-unavailable" />
  );
}
