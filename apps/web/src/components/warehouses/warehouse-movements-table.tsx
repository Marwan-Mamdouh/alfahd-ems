"use client";

import { useMemo } from "react";
import { ArrowDownToLine, ArrowUpFromLine, RotateCcw } from "lucide-react";

import { DataTable } from "@/components/shared/data-table/data-table";
import type { ColumnDef } from "@/components/shared/data-table/types";

import type { WarehouseMovementRow } from "./types";

interface WarehouseMovementsTableProps {
  movements: WarehouseMovementRow[];
  isLoading?: boolean;
  error?: Error | null;
  onRetry?: () => void;
}

const MOVEMENT_CONFIG: Record<
  string,
  {
    label: string;
    icon: typeof ArrowDownToLine;
    className: string;
  }
> = {
  INBOUND: {
    label: "وارد",
    icon: ArrowDownToLine,
    className:
      "border-teal-200 bg-teal-50 text-teal-700 dark:border-teal-900 dark:bg-teal-950/40 dark:text-teal-300",
  },
  INBOUND_SUPPLIER: {
    label: "وارد مورد",
    icon: ArrowDownToLine,
    className:
      "border-teal-200 bg-teal-50 text-teal-700 dark:border-teal-900 dark:bg-teal-950/40 dark:text-teal-300",
  },
  OUTBOUND: {
    label: "صادر",
    icon: ArrowUpFromLine,
    className:
      "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300",
  },
  OUTBOUND_TECHNICIAN: {
    label: "صادر فني",
    icon: ArrowUpFromLine,
    className:
      "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300",
  },
  RETURN: {
    label: "مرتجع",
    icon: RotateCcw,
    className:
      "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-300",
  },
  RETURN_TECHNICIAN: {
    label: "مرتجع فني",
    icon: RotateCcw,
    className:
      "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-300",
  },
  TRANSFER_WAREHOUSE: {
    label: "تحويل مخزن",
    icon: ArrowDownToLine,
    className:
      "border-purple-200 bg-purple-50 text-purple-700 dark:border-purple-900 dark:bg-purple-950/40 dark:text-purple-300",
  },
  ADJUSTMENT: {
    label: "تسوية رصيد",
    icon: RotateCcw,
    className:
      "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300",
  },
};

const DEFAULT_MOVEMENT_CONFIG = {
  label: "حركة مخزون",
  icon: ArrowDownToLine,
  className:
    "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300",
};

function formatDateTime(value: string): string {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return new Intl.DateTimeFormat("ar-EG", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "Africa/Cairo",
  }).format(date);
}

export function WarehouseMovementsTable({
  movements,
  isLoading = false,
  error,
  onRetry,
}: WarehouseMovementsTableProps) {
  const columns = useMemo<ColumnDef<WarehouseMovementRow>[]>(
    () => [
      {
        key: "itemName",
        header: "الصنف",
        render: (row) => <span className="font-semibold text-foreground">{row.itemName}</span>,
      },
      {
        key: "type",
        header: "نوع الحركة",
        render: (row) => {
          const config = MOVEMENT_CONFIG[row.type] ?? DEFAULT_MOVEMENT_CONFIG;
          const Icon = config.icon;

          return (
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${config.className}`}
            >
              <Icon className="h-3.5 w-3.5" />
              {config.label}
            </span>
          );
        },
      },
      {
        key: "quantity",
        header: "الكمية",
        render: (row) => (
          <span className="font-semibold" dir="ltr">
            {row.quantity.toLocaleString("ar-EG")}
          </span>
        ),
      },
      {
        key: "performedBy",
        header: "المسؤول",
        hideOnMobile: true,
        render: (row) => row.performedBy?.trim() || "الاسم غير متاح",
      },
      {
        key: "createdAt",
        header: "التاريخ والوقت",
        render: (row) => formatDateTime(row.createdAt),
      },
    ],
    []
  );

  return (
    <DataTable
      columns={columns}
      data={movements}
      isLoading={isLoading}
      error={error}
      onRetry={onRetry}
      getRowKey={(row) => row.id}
      emptyTitle="لا توجد حركات مخزون"
      emptyDescription="لم يتم تسجيل أي حركات وارد أو صادر أو مرتجعات لهذا المخزن."
    />
  );
}
