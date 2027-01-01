"use client";

import { X } from "lucide-react";
import { DEPARTMENTS, type AttendanceStatus, type Department } from "@alfahd/types";
import { DEPARTMENT_LABELS } from "@/core/auth/employee-labels";
import type { AttendanceFilter } from "@/phase2-handoff/interfaces";
import { Button } from "@/components/ui/button";
import { getAttendanceStatusLabel } from "./attendance-status-badge";

export interface AttendanceEmployeeOption {
  id: string;
  name: string;
}

export interface AttendanceFiltersProps {
  value: AttendanceFilter;
  onChange: (value: AttendanceFilter) => void;
  /** Optional employee selector options (`employee_id` filter). */
  employees?: readonly AttendanceEmployeeOption[];
  disabled?: boolean;
  /** Optional callback to reset filters cleanly. */
  onReset?: () => void;
}

const DEPARTMENT_OPTIONS: readonly { value: Department; label: string }[] = DEPARTMENTS.map(
  (dept) => ({
    value: dept,
    label: DEPARTMENT_LABELS[dept],
  })
);

const STATUS_OPTIONS: readonly { value: AttendanceStatus; label: string }[] = [
  { value: "ON_TIME", label: getAttendanceStatusLabel("ON_TIME") },
  { value: "LATE", label: getAttendanceStatusLabel("LATE") },
];

const fieldClass =
  "h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50";

export function AttendanceFilters({
  value,
  onChange,
  employees,
  disabled = false,
  onReset,
}: AttendanceFiltersProps) {
  function updateField<K extends keyof AttendanceFilter>(field: K, newValue: AttendanceFilter[K]) {
    const next: AttendanceFilter = { ...value };
    if (newValue) {
      next[field] = newValue;
    } else {
      delete next[field];
    }
    onChange(next);
  }

  const hasActiveFilters = Boolean(
    value.from || value.to || value.department || value.status || value.employeeId
  );

  const hasInvalidDateRange = Boolean(value.from && value.to && value.from > value.to);

  function clearFilters() {
    if (onReset) {
      onReset();
    } else {
      onChange({});
    }
  }

  return (
    <div className="space-y-4" dir="rtl">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {/* Employee selector (`employee_id` filter) */}
        <div>
          <label
            htmlFor="attendance-employee-filter"
            className="mb-1 block text-xs text-muted-foreground"
          >
            الموظف
          </label>
          <select
            id="attendance-employee-filter"
            value={value.employeeId ?? ""}
            disabled={disabled}
            onChange={(event) => updateField("employeeId", event.target.value || undefined)}
            className={fieldClass}
          >
            <option value="">كل الموظفين</option>
            {(employees ?? []).map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.name}
              </option>
            ))}
          </select>
        </div>

        {/* Date from */}
        <div className="relative">
          <label
            htmlFor="attendance-date-from"
            className="mb-1 block text-xs text-muted-foreground"
          >
            من تاريخ
          </label>

          <input
            id="attendance-date-from"
            type="date"
            value={value.from ?? ""}
            disabled={disabled}
            onChange={(event) => updateField("from", event.target.value || undefined)}
            className={fieldClass}
          />
        </div>

        {/* Date to */}
        <div>
          <label htmlFor="attendance-date-to" className="mb-1 block text-xs text-muted-foreground">
            إلى تاريخ
          </label>

          <input
            id="attendance-date-to"
            type="date"
            value={value.to ?? ""}
            disabled={disabled}
            onChange={(event) => updateField("to", event.target.value || undefined)}
            className={fieldClass}
          />
        </div>

        {/* Department */}
        <div>
          <label
            htmlFor="attendance-department"
            className="mb-1 block text-xs text-muted-foreground"
          >
            القسم
          </label>

          <select
            id="attendance-department"
            value={value.department ?? ""}
            disabled={disabled}
            onChange={(event) =>
              updateField("department", (event.target.value as Department) || undefined)
            }
            className={fieldClass}
          >
            <option value="">كل الأقسام</option>

            {DEPARTMENT_OPTIONS.map((department) => (
              <option key={department.value} value={department.value}>
                {department.label}
              </option>
            ))}
          </select>
        </div>

        {/* Status */}
        <div>
          <label htmlFor="attendance-status" className="mb-1 block text-xs text-muted-foreground">
            حالة الحضور
          </label>

          <select
            id="attendance-status"
            value={value.status ?? ""}
            disabled={disabled}
            onChange={(event) =>
              updateField("status", (event.target.value as AttendanceStatus) || undefined)
            }
            className={fieldClass}
          >
            <option value="">كل الحالات</option>

            {STATUS_OPTIONS.map((status) => (
              <option key={status.value} value={status.value}>
                {status.label}
              </option>
            ))}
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
            disabled={disabled}
            onClick={clearFilters}
          >
            <X className="h-4 w-4" />
            مسح الفلاتر
          </Button>
        </div>
      )}
    </div>
  );
}
