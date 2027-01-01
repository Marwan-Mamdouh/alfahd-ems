"use client";

import { useMemo, useState } from "react";
import { Camera, Edit, Eye, User, UserCheck } from "lucide-react";
import type { UserStatus } from "@alfahd/types";

import { DataTable } from "@/components/shared/data-table/data-table";
import { TablePagination } from "@/components/shared/data-table/pagination";
import type { ColumnDef } from "@/components/shared/data-table/types";
import { Button } from "@/components/ui/button";
import { departmentLabel } from "@/core/auth/employee-labels";
import { roleLabel } from "@/core/auth/role-labels";
import { sanitizePhotoUrl } from "@/lib/safe-photo-url";
import { EmployeeStatusBadge } from "./employee-status-badge";
import type {
  EmployeeCapabilities,
  EmployeeRow as ContractEmployeeRow,
  Page,
  Remote,
} from "./types";

/** @deprecated Legacy table row kept for `EmployeesPresenter` compatibility. */
export interface EmployeeRow {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  department: string;
  role: string;
  warehouseId: string | null;
  warehouseName: string | null;
  photoUrl?: string | null;
  status: UserStatus;
  statusChanges?: {
    from: EmployeeRow["status"];
    to: EmployeeRow["status"];
    reason: string;
    changedAt: string;
  }[];
}

export function EmployeeAvatar({
  photoUrl,
  name,
  size = "sm",
}: {
  photoUrl?: string | null;
  name: string;
  size?: "sm" | "lg" | "xl";
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const safePhotoUrl = sanitizePhotoUrl(photoUrl);
  const showImage = Boolean(safePhotoUrl && failedUrl !== safePhotoUrl);
  const sizeClass =
    size === "xl" ? "h-24 w-24" : size === "lg" ? "h-16 w-16" : "h-9 w-9";
  const iconClass =
    size === "xl" ? "h-10 w-10" : size === "lg" ? "h-8 w-8" : "h-4 w-4";

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-slate-200 bg-muted text-muted-foreground ${sizeClass}`}
    >
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={safePhotoUrl!}
          alt={name}
          onError={() => setFailedUrl(safePhotoUrl)}
          className="h-full w-full object-cover"
        />
      ) : (
        <User
          data-testid="employee-photo-fallback"
          aria-hidden="true"
          className={iconClass}
        />
      )}
    </span>
  );
}

export interface EmployeeTableLegacyProps {
  employees: EmployeeRow[];
  isLoading?: boolean;
  error?: Error | null;
  onRetry?: () => void;
  onEmployeeClick?: (employee: EmployeeRow) => void;
  /** Opens the read-only detail view; the name cell is the affordance. */
  onEmployeeDetails?: (employee: EmployeeRow) => void;
}

export interface EmployeeTableContractProps {
  data: Remote<Page<ContractEmployeeRow>>;
  capabilities?: Partial<EmployeeCapabilities>;
  onPageChange?: (page: number) => void;
  onViewDetail?: (employee: ContractEmployeeRow) => void;
  onEdit?: (employee: ContractEmployeeRow) => void;
  onChangeStatus?: (employee: ContractEmployeeRow) => void;
  onUploadPhoto?: (employee: ContractEmployeeRow) => void;
}

export type EmployeeTableProps = EmployeeTableLegacyProps | EmployeeTableContractProps;

function isContractMode(props: EmployeeTableProps): props is EmployeeTableContractProps {
  return "data" in props;
}

function LegacyEmployeeTable({
  employees,
  isLoading = false,
  error,
  onRetry,
  onEmployeeClick,
  onEmployeeDetails,
}: EmployeeTableLegacyProps) {
  const columns = useMemo<ColumnDef<EmployeeRow>[]>(
    () => [
      {
        key: "name",
        header: "اسم الموظف",
        className: "font-semibold",
        render: (row) => (
          <div className="flex items-center gap-3">
            <EmployeeAvatar photoUrl={row.photoUrl} name={row.name} size="sm" />
            {onEmployeeDetails ? (
              <button
                type="button"
                aria-label={`تفاصيل ${row.name}`}
                className="text-right font-semibold text-teal-700 hover:underline"
                onClick={(event) => {
                  event.stopPropagation();
                  onEmployeeDetails(row);
                }}
              >
                {row.name}
              </button>
            ) : (
              <span>{row.name}</span>
            )}
          </div>
        ),
      },
      {
        key: "email",
        header: "البريد الإلكتروني",
      },
      {
        key: "phone",
        header: "رقم الهاتف",
        hideOnMobile: true,
        render: (row) => row.phone || "—",
      },
      {
        key: "department",
        header: "القسم",
      },
      {
        key: "role",
        header: "الدور",
        hideOnMobile: true,
      },
      {
        key: "warehouseName",
        header: "المخزن",
        hideOnMobile: true,
        render: (row) => row.warehouseName || "—",
      },
      {
        key: "status",
        header: "الحالة",
        render: (row) => <EmployeeStatusBadge status={row.status} />,
      },
    ],
    [onEmployeeDetails]
  );

  return (
    <DataTable
      columns={columns}
      data={employees}
      isLoading={isLoading}
      error={error}
      onRetry={onRetry}
      getRowKey={(employee) => employee.id}
      onRowClick={onEmployeeClick}
      emptyTitle="لا يوجد موظفون"
      emptyDescription="لم تتم إضافة أي موظفين حتى الآن."
    />
  );
}

function ContractEmployeeTable({
  data,
  capabilities,
  onPageChange,
  onViewDetail,
  onEdit,
  onChangeStatus,
  onUploadPhoto,
}: EmployeeTableContractProps) {
  const canEdit = capabilities?.edit ?? Boolean(onEdit);
  const canChangeStatus = capabilities?.changeStatus ?? Boolean(onChangeStatus);
  const canUploadPhoto = capabilities?.uploadPhoto ?? Boolean(onUploadPhoto);
  const showActions =
    Boolean(onViewDetail) ||
    (canEdit && Boolean(onEdit)) ||
    (canChangeStatus && Boolean(onChangeStatus)) ||
    (canUploadPhoto && Boolean(onUploadPhoto));

  const columns = useMemo<ColumnDef<ContractEmployeeRow>[]>(() => {
    const base: ColumnDef<ContractEmployeeRow>[] = [
      {
        key: "name",
        header: "اسم الموظف",
        className: "font-semibold",
        render: (row) => (
          <div className="flex items-center gap-3">
            <EmployeeAvatar photoUrl={row.photoUrl} name={row.name} size="sm" />
            {onViewDetail ? (
              <button
                type="button"
                aria-label={`تفاصيل ${row.name}`}
                className="text-right font-semibold text-teal-700 hover:underline"
                onClick={(event) => {
                  event.stopPropagation();
                  onViewDetail(row);
                }}
              >
                {row.name}
              </button>
            ) : (
              <span>{row.name}</span>
            )}
          </div>
        ),
      },
      {
        key: "email",
        header: "البريد الإلكتروني",
      },
      {
        key: "phone",
        header: "رقم الهاتف",
        hideOnMobile: true,
        render: (row) => row.phone || "—",
      },
      {
        key: "department",
        header: "القسم",
        render: (row) => departmentLabel(row.department),
      },
      {
        key: "role",
        header: "الدور",
        hideOnMobile: true,
        render: (row) => roleLabel(row.role),
      },
      {
        key: "warehouseName",
        header: "المخزن",
        hideOnMobile: true,
        render: (row) => row.warehouseName || "—",
      },
      {
        key: "status",
        header: "الحالة",
        render: (row) => <EmployeeStatusBadge status={row.status} />,
      },
    ];

    if (showActions) {
      base.push({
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
              >
                <Eye className="h-4 w-4" />
              </Button>
            )}
            {canEdit && onEdit && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={`تعديل ${row.name}`}
                onClick={() => onEdit(row)}
              >
                <Edit className="h-4 w-4" />
              </Button>
            )}
            {canChangeStatus && onChangeStatus && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={`تغيير حالة ${row.name}`}
                onClick={() => onChangeStatus(row)}
              >
                <UserCheck className="h-4 w-4" />
              </Button>
            )}
            {canUploadPhoto && onUploadPhoto && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={`تحديث صورة ${row.name}`}
                onClick={() => onUploadPhoto(row)}
              >
                <Camera className="h-4 w-4" />
              </Button>
            )}
          </div>
        ),
      });
    }

    return base;
  }, [
    canChangeStatus,
    canEdit,
    canUploadPhoto,
    onChangeStatus,
    onEdit,
    onUploadPhoto,
    onViewDetail,
    showActions,
  ]);

  const pageData = data.kind === "ready" ? data.value : null;
  const totalPages = pageData ? Math.max(1, Math.ceil(pageData.total / pageData.pageSize)) : 1;

  return (
    <div>
      <DataTable
        columns={columns}
        data={pageData ? [...pageData.items] : []}
        isLoading={data.kind === "loading"}
        error={data.kind === "error" ? new Error(data.message) : null}
        onRetry={data.kind === "error" ? data.retry : undefined}
        getRowKey={(employee) => employee.id}
        onRowClick={onViewDetail}
        emptyTitle="لا يوجد موظفون"
        emptyDescription="لم تتم إضافة أي موظفين حتى الآن."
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

export function EmployeeTable(props: EmployeeTableProps) {
  if (isContractMode(props)) {
    return <ContractEmployeeTable {...props} />;
  }
  return <LegacyEmployeeTable {...props} />;
}
