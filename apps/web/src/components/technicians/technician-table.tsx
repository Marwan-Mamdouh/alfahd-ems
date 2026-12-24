"use client";

import { useMemo } from "react";
import { ArrowLeftRight, Eye, UserPlus } from "lucide-react";
import { UserStatus } from "@alfahd/types";
import { EmployeeAvatar } from "@/components/employees/employee-table";
import { DataTable } from "@/components/shared/data-table/data-table";
import { TablePagination } from "@/components/shared/data-table/pagination";
import type { ColumnDef } from "@/components/shared/data-table/types";
import { Button } from "@/components/ui/button";
import type {
  Page,
  Remote,
  TechnicianCapabilities,
  TechnicianOperationRow,
} from "@/phase3-proposal/contracts";
import { TechnicianCheckInBadge, TechnicianStatusBadge } from "./technician-availability-badge";

export interface TechnicianTableProps {
  data: Remote<Page<TechnicianOperationRow>>;
  capabilities?: Partial<TechnicianCapabilities>;
  onPageChange?: (page: number) => void;
  onViewDetail?: (tech: TechnicianOperationRow) => void;
  onAssignTicket?: (tech: TechnicianOperationRow) => void;
  onRedistribute?: (tech: TechnicianOperationRow) => void;
}

export function TechnicianTable({
  data,
  capabilities,
  onPageChange,
  onViewDetail,
  onAssignTicket,
  onRedistribute,
}: TechnicianTableProps) {
  const canAssign = capabilities?.assignTicket === true && Boolean(onAssignTicket);
  const canRedistribute = capabilities?.redistribute === true && Boolean(onRedistribute);

  const columns = useMemo<ColumnDef<TechnicianOperationRow>[]>(
    () => [
      {
        key: "name",
        header: "الفني",
        render: (row) => (
          <div className="flex items-center gap-3">
            <EmployeeAvatar photoUrl={row.photoUrl} name={row.name} size="sm" />
            {onViewDetail ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onViewDetail(row);
                }}
                className="text-start font-semibold text-teal-700 hover:underline dark:text-teal-400"
                data-testid={`technician-open-${row.id}`}
              >
                {row.name}
              </button>
            ) : (
              <span className="font-semibold">{row.name}</span>
            )}
          </div>
        ),
      },
      {
        key: "assignedWarehouseName",
        header: "المخزن المربوط",
        hideOnMobile: true,
        render: (row) => (
          <span className="text-xs text-muted-foreground">{row.assignedWarehouseName ?? "—"}</span>
        ),
      },
      {
        key: "status",
        header: "حالة التوظيف",
        render: (row) => <TechnicianStatusBadge status={row.status} />,
      },
      {
        key: "checkInState",
        header: "الحضور اليوم",
        hideOnMobile: true,
        render: (row) => <TechnicianCheckInBadge state={row.checkInState} />,
      },
      {
        key: "assignedTicketsCount",
        header: "التذاكر المعيّنة",
        render: (row) => (
          <div className="text-xs">
            <span className="font-bold text-foreground">{row.assignedTicketsCount}</span>
            {row.inProgressTicketNumber && (
              <span
                dir="ltr"
                className="ms-2 rounded bg-indigo-50 px-1.5 py-0.5 font-mono text-[11px] text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300"
              >
                {row.inProgressTicketNumber}
              </span>
            )}
          </div>
        ),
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
                data-testid={`technician-detail-btn-${row.id}`}
              >
                <Eye className="size-4" aria-hidden="true" />
              </Button>
            )}
            {canAssign && row.status === UserStatus.ACTIVE && onAssignTicket && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={`تعيين تذكرة للفني ${row.name}`}
                onClick={() => onAssignTicket(row)}
                data-testid={`technician-assign-btn-${row.id}`}
              >
                <UserPlus className="size-4 text-teal-600" aria-hidden="true" />
              </Button>
            )}
            {canRedistribute &&
              (row.status === UserStatus.ACTIVE ||
                (row.status === UserStatus.ON_LEAVE && row.assignedTicketsCount > 0)) &&
              onRedistribute && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={`إعادة توزيع تذاكر ${row.name}`}
                  onClick={() => onRedistribute(row)}
                  data-testid={`technician-redistribute-btn-${row.id}`}
                >
                  <ArrowLeftRight className="size-4 text-amber-600" aria-hidden="true" />
                </Button>
              )}
          </div>
        ),
      },
    ],
    [canAssign, canRedistribute, onAssignTicket, onRedistribute, onViewDetail]
  );

  const pageData = data.kind === "ready" ? data.value : null;
  const totalPages = pageData ? Math.max(1, Math.ceil(pageData.total / pageData.pageSize)) : 1;

  return (
    <div data-testid="technician-table-wrapper">
      <DataTable
        columns={columns}
        data={
          data.kind === "ready" ? [...data.value.items] : data.kind === "empty" ? [] : undefined
        }
        isLoading={data.kind === "loading"}
        error={data.kind === "error" ? new Error(data.message) : null}
        onRetry={data.kind === "error" ? data.retry : undefined}
        getRowKey={(t) => t.id}
        onRowClick={onViewDetail}
        emptyTitle="لا يوجد فنيون مطابقون"
        emptyDescription="لم يتم العثور على فنيين بناءً على معايير البحث الحالية."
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
