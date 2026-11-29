"use client";

import React from "react";
import { X, AlertCircle } from "lucide-react";
import type { Department, AttendanceStatus } from "@alfahd/types";
import type { AttendanceFilter } from "./types";
import { Button } from "@/components/ui/button";

export interface AttendanceFiltersProps {
  value: AttendanceFilter;
  onChange: (value: AttendanceFilter) => void;
  disabled?: boolean;
}

export const EMPTY_ATTENDANCE_FILTERS: AttendanceFilter = {
  from: "",
  to: "",
  department: "",
  status: "",
};

export const ATTENDANCE_DEPARTMENTS = [
  { value: "TECHNICAL", label: "القسم الفني" },
  { value: "CUSTOMER_SERVICE", label: "خدمة العملاء" },
  { value: "WAREHOUSE", label: "المخازن" },
  { value: "MANAGEMENT", label: "الإدارة" },
] as const;

export const ATTENDANCE_STATUS_OPTIONS = [
  { value: "ON_TIME", label: "في الموعد" },
  { value: "LATE", label: "متأخر" },
] as const;

const fieldClass =
  "h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50";

export function AttendanceFilters({
  value,
  onChange,
  disabled = false,
}: AttendanceFiltersProps) {
  const fromVal = value.from || value.dateFrom || "";
  const toVal = value.to || value.dateTo || "";

  function update(field: keyof AttendanceFilter, newValue: string) {
    const updated: AttendanceFilter = {
      ...value,
      [field]: newValue,
    };
    if (field === "from") updated.dateFrom = newValue;
    if (field === "to") updated.dateTo = newValue;
    if (field === "dateFrom") updated.from = newValue;
    if (field === "dateTo") updated.to = newValue;
    onChange(updated);
  }

  const hasActiveFilters = Boolean(
    fromVal ||
      toVal ||
      value.department ||
      value.status ||
      value.employeeId ||
      value.employee_id
  );

  const hasInvalidDateRange = Boolean(fromVal && toVal && fromVal > toVal);

  function clearFilters() {
    onChange({
      from: "",
      to: "",
      department: "",
      status: "",
      dateFrom: "",
      dateTo: "",
      employeeId: undefined,
      employee_id: undefined,
    });
  }

  return (
    <div className="space-y-4" dir="rtl" data-testid="attendance-filters">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {/* Date from */}
        <div className="space-y-1">
          <label
            htmlFor="attendance-date-from"
            className="block text-xs font-medium text-muted-foreground"
          >
            من تاريخ
          </label>
          <input
            id="attendance-date-from"
            type="date"
            value={fromVal}
            max={toVal || undefined}
            onChange={(e) => update("from", e.target.value)}
            disabled={disabled}
            className={fieldClass}
            data-testid="attendance-date-from"
          />
        </div>

        {/* Date to */}
        <div className="space-y-1">
          <label
            htmlFor="attendance-date-to"
            className="block text-xs font-medium text-muted-foreground"
          >
            إلى تاريخ
          </label>
          <input
            id="attendance-date-to"
            type="date"
            value={toVal}
            min={fromVal || undefined}
            onChange={(e) => update("to", e.target.value)}
            disabled={disabled}
            className={fieldClass}
            data-testid="attendance-date-to"
          />
        </div>

        {/* Department */}
        <div className="space-y-1">
          <label
            htmlFor="attendance-department"
            className="block text-xs font-medium text-muted-foreground"
          >
            القسم
          </label>
          <select
            id="attendance-department"
            value={value.department ?? ""}
            onChange={(e) => update("department", e.target.value as Department | "")}
            disabled={disabled}
            className={fieldClass}
            data-testid="attendance-department-select"
          >
            <option value="">كل الأقسام</option>
            {ATTENDANCE_DEPARTMENTS.map((dept) => (
              <option key={dept.value} value={dept.value}>
                {dept.label}
              </option>
            ))}
          </select>
        </div>

        {/* Status */}
        <div className="space-y-1">
          <label
            htmlFor="attendance-status"
            className="block text-xs font-medium text-muted-foreground"
          >
            حالة الحضور
          </label>
          <select
            id="attendance-status"
            value={value.status ?? ""}
            onChange={(e) => update("status", e.target.value as AttendanceStatus | "")}
            disabled={disabled}
            className={fieldClass}
            data-testid="attendance-status-select"
          >
            <option value="">كل الحالات</option>
            {ATTENDANCE_STATUS_OPTIONS.map((st) => (
              <option key={st.value} value={st.value}>
                {st.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {hasInvalidDateRange && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300"
          data-testid="attendance-date-range-error"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>تاريخ البداية يجب أن يكون قبل أو يساوي تاريخ النهاية.</span>
        </div>
      )}

      {hasActiveFilters && (
        <div className="flex justify-end">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={clearFilters}
            disabled={disabled}
            className="gap-1.5 text-xs text-muted-foreground hover:text-foreground"
            data-testid="attendance-clear-filters-btn"
          >
            <X className="h-3.5 w-3.5" />
            مسح الفلاتر
          </Button>
        </div>
      )}
    </div>
  );
}
