"use client";

import { CheckCircle2, Clock, HelpCircle, LogOut, Plane, UserX } from "lucide-react";
import { UserStatus } from "@alfahd/types";
import { StatusBadge, type StatusBadgeConfig } from "@/components/shared/status-badge";
import type { TechnicianCheckInState } from "@/phase3-proposal/contracts";

export const TECHNICIAN_USER_STATUS_CONFIG: Record<UserStatus, StatusBadgeConfig> = {
  [UserStatus.ACTIVE]: {
    label: "نشط (متاح للتوزيع)",
    className:
      "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300",
    icon: CheckCircle2,
  },
  [UserStatus.ON_LEAVE]: {
    label: "في إجازة (مستبعد)",
    className:
      "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300",
    icon: Plane,
  },
  [UserStatus.INACTIVE]: {
    label: "غير نشط",
    className:
      "border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300",
    icon: UserX,
  },
};

export const TECHNICIAN_CHECKIN_CONFIG: Record<TechnicianCheckInState, StatusBadgeConfig> = {
  CHECKED_IN: {
    label: "سجّل حضور",
    className:
      "border-teal-200 bg-teal-50 text-teal-800 dark:border-teal-800 dark:bg-teal-950/40 dark:text-teal-300",
    icon: CheckCircle2,
  },
  CHECKED_OUT: {
    label: "انصرف",
    className:
      "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300",
    icon: LogOut,
  },
  NOT_CHECKED_IN: {
    label: "لم يسجل حضور",
    className:
      "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300",
    icon: Clock,
  },
  UNKNOWN: {
    label: "حالة الحضور غير متاحة",
    className:
      "border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400",
    icon: HelpCircle,
  },
};

export function TechnicianStatusBadge({ status }: { status: UserStatus }) {
  const config = TECHNICIAN_USER_STATUS_CONFIG[status];
  if (!config) return null;
  return <StatusBadge config={config} data-testid={`technician-status-${status.toLowerCase()}`} />;
}

export function TechnicianCheckInBadge({ state }: { state: TechnicianCheckInState }) {
  const config = TECHNICIAN_CHECKIN_CONFIG[state];
  if (!config) return null;
  return <StatusBadge config={config} data-testid={`technician-checkin-${state.toLowerCase()}`} />;
}
