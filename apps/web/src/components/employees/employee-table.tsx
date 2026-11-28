"use client";

import { useMemo } from "react";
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
  status: UserStatus;
  statusChanges?: {
    from: EmployeeRow["status"];
    to: EmployeeRow["status"];
    reason: string;
    changedAt: string;
  }[];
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
        render: (row) =>
          onEmployeeDetails ? (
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
            row.name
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
