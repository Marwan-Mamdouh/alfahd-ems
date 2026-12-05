"use client";

import type { StockMovementType } from "@alfahd/types";
import { RotateCcw } from "lucide-react";
import type { MovementFilter, SelectOption } from "./types";

export interface InventoryFiltersProps {
  filter: MovementFilter;
  warehouses?: SelectOption[];
  products?: SelectOption[];
  technicians?: SelectOption[];
  onFilterChange: (filter: MovementFilter) => void;
  onReset?: () => void;
  disabled?: boolean;
}

function sanitizeMovementFilter(next: MovementFilter): MovementFilter {
  const sanitized: MovementFilter = {};

  if (next.warehouseId) {
    sanitized.warehouseId = next.warehouseId;
  }
  if (next.productId) {
    sanitized.productId = next.productId;
  }
  if (next.movementType) {
    sanitized.movementType = next.movementType;
  }
  if (next.technicianId) {
    sanitized.technicianId = next.technicianId;
  }

  return sanitized;
}

export function InventoryFilters({
  filter,
  warehouses = [],
  products = [],
  technicians = [],
  onFilterChange,
  onReset,
  disabled = false,
}: InventoryFiltersProps) {
  const warehouseId = filter.warehouseId ?? "";
  const productId = filter.productId ?? "";
  const movementType = filter.movementType ?? "";
  const technicianId = filter.technicianId ?? "";

  function updateFilter(patch: Partial<MovementFilter>) {
    onFilterChange(
      sanitizeMovementFilter({
        warehouseId: filter.warehouseId,
        productId: filter.productId,
        movementType: filter.movementType,
        technicianId: filter.technicianId,
        ...patch,
      })
    );
  }

  function handleReset() {
    if (onReset) {
      onReset();
    } else {
      onFilterChange({});
    }
  }

  const hasActiveFilters = Boolean(warehouseId || productId || movementType || technicianId);

  return (
    <div
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4 text-sm"
      dir="rtl"
    >
      <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {/* Warehouse Filter */}
        <div>
          <select
            value={warehouseId}
            disabled={disabled}
            onChange={(e) => updateFilter({ warehouseId: e.target.value || undefined })}
            aria-label="تصفية حسب المخزن"
            className="h-10 w-full rounded-lg border bg-background px-3 text-sm outline-none transition-colors focus:border-teal-500 disabled:opacity-50"
          >
            <option value="">كافة المخازن</option>
            {warehouses.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        </div>

        {/* Product Filter */}
        <div>
          <select
            value={productId}
            disabled={disabled}
            onChange={(e) => updateFilter({ productId: e.target.value || undefined })}
            aria-label="تصفية حسب الصنف"
            className="h-10 w-full rounded-lg border bg-background px-3 text-sm outline-none transition-colors focus:border-teal-500 disabled:opacity-50"
          >
            <option value="">كافة الأصناف</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        {/* Movement Type Filter */}
        <div>
          <select
            value={movementType}
            disabled={disabled}
            onChange={(e) =>
              updateFilter({
                movementType: (e.target.value || undefined) as StockMovementType | undefined,
              })
            }
            aria-label="تصفية حسب نوع الحركة"
            className="h-10 w-full rounded-lg border bg-background px-3 text-sm outline-none transition-colors focus:border-teal-500 disabled:opacity-50"
          >
            <option value="">كافة الحركات</option>
            <option value="INBOUND_SUPPLIER">وارد مورد</option>
            <option value="OUTBOUND_TECHNICIAN">صرف لفني</option>
            <option value="RETURN_TECHNICIAN">مرتجع فني</option>
            <option value="TRANSFER_WAREHOUSE">تحويل مخزني</option>
            <option value="ADJUSTMENT">تسوية جردية</option>
          </select>
        </div>

        {/* Technician Filter */}
        <div>
          <select
            value={technicianId}
            disabled={disabled}
            onChange={(e) => updateFilter({ technicianId: e.target.value || undefined })}
            aria-label="تصفية حسب الفني"
            className="h-10 w-full rounded-lg border bg-background px-3 text-sm outline-none transition-colors focus:border-teal-500 disabled:opacity-50"
          >
            <option value="">كافة الفنيين</option>
            {technicians.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Reset */}
      {hasActiveFilters && (
        <button
          type="button"
          disabled={disabled}
          onClick={handleReset}
          className="inline-flex h-10 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          إعادة التعيين
        </button>
      )}
    </div>
  );
}
