"use client";

import { useMemo } from "react";
import {
  Router as RouterIcon,
  Eye,
  MapPin,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

import { DataTable } from "@/components/shared/data-table/data-table";
import type { ColumnDef } from "@/components/shared/data-table/types";
import {
  ROUTER_CONDITION_CONFIG,
  ROUTER_STATUS_CONFIG,
  RouterCustodyDisplay,
  formatRouterDate,
  formatRouterLocation,
} from "./router-display";
import type { RouterRow } from "./types";

export interface RouterTableProps {
  routers: RouterRow[];
  isLoading?: boolean;
  error?: Error | null;
  onRetry?: () => void;
  onRouterClick?: (router: RouterRow) => void;
  page?: number;
  pageSize?: number;
  total?: number;
  onPageChange?: (page: number) => void;
}

export const STATUS_CONFIG = ROUTER_STATUS_CONFIG;
export const CONDITION_CONFIG = ROUTER_CONDITION_CONFIG;

export function RouterTable({
  routers,
  isLoading = false,
  error,
  onRetry,
  onRouterClick,
  page,
  pageSize,
  total,
  onPageChange,
}: RouterTableProps) {
  const columns = useMemo<ColumnDef<RouterRow>[]>(
    () => [
      {
        key: "serialNumber",
        header: "السيريال والموديل",
        render: (router) => (
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700 dark:bg-teal-950 dark:text-teal-300">
              <RouterIcon className="h-5 w-5" />
            </div>

            <div className="min-w-0">
              <p className="font-mono font-semibold text-foreground" dir="ltr">
                {router.serialNumber}
              </p>

              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                {router.productName} {router.productModel ? `(${router.productModel})` : ""}
              </p>
            </div>
          </div>
        ),
      },
      {
        key: "status",
        header: "حالة الدورة",
        render: (router) => {
          const config = ROUTER_STATUS_CONFIG[router.status] ?? {
            label: router.status,
            className: "border-gray-200 bg-gray-50 text-gray-700",
          };

          return (
            <span
              className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${config.className}`}
            >
              {config.label}
            </span>
          );
        },
      },
      {
        key: "physicalCondition",
        header: "الحالة الفيزيائية",
        render: (router) => {
          const config = ROUTER_CONDITION_CONFIG[router.physicalCondition] ?? {
            label: router.physicalCondition,
            icon: CheckCircle2,
            className: "text-gray-700 bg-gray-50 border-gray-200",
          };
          const Icon = config.icon;

          return (
            <span
              className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium ${config.className}`}
            >
              <Icon className="h-3 w-3" />
              {config.label}
            </span>
          );
        },
      },
      {
        key: "warehouseName",
        header: "الموقع الفيزيائي",
        render: (router) => (
          <span className="inline-flex items-center gap-1.5 text-sm">
            <MapPin className="h-4 w-4 shrink-0 text-muted-foreground" />
            {formatRouterLocation({
              warehouseName: router.warehouseName,
              warehouseId: router.warehouseId,
              externalLocation: router.externalLocation,
              fallback: "—",
            })}
          </span>
        ),
      },
      {
        key: "currentHolderType",
        header: "العهدة الحالية",
        hideOnMobile: true,
        render: (router) => (
          <RouterCustodyDisplay
            holderType={router.currentHolderType}
            holderId={router.currentHolderId}
            holderName={router.currentHolderName}
            warehouseName={router.warehouseName}
            warehouseId={router.warehouseId}
          />
        ),
      },
      {
        key: "createdAt",
        header: "تاريخ التسجيل",
        hideOnMobile: true,
        render: (router) => formatRouterDate(router.createdAt),
      },
      {
        key: "actions",
        header: "التفاصيل",
        render: (router) => (
          <button
            type="button"
            disabled={!onRouterClick}
            onClick={(event) => {
              event.stopPropagation();
              onRouterClick?.(router);
            }}
            aria-label={`عرض تفاصيل الراوتر ${router.serialNumber}`}
            className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium text-teal-700 hover:bg-teal-50 disabled:cursor-not-allowed disabled:opacity-50 dark:text-teal-300 dark:hover:bg-teal-950/40"
          >
            <Eye className="h-3.5 w-3.5" />
            عرض
          </button>
        ),
      },
    ],
    [onRouterClick]
  );

  const totalPages =
    total !== undefined && pageSize !== undefined && pageSize > 0
      ? Math.ceil(total / pageSize)
      : 1;
  const currentPage = page ?? 1;

  return (
    <div className="space-y-4" dir="rtl">
      <DataTable
        columns={columns}
        data={routers}
        isLoading={isLoading}
        error={error}
        onRetry={onRetry}
        getRowKey={(router) => router.id}
        onRowClick={onRouterClick}
        emptyTitle="لا توجد أجهزة راوتر"
        emptyDescription="لم يتم تسجيل أي أجهزة راوتر مطابقة لمعايير البحث الحالية."
      />

      {total !== undefined && pageSize !== undefined && totalPages > 1 && onPageChange && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4 text-xs text-muted-foreground">
          <p>
            عرض {(currentPage - 1) * pageSize + 1} -{" "}
            {Math.min(currentPage * pageSize, total)} من أصل {total.toLocaleString("ar-EG")} جهاز
          </p>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={currentPage <= 1 || isLoading}
              onClick={() => {
                if (currentPage > 1 && !isLoading) {
                  onPageChange(currentPage - 1);
                }
              }}
              aria-label="الصفحة السابقة"
              className="inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 font-medium hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
            >
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              السابق
            </button>

            <span className="font-semibold text-foreground">
              صفحة {currentPage.toLocaleString("ar-EG")} من {totalPages.toLocaleString("ar-EG")}
            </span>

            <button
              type="button"
              disabled={currentPage >= totalPages || isLoading}
              onClick={() => {
                if (currentPage < totalPages && !isLoading) {
                  onPageChange(currentPage + 1);
                }
              }}
              aria-label="الصفحة التالية"
              className="inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 font-medium hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
            >
              التالي
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
