"use client";

import { useMemo } from "react";
import { Pencil, History, ShieldX } from "lucide-react";
import type { AttendanceStatus, Department } from "@alfahd/types";
import { departmentLabel } from "@/core/auth/employee-labels";
import { DataTable } from "@/components/shared/data-table/data-table";
import type { ColumnDef } from "@/components/shared/data-table/types";
import { Button } from "@/components/ui/button";
import { AttendanceStatusBadge } from "./attendance-status-badge";

/**
 * Display row model supporting both canonical `AttendanceListItemDto` fields
 * and legacy preview row fields (`employee-preview` / `attendance-preview`).
 */
export interface AttendanceRow {
  id: string;
  userId?: string;
  employeeId: string;
  employeeName: string;
  department: string | null;

  // Date format: YYYY-MM-DD
  workDate?: string;
  date: string;

  // ISO date-time values, or null if unavailable.
  checkInAt?: string;
  checkIn: string | null;
  checkOutAt?: string | null;
  checkOut: string | null;

  checkInDistanceM?: number;
  hoursWorked?: number | null;

  // Calculated working time, in minutes.
  workingMinutes: number | null;

  status: AttendanceStatus;
  overrideReason?: string | null;
  overriddenBy?: string | null;
  overriddenAt?: string | null;
}

interface AttendanceTableProps {
  records: AttendanceRow[];
  isLoading?: boolean;
  error?: Error | null;
  isForbidden?: boolean;
  forbiddenMessage?: string;
  onRetry?: () => void;
  onRecordClick?: (record: AttendanceRow) => void;
  canOverride?: boolean;
  onOverrideClick?: (record: AttendanceRow) => void;
  onHistoryClick?: (record: AttendanceRow) => void;
}

export function formatDate(value: string): string {
  if (!value) return "—";

  const dateStr = value.includes("T") ? value : `${value}T12:00:00Z`;
  const date = new Date(dateStr);

  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return new Intl.DateTimeFormat("ar-EG", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "Africa/Cairo",
  }).format(date);
}

export function formatTime(value: string | null): string {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return new Intl.DateTimeFormat("ar-EG", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "Africa/Cairo",
  }).format(date);
}

export function formatWorkingHours(row: AttendanceRow): string {
  const minutes =
    row.hoursWorked !== undefined && row.hoursWorked !== null
      ? Math.round(row.hoursWorked * 60)
      : row.workingMinutes;

  if (minutes === null || !Number.isFinite(minutes) || minutes < 0) {
    return "—";
  }

  const hours = Math.floor(minutes / 60);
  const remainingMinutes = Math.floor(minutes % 60);

  return `${hours} س ${remainingMinutes} د`;
}

function formatDepartment(dept: string | null): string {
  if (!dept) return "—";
  const mapped = departmentLabel(dept as Department);
  return mapped !== "—" ? mapped : dept;
}

export function AttendanceTable({
  records,
  isLoading = false,
  error,
  isForbidden = false,
  forbiddenMessage,
  onRetry,
  onRecordClick,
  canOverride = false,
  onOverrideClick,
  onHistoryClick,
}: AttendanceTableProps) {
  const showActions = Boolean((canOverride && onOverrideClick) || onHistoryClick);

  const columns = useMemo<ColumnDef<AttendanceRow>[]>(() => {
    const baseColumns: ColumnDef<AttendanceRow>[] = [
      {
        key: "employeeName",
        header: "الموظف",
        render: (row) => (
          <div className="space-y-1">
            <p className="font-semibold text-foreground">{row.employeeName}</p>
            <p className="text-xs text-muted-foreground">{formatDepartment(row.department)}</p>
          </div>
        ),
      },
      {
        key: "date",
        header: "التاريخ",
        render: (row) => formatDate(row.workDate ?? row.date),
      },
      {
        key: "checkIn",
        header: "الحضور",
        render: (row) => formatTime(row.checkInAt ?? row.checkIn),
      },
      {
        key: "checkOut",
        header: "الانصراف",
        render: (row) => formatTime(row.checkOutAt ?? row.checkOut),
      },
      {
        key: "workingMinutes",
        header: "ساعات العمل",
        hideOnMobile: true,
        render: (row) => formatWorkingHours(row),
      },
      {
        key: "status",
        header: "الحالة",
        render: (row) => (
          <div className="space-y-1">
            <AttendanceStatusBadge status={row.status} />
            {row.overrideReason && (
              <p
                className="max-w-[200px] truncate text-xs text-teal-700 dark:text-teal-300"
                title={row.overrideReason}
              >
                تعديل إداري: {row.overrideReason}
              </p>
            )}
          </div>
        ),
      },
    ];

    if (showActions) {
      baseColumns.push({
        key: "actions",
        header: "إجراءات",
        render: (row) => (
          <div className="flex items-center gap-1.5">
            {onHistoryClick && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={`سجل ${row.employeeName}`}
                onClick={(event) => {
                  event.stopPropagation();
                  onHistoryClick(row);
                }}
              >
                <History className="h-3.5 w-3.5" />
                السجل
              </Button>
            )}
            {canOverride && onOverrideClick && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label={`تعديل سجل ${row.employeeName}`}
                onClick={(event) => {
                  event.stopPropagation();
                  onOverrideClick(row);
                }}
              >
                <Pencil className="h-3.5 w-3.5" />
                تعديل إداري
              </Button>
            )}
          </div>
        ),
      });
    }

    return baseColumns;
  }, [canOverride, onHistoryClick, onOverrideClick, showActions]);

  if (isForbidden) {
    return (
      <div
        role="alert"
        dir="rtl"
        data-testid="attendance-forbidden-state"
        className="flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
      >
        <ShieldX className="h-5 w-5 shrink-0" />
        <span>{forbiddenMessage ?? "غير مصرح بعرض سجلات الحضور والانصراف."}</span>
      </div>
    );
  }

  return (
    <DataTable
      columns={columns}
      data={records}
      isLoading={isLoading}
      error={error}
      onRetry={onRetry}
      getRowKey={(record) => record.id}
      onRowClick={onRecordClick}
      emptyTitle="لا توجد سجلات حضور"
      emptyDescription="لا توجد سجلات حضور مطابقة للبيانات المطلوبة."
    />
  );
}
