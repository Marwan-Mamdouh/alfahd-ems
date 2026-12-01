"use client";

import { Search, X } from "lucide-react";
import { DEPARTMENTS, type AttendanceStatus, type Department } from "@alfahd/types";
import { DEPARTMENT_LABELS } from "@/core/auth/employee-labels";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export interface AttendanceFiltersValue {
  search: string;
  dateFrom: string;
  dateTo: string;
  department: string;
  status: string;
  employeeId?: string;
}

export interface AttendanceEmployeeOption {
  id: string;
  name: string;
}

interface AttendanceFiltersProps {
  value: AttendanceFiltersValue;
  onChange: (value: AttendanceFiltersValue) => void;
  /** Hide free-text search in production where `GET /attendance` filters by `employee_id`. */
  hideSearch?: boolean;
  /** Optional employee selector options (`employee_id` filter). */
  employees?: readonly AttendanceEmployeeOption[];
  /** Optional callback to reset filters cleanly. */
  onReset?: () => void;
}

export const EMPTY_ATTENDANCE_FILTERS: AttendanceFiltersValue = {
  search: "",
  dateFrom: "",
  dateTo: "",
  department: "",
  status: "",
  employeeId: "",
};

const DEPARTMENT_OPTIONS: readonly { value: Department; label: string }[] = DEPARTMENTS.map(
  (dept) => ({
    value: dept,
    label: DEPARTMENT_LABELS[dept],
  })
);

const STATUS_OPTIONS: readonly { value: AttendanceStatus; label: string }[] = [
  { value: "ON_TIME", label: "في الموعد" },
  { value: "LATE", label: "متأخر" },
];

const fieldClass =
  "h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function AttendanceFilters({
  value,
  onChange,
  hideSearch = false,
  employees,
  onReset,
}: AttendanceFiltersProps) {
  function update(field: keyof AttendanceFiltersValue, newValue: string) {
    onChange({
      ...value,
      [field]: newValue,
    });
  }

  const hasActiveFilters = Boolean(
    value.search ||
      value.dateFrom ||
      value.dateTo ||
      value.department ||
      value.status ||
      value.employeeId
  );

  const hasInvalidDateRange = Boolean(
    value.dateFrom && value.dateTo && value.dateFrom > value.dateTo
  );

  function clearFilters() {
    if (onReset) {
      onReset();
    } else {
      onChange({ ...EMPTY_ATTENDANCE_FILTERS });
    }
  }

  return (
    <div className="space-y-4" dir="rtl">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {/* Search (preview mode) or Employee selector (production mode) */}
        {!hideSearch ? (
          <div className="relative">
            <Search className="pointer-events-none absolute right-3 top-3 h-4 w-4 text-muted-foreground" />

            <Input
              type="search"
              value={value.search}
              onChange={(event) => update("search", event.target.value)}
              placeholder="بحث باسم الموظف..."
              aria-label="البحث عن موظف"
              className="pr-9"
            />
          </div>
        ) : (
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
              onChange={(event) => update("employeeId", event.target.value)}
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
        )}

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
            value={value.dateFrom}
            onChange={(event) => update("dateFrom", event.target.value)}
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
            value={value.dateTo}
            onChange={(event) => update("dateTo", event.target.value)}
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
            value={value.department}
            onChange={(event) => update("department", event.target.value)}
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
            value={value.status}
            onChange={(event) => update("status", event.target.value)}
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
          <Button type="button" variant="ghost" size="sm" onClick={clearFilters}>
            <X className="h-4 w-4" />
            مسح الفلاتر
          </Button>
        </div>
      )}
    </div>
  );
}
