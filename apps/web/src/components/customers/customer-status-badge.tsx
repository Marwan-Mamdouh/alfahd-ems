"use client";

import { CheckCircle2, PauseCircle, XCircle } from "lucide-react";
import { CustomerStatus } from "@alfahd/types";
import { StatusBadge, type StatusBadgeConfig } from "@/components/shared/status-badge";

export const CUSTOMER_STATUS_CONFIG: Record<CustomerStatus, StatusBadgeConfig> = {
  [CustomerStatus.ACTIVE]: {
    label: "نشط",
    className:
      "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300",
    icon: CheckCircle2,
  },
  [CustomerStatus.SUSPENDED]: {
    label: "موقوف مؤقتاً",
    className:
      "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300",
    icon: PauseCircle,
  },
  [CustomerStatus.INACTIVE]: {
    label: "غير نشط",
    className:
      "border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300",
    icon: XCircle,
  },
};

export function customerStatusLabel(status: CustomerStatus): string {
  return CUSTOMER_STATUS_CONFIG[status]?.label ?? status;
}

export function CustomerStatusBadge({
  status,
  className,
}: {
  status: CustomerStatus;
  className?: string;
}) {
  const config = CUSTOMER_STATUS_CONFIG[status];
  if (!config) return null;
  return (
    <StatusBadge
      config={config}
      className={className}
      data-testid={`customer-status-${status.toLowerCase()}`}
    />
  );
}
