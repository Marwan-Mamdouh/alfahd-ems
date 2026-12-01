"use client";

import { useMemo, useState } from "react";
import { User } from "lucide-react";
import type { UserStatus } from "@alfahd/types";

import { DataTable } from "@/components/shared/data-table/data-table";
import type { ColumnDef } from "@/components/shared/data-table/types";
import { EmployeeStatusBadge } from "./employee-status-badge";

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
  size?: "sm" | "lg";
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const showImage = Boolean(photoUrl && failedUrl !== photoUrl);
  const sizeClass = size === "lg" ? "h-16 w-16" : "h-9 w-9";
  const iconClass = size === "lg" ? "h-8 w-8" : "h-4 w-4";

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-slate-200 bg-muted text-muted-foreground ${sizeClass}`}
    >
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={photoUrl!}
          alt={name}
          onError={() => setFailedUrl(photoUrl ?? null)}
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

interface EmployeeTableProps {
  employees: EmployeeRow[];
  isLoading?: boolean;
  error?: Error | null;
  onRetry?: () => void;
  onEmployeeClick?: (employee: EmployeeRow) => void;
  /** Opens the read-only detail view; the name cell is the affordance. */
  onEmployeeDetails?: (employee: EmployeeRow) => void;
}

export function EmployeeTable({
  employees,
  isLoading = false,
  error,
  onRetry,
  onEmployeeClick,
  onEmployeeDetails,
}: EmployeeTableProps) {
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
