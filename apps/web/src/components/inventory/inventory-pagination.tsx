"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";

export interface InventoryPaginationProps {
  page?: number;
  pageSize?: number;
  total?: number;
  onPageChange?: (page: number) => void;
  itemLabel?: string;
}

export function InventoryPagination({
  page,
  pageSize = 10,
  total,
  onPageChange,
  itemLabel = "سجل",
}: InventoryPaginationProps) {
  const totalPages = total && pageSize > 0 ? Math.ceil(total / pageSize) : 1;

  if (typeof page !== "number" || total === undefined || !onPageChange || totalPages <= 1) {
    return null;
  }

  const isFirstPage = page <= 1;
  const isLastPage = page >= totalPages;

  return (
    <div
      className="flex flex-wrap items-center justify-between gap-3 border-t pt-4 text-xs text-muted-foreground"
      dir="rtl"
    >
      <p>
        صفحة {page} من {totalPages} (إجمالي {total} {itemLabel})
      </p>
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={isFirstPage}
          onClick={() => {
            if (!isFirstPage) {
              onPageChange(page - 1);
            }
          }}
          className="inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
        >
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
          السابق
        </button>
        <button
          type="button"
          disabled={isLastPage}
          onClick={() => {
            if (!isLastPage) {
              onPageChange(page + 1);
            }
          }}
          className="inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
        >
          التالي
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
