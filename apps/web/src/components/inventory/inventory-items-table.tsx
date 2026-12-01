"use client";

import { useMemo, useState } from "react";
import { Package, Eye, Pencil, Archive, RotateCcw, AlertTriangle, Loader2 } from "lucide-react";

import { DataTable } from "@/components/shared/data-table/data-table";
import type { ColumnDef } from "@/components/shared/data-table/types";
import { InventoryPagination } from "./inventory-pagination";
import type { InventoryItemRow, ProductCapabilities } from "./types";

export interface InventoryItemsTableProps {
  items: InventoryItemRow[];
  isLoading?: boolean;
  error?: Error | string | null;
  onRetry?: () => void;
  onItemClick?: (item: InventoryItemRow) => void;
  onEdit?: (item: InventoryItemRow) => void;
  onDeactivate?: (item: InventoryItemRow) => void;
  onReactivate?: (item: InventoryItemRow) => void | Promise<void>;
  reactivatingItemId?: string | null;
  isReactivating?: boolean;
  reactivateError?: string | null;
  canEdit?: boolean;
  canDeactivate?: boolean;
  capabilities?: ProductCapabilities;
  page?: number;
  pageSize?: number;
  total?: number;
  onPageChange?: (page: number) => void;
}

export function InventoryItemsTable({
  items,
  isLoading = false,
  error = null,
  onRetry,
  onItemClick,
  onEdit,
  onDeactivate,
  onReactivate,
  reactivatingItemId = null,
  isReactivating = false,
  reactivateError = null,
  canEdit: directCanEdit = false,
  canDeactivate: directCanDeactivate = false,
  capabilities,
  page,
  pageSize = 10,
  total,
  onPageChange,
}: InventoryItemsTableProps) {
  const [localReactivatingId, setLocalReactivatingId] = useState<string | null>(null);
  const [localReactivateError, setLocalReactivateError] = useState<string | null>(null);

  const canEdit = capabilities?.edit ?? directCanEdit;
  const canDeactivate = capabilities?.deactivate ?? directCanDeactivate;
  const canReactivate = capabilities?.reactivate === true;

  const resolvedError = typeof error === "string" ? new Error(error) : error;
  const activeReactivateError = reactivateError || localReactivateError;

  const columns = useMemo<ColumnDef<InventoryItemRow>[]>(
    () => [
      {
        key: "name",
        header: "الصنف",
        render: (item) => (
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700 dark:bg-teal-950 dark:text-teal-300">
              <Package className="h-5 w-5" />
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <p className="font-semibold text-foreground">{item.name}</p>
                {item.isSerialized && (
                  <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-900/60 dark:text-amber-300">
                    سيريال
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {item.sku ? `${item.sku} • ${item.model}` : item.model || "بدون موديل"}
              </p>
            </div>
          </div>
        ),
      },
      {
        key: "category",
        header: "التصنيف",
        render: (item) => (
          <span className="inline-flex rounded-full bg-muted px-3 py-1 text-xs font-medium text-foreground">
            {item.category || "غير مصنف"}
          </span>
        ),
      },
      {
        key: "status",
        header: "الحالة",
        render: (item) =>
          item.isActive !== false ? (
            <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
              نشط
            </span>
          ) : (
            <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
              معطّل / مؤرشف
            </span>
          ),
      },
      {
        key: "stock",
        header: "المخزون والحد الأدنى",
        hideOnMobile: true,
        render: (item) => (
          <div className="space-y-1 text-xs">
            <p className="font-semibold text-foreground">
              {typeof item.totalStock === "number"
                ? `الإجمالي: ${item.totalStock.toLocaleString("ar-EG")}`
                : "الإجمالي: غير متوفر"}
            </p>
            <p className="text-muted-foreground">
              حد التنبيه: {(item.lowStockThreshold ?? 10).toLocaleString("ar-EG")}
            </p>
            {item.isLowStock === true && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                مخزون منخفض
              </span>
            )}
          </div>
        ),
      },
      {
        key: "description",
        header: "الوصف",
        hideOnMobile: true,
        render: (item) => (
          <p
            className="max-w-xs truncate text-sm text-muted-foreground"
            title={item.description || undefined}
          >
            {item.description || "—"}
          </p>
        ),
      },
      {
        key: "actions",
        header: "الإجراءات",
        render: (item) => {
          const rowReactivating =
            localReactivatingId === item.id ||
            reactivatingItemId === item.id ||
            (isReactivating && reactivatingItemId === null);

          return (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!onItemClick}
                onClick={(event) => {
                  event.stopPropagation();
                  onItemClick?.(item);
                }}
                aria-label={`عرض تفاصيل ${item.name}`}
                className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium text-teal-700 transition-colors hover:bg-teal-50 disabled:cursor-not-allowed disabled:opacity-50 dark:text-teal-300 dark:hover:bg-teal-950/40"
              >
                <Eye className="h-3.5 w-3.5" />
                عرض
              </button>

              {canEdit && onEdit && (
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    onEdit(item);
                  }}
                  aria-label={`تعديل صنف ${item.name}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  تعديل
                </button>
              )}

              {canDeactivate && item.isActive !== false && onDeactivate && (
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    onDeactivate(item);
                  }}
                  aria-label={`تعطيل صنف ${item.name}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 px-3 py-1.5 text-xs font-medium text-amber-700 transition-colors hover:bg-amber-50 dark:border-amber-900/50 dark:text-amber-400 dark:hover:bg-amber-950/30"
                >
                  <Archive className="h-3.5 w-3.5" />
                  تعطيل
                </button>
              )}

              {canReactivate && item.isActive === false && onReactivate && (
                <button
                  type="button"
                  disabled={rowReactivating}
                  onClick={async (event) => {
                    event.stopPropagation();
                    if (rowReactivating) return;
                    setLocalReactivateError(null);
                    try {
                      setLocalReactivatingId(item.id);
                      await onReactivate(item);
                    } catch (err) {
                      setLocalReactivateError(
                        err instanceof Error
                          ? err.message
                          : "تعذر إعادة تفعيل الصنف. يرجى المحاولة مرة أخرى."
                      );
                    } finally {
                      setLocalReactivatingId(null);
                    }
                  }}
                  aria-label={`إعادة تفعيل صنف ${item.name}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700 transition-colors hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-950/70"
                >
                  {rowReactivating ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RotateCcw className="h-3.5 w-3.5" />
                  )}
                  {rowReactivating ? "جاري التفعيل..." : "إعادة تفعيل"}
                </button>
              )}
            </div>
          );
        },
      },
    ],
    [
      onItemClick,
      onEdit,
      onDeactivate,
      onReactivate,
      canEdit,
      canDeactivate,
      canReactivate,
      localReactivatingId,
      reactivatingItemId,
      isReactivating,
    ]
  );

  return (
    <div className="space-y-4">
      {activeReactivateError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-200"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
          <div>
            <p className="font-semibold">تعذر إعادة تفعيل الصنف:</p>
            <p className="mt-0.5">{activeReactivateError}</p>
          </div>
        </div>
      )}

      <DataTable
        columns={columns}
        data={items}
        isLoading={isLoading}
        error={resolvedError}
        onRetry={onRetry}
        getRowKey={(item) => item.id}
        onRowClick={onItemClick}
        emptyTitle="لا توجد أصناف في الكتالوج"
        emptyDescription="لم يتم تسجيل أي أصناف في النظام بعد."
      />

      <InventoryPagination
        page={page}
        pageSize={pageSize}
        total={total}
        onPageChange={onPageChange}
        itemLabel="صنف"
      />
    </div>
  );
}
