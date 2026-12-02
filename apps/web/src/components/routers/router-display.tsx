"use client";

import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  UserRound,
  Wrench,
} from "lucide-react";
import type {
  RouterHolderType,
  RouterPhysicalCondition,
  RouterStatus,
} from "@alfahd/types";

export const ROUTER_STATUS_CONFIG: Record<
  RouterStatus,
  { label: string; className: string }
> = {
  AVAILABLE: {
    label: "متاح بالمخزن",
    className:
      "border-teal-200 bg-teal-50 text-teal-700 dark:border-teal-900 dark:bg-teal-950/40 dark:text-teal-300",
  },
  ASSIGNED_TO_TECHNICIAN: {
    label: "بعهدة الفني",
    className:
      "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-300",
  },
  INSTALLED_AT_CUSTOMER: {
    label: "مركب لدى عميل",
    className:
      "border-purple-200 bg-purple-50 text-purple-700 dark:border-purple-900 dark:bg-purple-950/40 dark:text-purple-300",
  },
  RETURNED: {
    label: "مرتجع للمخزن",
    className:
      "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300",
  },
  DAMAGED: {
    label: "تالف",
    className:
      "border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300",
  },
  UNDER_REPAIR: {
    label: "قيد الصيانة",
    className:
      "border-orange-200 bg-orange-50 text-orange-700 dark:border-orange-900 dark:bg-orange-950/40 dark:text-orange-300",
  },
  LOST: {
    label: "مفقود",
    className:
      "border-rose-300 bg-rose-100 text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300",
  },
  DECOMMISSIONED: {
    label: "مكهن / خارج الخدمة",
    className:
      "border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300",
  },
};

export const ROUTER_CONDITION_CONFIG: Record<
  RouterPhysicalCondition,
  { label: string; auditLabel: string; icon: typeof CheckCircle2; className: string }
> = {
  SERVICEABLE: {
    label: "سليم",
    auditLabel: "سليم (صالح)",
    icon: CheckCircle2,
    className:
      "text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 border-teal-200",
  },
  DAMAGED: {
    label: "تالف",
    auditLabel: "تالف",
    icon: AlertTriangle,
    className:
      "text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border-red-200",
  },
  UNDER_REPAIR: {
    label: "قيد الإصلاح",
    auditLabel: "قيد الصيانة",
    icon: Wrench,
    className:
      "text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border-amber-200",
  },
};

export function isTerminalRouterStatus(status: RouterStatus): boolean {
  return status === "LOST" || status === "DECOMMISSIONED";
}

export function isRouterEligibleForAssignment(router: {
  status: RouterStatus;
  physicalCondition: RouterPhysicalCondition;
  warehouseId: string | null;
}): boolean {
  return (
    router.status === "AVAILABLE" &&
    router.physicalCondition === "SERVICEABLE" &&
    Boolean(router.warehouseId)
  );
}

export function formatRouterDate(
  isoString?: string | null,
  options: { includeTime?: boolean; month?: "short" | "long" } = {}
): string {
  if (!isoString) return "—";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "—";

  const { includeTime = false, month = "short" } = options;

  return new Intl.DateTimeFormat("ar-EG", {
    year: "numeric",
    month,
    day: "numeric",
    ...(includeTime ? { hour: "2-digit", minute: "2-digit" } : {}),
    timeZone: "Africa/Cairo",
  }).format(date);
}

export function formatRouterLocation({
  warehouseName,
  warehouseId,
  externalLocation,
  fallback = "غير محدد",
}: {
  warehouseName?: string | null;
  warehouseId?: string | null;
  externalLocation?: string | null;
  fallback?: string;
}): string {
  if (externalLocation) {
    return `موقع خارجي: ${externalLocation}`;
  }
  if (warehouseName) {
    return warehouseName;
  }
  if (warehouseId) {
    return `مخزن (${warehouseId})`;
  }
  return fallback;
}

export function RouterCustodyDisplay({
  holderType,
  holderId,
  holderName,
  warehouseName,
  warehouseId,
}: {
  holderType?: RouterHolderType | null;
  holderId?: string | null;
  holderName?: string | null;
  warehouseName?: string | null;
  warehouseId?: string | null;
}) {
  if (!holderType) {
    return <span className="text-xs font-normal text-muted-foreground">بدون عهدة</span>;
  }

  if (holderType === "WAREHOUSE") {
    const label = warehouseName ?? holderName ?? (warehouseId ? warehouseId : holderId);
    return (
      <span className="inline-flex items-center gap-1.5 break-all text-xs text-muted-foreground">
        <Building2 className="h-3.5 w-3.5 shrink-0 text-teal-600" aria-hidden="true" />
        <span>{label ? `عهدة المخزن (${label})` : "عهدة المخزن"}</span>
      </span>
    );
  }

  if (holderType === "TECHNICIAN") {
    return (
      <span className="inline-flex items-center gap-1.5 break-all text-xs font-medium text-blue-700 dark:text-blue-300">
        <UserRound className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{holderName || (holderId ? `فني (${holderId})` : "عهدة فني")}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 break-all text-xs text-purple-700 dark:text-purple-300">
      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>
        {holderName
          ? `مركب لدى عميل (${holderName})`
          : holderId
          ? `مركب لدى عميل (${holderId})`
          : "مركب لدى عميل"}
      </span>
    </span>
  );
}
