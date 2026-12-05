"use client";

import {
  DEPARTMENTS,
  Role,
  USER_STATUSES,
  type Department,
  type UserStatus,
} from "@alfahd/types";
import { Search, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { departmentLabel, statusLabel } from "@/core/auth/employee-labels";
import { roleLabel } from "@/core/auth/role-labels";
import { SELECT_FIELD_CLASS } from "./employee-form-helpers";
import type { EmployeeFilter, WarehouseOption } from "./types";

export interface EmployeeFiltersValue {
  search: string;
  department: Department | "";
  role: Role | "";
  status: UserStatus | "";
}

export interface EmployeeFiltersLegacyProps {
  value: EmployeeFiltersValue;
  onChange: (value: EmployeeFiltersValue) => void;
  hasExtraFilters?: boolean;
  onReset?: () => void;
}

export interface EmployeeFiltersContractProps {
  filter: EmployeeFilter;
  onFilterChange: (filter: EmployeeFilter) => void;
  warehouses?: WarehouseOption[];
  hasExtraFilters?: boolean;
  onReset?: () => void;
}

export type EmployeeFiltersProps = EmployeeFiltersLegacyProps | EmployeeFiltersContractProps;

function isContractMode(props: EmployeeFiltersProps): props is EmployeeFiltersContractProps {
  return "filter" in props;
}

export function EmployeeFilters(props: EmployeeFiltersProps) {
  const contractMode = isContractMode(props);
  const warehouses = contractMode ? props.warehouses : undefined;
  const search = contractMode ? props.filter.q ?? "" : props.value.search;
  const department = contractMode ? props.filter.department ?? "" : props.value.department;
  const role = contractMode ? props.filter.role ?? "" : props.value.role;
  const status = contractMode ? props.filter.status ?? "" : props.value.status;
  const warehouseId = contractMode ? props.filter.warehouse_id ?? "" : "";

  const updateFilter = (
    field: "search" | "department" | "role" | "status" | "warehouse_id",
    nextValue: string
  ) => {
    if (contractMode) {
      const next: EmployeeFilter = { ...props.filter, page: 1 };
      if (field === "search") next.q = nextValue || undefined;
      if (field === "department") next.department = (nextValue as Department) || undefined;
      if (field === "role") next.role = (nextValue as Role) || undefined;
      if (field === "status") next.status = (nextValue as UserStatus) || undefined;
      if (field === "warehouse_id") next.warehouse_id = nextValue || undefined;
      props.onFilterChange(next);
      return;
    }

    if (field === "warehouse_id") return;
    props.onChange({
      ...props.value,
      [field]: nextValue,
    });
  };

  const hasFilters =
    Boolean(props.hasExtraFilters) ||
    Boolean(search || department || role || status || warehouseId);

  const reset = () => {
    if (props.onReset) {
      props.onReset();
      return;
    }
    if (contractMode) {
      props.onFilterChange({
        page: 1,
        pageSize: props.filter.pageSize,
      });
      return;
    }
    props.onChange({
      search: "",
      department: "",
      role: "",
      status: "",
    });
  };

  const gridColsClass = warehouses
    ? "grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5"
    : "grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4";

  return (
    <div className="space-y-3">
      <div className={gridColsClass}>
        <div className="relative">
          <Search className="pointer-events-none absolute right-3 top-3 h-4 w-4 text-muted-foreground" />

          <Input
            value={search}
            onChange={(event) => updateFilter("search", event.target.value)}
            placeholder="بحث بالاسم أو البريد..."
            aria-label="البحث عن موظف"
            className="pr-9"
          />
        </div>

        <select
          value={department}
          onChange={(event) => updateFilter("department", event.target.value)}
          aria-label="تصفية حسب القسم"
          className={SELECT_FIELD_CLASS}
        >
          <option value="">كل الأقسام</option>
          {DEPARTMENTS.map((dept) => (
            <option key={dept} value={dept}>
              {departmentLabel(dept)}
            </option>
          ))}
        </select>

        <select
          value={role}
          onChange={(event) => updateFilter("role", event.target.value)}
          aria-label="تصفية حسب الدور"
          className={SELECT_FIELD_CLASS}
        >
          <option value="">كل الأدوار</option>
          {Object.values(Role).map((roleOption) => (
            <option key={roleOption} value={roleOption}>
              {roleLabel(roleOption)}
            </option>
          ))}
        </select>

        <select
          value={status}
          onChange={(event) => updateFilter("status", event.target.value)}
          aria-label="تصفية حسب الحالة"
          className={SELECT_FIELD_CLASS}
        >
          <option value="">كل الحالات</option>
          {USER_STATUSES.map((statusOption) => (
            <option key={statusOption} value={statusOption}>
              {statusLabel(statusOption)}
            </option>
          ))}
        </select>

        {warehouses && (
          <select
            value={warehouseId}
            onChange={(event) => updateFilter("warehouse_id", event.target.value)}
            aria-label="تصفية حسب المخزن"
            className={SELECT_FIELD_CLASS}
          >
            <option value="">كل المخازن</option>
            {warehouses.map((wh) => (
              <option key={wh.id} value={wh.id}>
                {wh.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {hasFilters && (
        <div className="flex justify-end">
          <Button type="button" variant="ghost" size="sm" onClick={reset}>
            <X className="h-4 w-4" />
            مسح الفلاتر
          </Button>
        </div>
      )}
    </div>
  );
}
