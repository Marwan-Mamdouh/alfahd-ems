"use client";

import { useMemo } from "react";
import { Edit, Eye, MapPin } from "lucide-react";
import { DataTable } from "@/components/shared/data-table/data-table";
import { TablePagination } from "@/components/shared/data-table/pagination";
import type { ColumnDef } from "@/components/shared/data-table/types";
import { Button } from "@/components/ui/button";
import type {
  CustomerStubCapabilities,
  CustomerStubRow,
  Page,
  Remote,
} from "@/phase3-proposal/contracts";
import { CustomerStatusBadge } from "./customer-status-badge";

export interface CustomerTableProps {
  data: Remote<Page<CustomerStubRow>>;
  capabilities?: Partial<CustomerStubCapabilities>;
  onPageChange?: (page: number) => void;
  onViewDetail?: (customer: CustomerStubRow) => void;
  onEdit?: (customer: CustomerStubRow) => void;
}

export function CustomerTable({
  data,
  capabilities,
  onPageChange,
  onViewDetail,
  onEdit,
}: CustomerTableProps) {
  const canEdit = capabilities?.edit === true && Boolean(onEdit);

  const columns = useMemo<ColumnDef<CustomerStubRow>[]>(
    () => [
      {
        key: "name",
        header: "اسم العميل",
        render: (row) =>
          onViewDetail ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onViewDetail(row);
              }}
              className="text-start font-semibold text-teal-700 hover:underline dark:text-teal-400"
              data-testid={`customer-open-${row.id}`}
            >
              {row.name}
            </button>
          ) : (
            <span className="font-semibold">{row.name}</span>
          ),
      },
      {
        key: "phone",
        header: "رقم الهاتف",
        render: (row) => (
          <span dir="ltr" className="font-mono text-xs">
            {row.phone}
          </span>
        ),
      },
      {
        key: "address",
        header: "العنوان",
        hideOnMobile: true,
        render: (row) => (
          <span className="line-clamp-1 max-w-xs text-xs text-muted-foreground">{row.address}</span>
        ),
      },
      {
        key: "gps",
        header: "إحداثيات GPS",
        hideOnMobile: true,
        render: (row) =>
          row.gpsLat !== null && row.gpsLng !== null ? (
            <span
              dir="ltr"
              className="inline-flex items-center gap-1 font-mono text-[11px] text-teal-700 dark:text-teal-400"
            >
              <MapPin className="size-3" aria-hidden="true" />
              {row.gpsLat.toFixed(4)}, {row.gpsLng.toFixed(4)}
            </span>
          ) : (
            <span className="text-xs text-muted-foreground">غير محددة</span>
          ),
      },
      {
        key: "status",
        header: "الحالة",
        render: (row) => <CustomerStatusBadge status={row.status} />,
      },
      {
        key: "actions",
        header: "الإجراءات",
        render: (row) => (
          <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
            {onViewDetail && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={`عرض تفاصيل ${row.name}`}
                onClick={() => onViewDetail(row)}
                data-testid={`customer-detail-btn-${row.id}`}
              >
                <Eye className="size-4" aria-hidden="true" />
              </Button>
            )}
            {canEdit && onEdit && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={`تعديل ${row.name}`}
                onClick={() => onEdit(row)}
                data-testid={`customer-edit-btn-${row.id}`}
              >
                <Edit className="size-4" aria-hidden="true" />
              </Button>
            )}
          </div>
        ),
      },
    ],
    [canEdit, onEdit, onViewDetail]
  );

  const pageData = data.kind === "ready" ? data.value : null;
  const totalPages = pageData ? Math.max(1, Math.ceil(pageData.total / pageData.pageSize)) : 1;

  return (
    <div data-testid="customer-table-wrapper">
      <DataTable
        columns={columns}
        data={
          data.kind === "ready" ? [...data.value.items] : data.kind === "empty" ? [] : undefined
        }
        isLoading={data.kind === "loading"}
        error={data.kind === "error" ? new Error(data.message) : null}
        onRetry={data.kind === "error" ? data.retry : undefined}
        getRowKey={(customer) => customer.id}
        onRowClick={onViewDetail}
        emptyTitle="لا يوجد عملاء مطابقون"
        emptyDescription="لم يتم العثور على سجلات عملاء في النطاق الأولي (M3a Stub)."
      />

      {pageData && onPageChange && (
        <TablePagination
          page={pageData.page}
          totalPages={totalPages}
          total={pageData.total}
          onPageChange={onPageChange}
        />
      )}
    </div>
  );
}
