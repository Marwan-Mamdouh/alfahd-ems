"use client";

import { useMemo, useState } from "react";
import { ArrowRight, CalendarDays, X } from "lucide-react";
import type { AttendanceStatus, Department } from "@alfahd/types";
import type { AttendanceListItemDto, OverrideAttendanceDto } from "@/core/api/types";
import { departmentLabel } from "@/core/auth/employee-labels";
import type {
  EmployeeAttendanceHistoryProps,
  Mutation,
} from "@/phase2-handoff/interfaces";
import { TablePagination } from "@/components/shared/data-table/pagination";
import { Button } from "@/components/ui/button";
import { mapAttendanceItemToTableRow } from "./attendance-adapters";
import { AttendanceOverrideDialog } from "./attendance-override-dialog";
import { AttendanceTable, type AttendanceRow } from "./attendance-table";

export interface LegacyEmployeeAttendanceHistoryProps {
  employeeId: string;
  records: AttendanceRow[];
  onBack: () => void;
  isLoading?: boolean;
  error?: Error | null;
  onRetry?: () => void;
}

export interface IntegratedEmployeeAttendanceHistoryProps
  extends EmployeeAttendanceHistoryProps {
  employeeName?: string;
  department?: Department | string | null;
  onBack?: () => void;
  isFetching?: boolean;
  onClearOverrideError?: () => void;
}

export type EmployeeAttendanceHistoryComponentProps =
  | LegacyEmployeeAttendanceHistoryProps
  | IntegratedEmployeeAttendanceHistoryProps;

function isContractMode(
  props: EmployeeAttendanceHistoryComponentProps
): props is IntegratedEmployeeAttendanceHistoryProps {
  return "data" in props;
}

const fieldClass =
  "h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function EmployeeAttendanceHistory(props: EmployeeAttendanceHistoryComponentProps) {
  if (isContractMode(props)) {
    return <IntegratedEmployeeHistory {...props} />;
  }
  return <LegacyEmployeeHistory {...props} />;
}

function IntegratedEmployeeHistory({
  data,
  filter,
  capabilities,
  override,
  onFilterChange,
  onPageChange,
  onOverride,
  employeeName,
  department,
  onBack,
  isFetching = false,
  onClearOverrideError,
}: IntegratedEmployeeAttendanceHistoryProps) {
  const [editingRecord, setEditingRecord] = useState<AttendanceListItemDto | null>(null);

  const pageData = data.kind === "ready" ? data.value : null;
  const rows = useMemo(
    () => (pageData ? pageData.page.items.map(mapAttendanceItemToTableRow) : []),
    [pageData]
  );

  const dtoById = useMemo(() => {
    const map = new Map<string, AttendanceListItemDto>();
    if (pageData) {
      for (const item of pageData.page.items) {
        map.set(item.id, item);
      }
    }
    return map;
  }, [pageData]);

  const resolvedName =
    employeeName ?? pageData?.page.items[0]?.employeeName ?? "الموظف";

  const totals = pageData?.totals ?? { total: 0, onTime: 0, late: 0 };
  const totalPages = pageData
    ? Math.max(1, Math.ceil(pageData.page.total / pageData.page.pageSize))
    : 1;

  const hasInvalidDateRange = Boolean(filter.from && filter.to && filter.from > filter.to);
  const hasActiveFilters = Boolean(filter.from || filter.to || filter.status);

  if (!capabilities.view) {
    return (
      <div
        role="alert"
        className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        dir="rtl"
      >
        غير مصرح بعرض سجل حضور الموظف.
      </div>
    );
  }

  return (
    <section className="space-y-6" dir="rtl">
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-teal-700 hover:underline dark:text-teal-300"
        >
          <ArrowRight className="h-4 w-4" />
          العودة لسجلات الحضور
        </button>
      )}

      <div className="rounded-2xl border bg-card p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-teal-50 text-teal-700 dark:bg-teal-950 dark:text-teal-300">
              <CalendarDays className="h-6 w-6" />
            </div>

            <div>
              <h2 className="text-xl font-bold">سجل حضور {resolvedName}</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {department
                  ? `القسم: ${departmentLabel(department as Department)} — `
                  : ""}
                الإحصائيات تعكس جميع السجلات المطابقة عبر كل الصفحات
              </p>
            </div>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {[
            { label: "إجمالي السجلات", value: totals.total },
            { label: "في الموعد", value: totals.onTime },
            { label: "متأخر", value: totals.late },
          ].map((stat) => (
            <div key={stat.label} className="rounded-xl border bg-muted/30 p-4">
              <p className="text-xs text-muted-foreground">{stat.label}</p>
              <p className="mt-2 text-2xl font-bold">{stat.value.toLocaleString("ar-EG")}</p>
            </div>
          ))}
        </div>
      </div>

      {/* History-specific filters: from, to, status (no department filter per contract) */}
      <div className="space-y-4 rounded-2xl border bg-card p-5 shadow-sm">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label
              htmlFor="history-date-from"
              className="mb-1 block text-xs text-muted-foreground"
            >
              من تاريخ
            </label>
            <input
              id="history-date-from"
              type="date"
              value={filter.from ?? ""}
              onChange={(e) =>
                onFilterChange({ ...filter, from: e.target.value || undefined })
              }
              className={fieldClass}
            />
          </div>

          <div>
            <label
              htmlFor="history-date-to"
              className="mb-1 block text-xs text-muted-foreground"
            >
              إلى تاريخ
            </label>
            <input
              id="history-date-to"
              type="date"
              value={filter.to ?? ""}
              onChange={(e) =>
                onFilterChange({ ...filter, to: e.target.value || undefined })
              }
              className={fieldClass}
            />
          </div>

          <div>
            <label
              htmlFor="history-status"
              className="mb-1 block text-xs text-muted-foreground"
            >
              حالة الحضور
            </label>
            <select
              id="history-status"
              value={filter.status ?? ""}
              onChange={(e) =>
                onFilterChange({
                  ...filter,
                  status: (e.target.value as AttendanceStatus) || undefined,
                })
              }
              className={fieldClass}
            >
              <option value="">كل الحالات</option>
              <option value="ON_TIME">في الموعد</option>
              <option value="LATE">متأخر</option>
            </select>
          </div>
        </div>

        {hasInvalidDateRange && (
          <p role="alert" className="text-sm text-red-600">
            تاريخ البداية يجب أن يكون قبل تاريخ النهاية.
          </p>
        )}

        {hasActiveFilters && (
          <div className="flex justify-end">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onFilterChange({})}
            >
              <X className="h-4 w-4" />
              مسح الفلاتر
            </Button>
          </div>
        )}

        <h3 className="text-lg font-semibold">السجل التاريخي</h3>

        <AttendanceTable
          records={rows}
          isLoading={data.kind === "loading"}
          error={data.kind === "error" ? new Error(data.message) : null}
          onRetry={data.kind === "error" ? data.retry : undefined}
          canOverride={capabilities.override}
          onOverrideClick={(row) => {
            const dto = dtoById.get(row.id);
            if (dto) {
              onClearOverrideError?.();
              setEditingRecord(dto);
            }
          }}
        />

        {pageData && (
          <TablePagination
            page={pageData.page.page}
            totalPages={totalPages}
            total={pageData.page.total}
            onPageChange={onPageChange}
          />
        )}

        {isFetching && (
          <p className="text-center text-xs text-muted-foreground">جارٍ التحديث...</p>
        )}
      </div>

      <AttendanceOverrideDialog
        open={Boolean(editingRecord)}
        record={editingRecord}
        mutation={override as Mutation<OverrideAttendanceDto>}
        onSubmit={onOverride}
        onClose={() => setEditingRecord(null)}
        onClearError={onClearOverrideError}
      />
    </section>
  );
}

function LegacyEmployeeHistory({
  employeeId,
  records,
  onBack,
  isLoading = false,
  error,
  onRetry,
}: LegacyEmployeeAttendanceHistoryProps) {
  const employeeRecords = useMemo(
    () =>
      records
        .filter((record) => record.employeeId === employeeId)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [records, employeeId]
  );

  const employeeName = employeeRecords[0]?.employeeName ?? "الموظف";

  const stats = useMemo(
    () => ({
      total: employeeRecords.length,
      onTime: employeeRecords.filter((record) => record.status === "ON_TIME").length,
      late: employeeRecords.filter((record) => record.status === "LATE").length,
    }),
    [employeeRecords]
  );

  return (
    <section className="space-y-6" dir="rtl">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-sm font-medium text-teal-700 hover:underline dark:text-teal-300"
      >
        <ArrowRight className="h-4 w-4" />
        العودة لسجلات الحضور
      </button>

      <div className="rounded-2xl border bg-card p-6 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-teal-50 text-teal-700 dark:bg-teal-950 dark:text-teal-300">
            <CalendarDays className="h-6 w-6" />
          </div>

          <div>
            <h2 className="text-xl font-bold">سجل حضور {employeeName}</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              عرض جميع سجلات الحضور والانصراف المتاحة للموظف
            </p>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {[
            { label: "إجمالي السجلات", value: stats.total },
            { label: "في الموعد", value: stats.onTime },
            { label: "متأخر", value: stats.late },
          ].map((stat) => (
            <div key={stat.label} className="rounded-xl border bg-muted/30 p-4">
              <p className="text-xs text-muted-foreground">{stat.label}</p>
              <p className="mt-2 text-2xl font-bold">{stat.value.toLocaleString("ar-EG")}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-4 rounded-2xl border bg-card p-5 shadow-sm">
        <h3 className="text-lg font-semibold">السجل التاريخي</h3>

        <AttendanceTable
          records={employeeRecords}
          isLoading={isLoading}
          error={error}
          onRetry={onRetry}
        />
      </div>
    </section>
  );
}
