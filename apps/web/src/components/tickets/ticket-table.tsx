"use client";

import { useMemo } from "react";
import { Eye, Star, UserPlus, XCircle } from "lucide-react";
import { TicketStatus } from "@alfahd/types";
import { DataTable } from "@/components/shared/data-table/data-table";
import { TablePagination } from "@/components/shared/data-table/pagination";
import type { ColumnDef } from "@/components/shared/data-table/types";
import { Button } from "@/components/ui/button";
import type { Page, Remote, TicketCapabilities, TicketRow } from "@/phase3-proposal/contracts";
import {
  TicketPriorityBadge,
  TicketStatusBadge,
  TicketTypeBadge,
  formatTicketDate,
  isTicketAssignable,
} from "./ticket-badges";

export interface TicketTableProps {
  data: Remote<Page<TicketRow>>;
  capabilities?: Partial<TicketCapabilities>;
  onPageChange?: (page: number) => void;
  onViewDetail?: (ticket: TicketRow) => void;
  onAssign?: (ticket: TicketRow) => void;
  onCancel?: (ticket: TicketRow) => void;
  onRate?: (ticket: TicketRow) => void;
}

export function TicketTable({
  data,
  capabilities,
  onPageChange,
  onViewDetail,
  onAssign,
  onCancel,
  onRate,
}: TicketTableProps) {
  const canAssign = capabilities?.assign === true && Boolean(onAssign);
  const canCancel = capabilities?.cancel === true && Boolean(onCancel);
  const canRate = capabilities?.rate === true && Boolean(onRate);

  const columns = useMemo<ColumnDef<TicketRow>[]>(() => {
    const cols: ColumnDef<TicketRow>[] = [
      {
        key: "ticketNumber",
        header: "رقم التذكرة",
        render: (row) =>
          onViewDetail ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onViewDetail(row);
              }}
              dir="ltr"
              className="font-mono text-xs font-bold text-teal-700 hover:underline dark:text-teal-400"
              data-testid={`ticket-open-${row.id}`}
            >
              {row.ticketNumber}
            </button>
          ) : (
            <span dir="ltr" className="font-mono text-xs font-bold">
              {row.ticketNumber}
            </span>
          ),
      },
      {
        key: "customer",
        header: "العميل",
        render: (row) => (
          <div className="min-w-[140px]">
            <p className="font-medium text-foreground">{row.customer?.name ?? "اسم غير متاح"}</p>
            {row.customer?.phone && (
              <p className="font-mono text-xs text-muted-foreground" dir="ltr">
                {row.customer.phone}
              </p>
            )}
          </div>
        ),
      },
      {
        key: "type",
        header: "النوع",
        render: (row) => <TicketTypeBadge type={row.type} />,
      },
      {
        key: "priority",
        header: "الأولوية",
        hideOnMobile: true,
        render: (row) => <TicketPriorityBadge priority={row.priority} />,
      },
      {
        key: "status",
        header: "الحالة",
        render: (row) => <TicketStatusBadge status={row.status} />,
      },
      {
        key: "assignedTechnician",
        header: "الفني المعيّن",
        hideOnMobile: true,
        render: (row) =>
          row.assignedTechnician ? (
            <span className="text-xs font-medium text-foreground">
              {row.assignedTechnician.name ?? "اسم غير متاح"}
            </span>
          ) : (
            <span className="text-xs text-muted-foreground">غير معيّن</span>
          ),
      },
      {
        key: "createdAt",
        header: "تاريخ الإنشاء",
        hideOnMobile: true,
        render: (row) => (
          <span className="text-xs text-muted-foreground">{formatTicketDate(row.createdAt)}</span>
        ),
      },
      {
        key: "actions",
        header: "الإجراءات",
        render: (row) => {
          const isTerminal =
            row.status === TicketStatus.COMPLETED || row.status === TicketStatus.CANCELLED;
          const canAssignRow = canAssign && isTicketAssignable(row.status);
          const canCancelRow = canCancel && !isTerminal;
          const canRateRow =
            canRate && row.status === TicketStatus.COMPLETED && row.customerRating === null;

          return (
            <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
              {onViewDetail && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={`عرض تفاصيل ${row.ticketNumber}`}
                  onClick={() => onViewDetail(row)}
                  data-testid={`ticket-detail-btn-${row.id}`}
                >
                  <Eye className="size-4" aria-hidden="true" />
                </Button>
              )}
              {canAssignRow && onAssign && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={`تعيين فني للتذكرة ${row.ticketNumber}`}
                  onClick={() => onAssign(row)}
                  data-testid={`ticket-assign-btn-${row.id}`}
                >
                  <UserPlus className="size-4 text-teal-600" aria-hidden="true" />
                </Button>
              )}
              {canRateRow && onRate && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={`تقييم التذكرة ${row.ticketNumber}`}
                  onClick={() => onRate(row)}
                  data-testid={`ticket-rate-btn-${row.id}`}
                >
                  <Star className="size-4 text-amber-500" aria-hidden="true" />
                </Button>
              )}
              {canCancelRow && onCancel && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={`إلغاء التذكرة ${row.ticketNumber}`}
                  onClick={() => onCancel(row)}
                  data-testid={`ticket-cancel-btn-${row.id}`}
                >
                  <XCircle className="size-4 text-destructive" aria-hidden="true" />
                </Button>
              )}
            </div>
          );
        },
      },
    ];

    return cols;
  }, [canAssign, canCancel, canRate, onAssign, onCancel, onRate, onViewDetail]);

  const pageData = data.kind === "ready" ? data.value : null;
  const totalPages = pageData ? Math.max(1, Math.ceil(pageData.total / pageData.pageSize)) : 1;

  return (
    <div data-testid="ticket-table-wrapper">
      <DataTable
        columns={columns}
        data={
          data.kind === "ready" ? [...data.value.items] : data.kind === "empty" ? [] : undefined
        }
        isLoading={data.kind === "loading"}
        error={data.kind === "error" ? new Error(data.message) : null}
        onRetry={data.kind === "error" ? data.retry : undefined}
        getRowKey={(ticket) => ticket.id}
        onRowClick={onViewDetail}
        emptyTitle="لا توجد تذاكر مطابقة"
        emptyDescription="لم يتم العثور على تذاكر بناءً على معايير البحث والفلترة الحالية."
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
