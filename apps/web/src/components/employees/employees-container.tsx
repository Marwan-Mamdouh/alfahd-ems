"use client";

import { useMemo, useState, type ComponentType, type FormEvent } from "react";
import { DEPARTMENTS, Role, USER_STATUSES, type Department, type UserStatus } from "@alfahd/types";
import { Loader2, Pencil, Plus, RefreshCw, Search, ShieldAlert, Users, X } from "lucide-react";
import { DataTable } from "@/components/shared/data-table/data-table";
import { TablePagination } from "@/components/shared/data-table/pagination";
import type { ColumnDef } from "@/components/shared/data-table/types";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { roleLabel } from "@/core/auth/role-labels";
import type {
  CreateEmployeeDto,
  UpdateEmployeeDto,
  UpdateEmployeeStatusDto,
} from "@/core/api/types";
import type { EmployeeProps, EmployeeRow } from "@/phase2-handoff/interfaces";
import { useEmployeesController } from "./use-employees-controller";

const DEPARTMENT_LABELS: Record<Department, string> = {
  WAREHOUSE: "المخازن",
  TECHNICAL: "الفنيون",
  CUSTOMER_SERVICE: "خدمة العملاء",
  MANAGEMENT: "الإدارة",
};

const STATUS_META: Record<UserStatus, { label: string; badgeClass: string; dotClass: string }> = {
  ACTIVE: {
    label: "نشط",
    badgeClass:
      "border-teal-200 bg-teal-50 text-teal-700 dark:border-teal-900 dark:bg-teal-950/50 dark:text-teal-300",
    dotClass: "bg-teal-600",
  },
  ON_LEAVE: {
    label: "في إجازة",
    badgeClass:
      "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-300",
    dotClass: "bg-amber-500",
  },
  INACTIVE: {
    label: "غير نشط",
    badgeClass:
      "border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300",
    dotClass: "bg-red-500",
  },
};

export interface EmployeesContainerProps {
  /** Optional F1 presenter component implementing the frozen `EmployeeProps` contract. */
  Presenter?: ComponentType<EmployeeProps>;
}

export function EmployeesContainer({ Presenter }: EmployeesContainerProps) {
  const controller = useEmployeesController();

  if (Presenter) {
    return <Presenter {...controller} />;
  }

  return <EmployeesDashboardView {...controller} />;
}

type ActiveModal =
  | { kind: "closed" }
  | { kind: "create" }
  | { kind: "edit"; employee: EmployeeRow }
  | { kind: "status"; employee: EmployeeRow };

function EmployeesDashboardView(
  props: ReturnType<typeof useEmployeesController>
) {
  const {
    data,
    filter,
    capabilities,
    actions,
    onFilterChange,
    onPageChange,
    onCreate,
    onUpdate,
    onStatus,
    warehouses,
    isFetching,
  } = props;

  const [modal, setModal] = useState<ActiveModal>({ kind: "closed" });

  // Create form state (kept in local state so failed writes preserve input)
  const [createValues, setCreateValues] = useState<{
    name: string;
    email: string;
    role: Role;
    department: Department | "";
    phone: string;
    nationalId: string;
    hireDate: string;
    assignedWarehouseId: string;
  }>({
    name: "",
    email: "",
    role: Role.TECHNICIAN,
    department: "",
    phone: "",
    nationalId: "",
    hireDate: "",
    assignedWarehouseId: "",
  });

  // Edit form state (editable metadata only)
  const [editValues, setEditValues] = useState<{
    name: string;
    department: Department | "";
    phone: string;
    hireDate: string;
    assignedWarehouseId: string;
  }>({
    name: "",
    department: "",
    phone: "",
    hireDate: "",
    assignedWarehouseId: "",
  });

  // Status form state (independent from profile metadata edits)
  const [statusValues, setStatusValues] = useState<UpdateEmployeeStatusDto>({
    status: "ACTIVE",
    reason: "",
  });
  const [localError, setLocalError] = useState<string | null>(null);

  const openCreateModal = () => {
    setLocalError(null);
    setCreateValues({
      name: "",
      email: "",
      role: Role.TECHNICIAN,
      department: "",
      phone: "",
      nationalId: "",
      hireDate: "",
      assignedWarehouseId: "",
    });
    setModal({ kind: "create" });
  };

  const openEditModal = (employee: EmployeeRow) => {
    setLocalError(null);
    setEditValues({
      name: employee.name,
      department: employee.department ?? "",
      phone: employee.phone ?? "",
      hireDate: employee.hireDate ? employee.hireDate.slice(0, 10) : "",
      assignedWarehouseId: employee.assignedWarehouseId ?? "",
    });
    setModal({ kind: "edit", employee });
  };

  const openStatusModal = (employee: EmployeeRow) => {
    setLocalError(null);
    setStatusValues({
      status: employee.status,
      reason: "",
    });
    setModal({ kind: "status", employee });
  };

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (!createValues.name.trim() || !createValues.email.trim()) {
      setLocalError("يرجى إدخال الاسم والبريد الإلكتروني.");
      return;
    }
    const dto: CreateEmployeeDto = {
      name: createValues.name.trim(),
      email: createValues.email.trim().toLowerCase(),
      role: createValues.role,
      ...(createValues.department ? { department: createValues.department } : {}),
      ...(createValues.phone.trim() ? { phone: createValues.phone.trim() } : {}),
      ...(createValues.nationalId.trim() ? { nationalId: createValues.nationalId.trim() } : {}),
      ...(createValues.hireDate ? { hireDate: createValues.hireDate } : {}),
      ...(createValues.assignedWarehouseId
        ? { assignedWarehouseId: createValues.assignedWarehouseId }
        : {}),
    };
    try {
      await onCreate(dto);
      setModal({ kind: "closed" });
    } catch {
      // Error surfaced via actions.create.error; keep modal open to preserve input.
    }
  };

  const handleEditSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (modal.kind !== "edit") return;
    setLocalError(null);
    if (!editValues.name.trim()) {
      setLocalError("يرجى إدخال اسم الموظف.");
      return;
    }
    const dto: UpdateEmployeeDto = {
      name: editValues.name.trim(),
      ...(editValues.department ? { department: editValues.department } : {}),
      ...(editValues.phone.trim() ? { phone: editValues.phone.trim() } : {}),
      ...(editValues.hireDate ? { hireDate: editValues.hireDate } : {}),
      ...(editValues.assignedWarehouseId
        ? { assignedWarehouseId: editValues.assignedWarehouseId }
        : {}),
    };
    try {
      await onUpdate(modal.employee.id, dto);
      setModal({ kind: "closed" });
    } catch {
      // Error surfaced via actions.update.error; keep modal open to preserve input.
    }
  };

  const handleStatusSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (modal.kind !== "status") return;
    setLocalError(null);
    if (!statusValues.reason.trim()) {
      setLocalError("سبب تغيير الحالة مطلوب.");
      return;
    }
    try {
      await onStatus(modal.employee.id, {
        status: statusValues.status,
        reason: statusValues.reason.trim(),
      });
      setModal({ kind: "closed" });
    } catch {
      // Error surfaced via actions.status.error; keep modal open to preserve input.
    }
  };

  const columns = useMemo<ColumnDef<EmployeeRow>[]>(
    () => [
      {
        key: "name",
        header: "اسم الموظف",
        className: "font-semibold text-slate-800 dark:text-slate-100",
      },
      {
        key: "email",
        header: "البريد الإلكتروني",
      },
      {
        key: "role",
        header: "الدور",
        render: (row) => roleLabel(row.role),
      },
      {
        key: "department",
        header: "القسم",
        hideOnMobile: true,
        render: (row) => (row.department ? DEPARTMENT_LABELS[row.department] : "—"),
      },
      {
        key: "warehouseName",
        header: "المخزن",
        hideOnMobile: true,
        render: (row) => row.warehouseName ?? "—",
      },
      {
        key: "status",
        header: "الحالة",
        render: (row) => {
          const meta = STATUS_META[row.status];
          return (
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${meta.badgeClass}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
              {meta.label}
            </span>
          );
        },
      },
      {
        key: "actions",
        header: "إجراءات",
        render: (row) => (
          <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
            {capabilities.edit && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => openEditModal(row)}
                aria-label={`تعديل ${row.name}`}
              >
                <Pencil className="h-3.5 w-3.5" />
                تعديل
              </Button>
            )}
            {capabilities.changeStatus && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => openStatusModal(row)}
                aria-label={`تغيير حالة ${row.name}`}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                الحالة
              </Button>
            )}
          </div>
        ),
      },
    ],
    [capabilities.changeStatus, capabilities.edit]
  );

  const pageData = data.kind === "ready" ? data.value : null;
  const totalCount = pageData?.total ?? 0;
  const totalPages = pageData ? Math.max(1, Math.ceil(pageData.total / pageData.pageSize)) : 1;
  const hasFilters = Boolean(
    filter.q || filter.role || filter.department || filter.status || filter.warehouse_id
  );

  const selectClass =
    "h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

  return (
    <div className="space-y-6">
      <div className="relative overflow-hidden rounded-2xl border border-teal-100 bg-gradient-to-l from-teal-700 via-teal-600 to-teal-500 px-6 py-7 text-white shadow-sm">
        <div className="relative z-10 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15 backdrop-blur-sm">
              <Users className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold">الموظفون</h1>
              <p className="mt-1 text-sm text-teal-50/80">
                إدارة بيانات الموظفين والأقسام والحالات الوظيفية
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="w-fit rounded-full bg-white/15 px-3 py-1 text-sm font-semibold backdrop-blur-sm">
              {totalCount} موظف
            </div>
            {capabilities.create && (
              <Button
                type="button"
                onClick={openCreateModal}
                className="bg-white text-teal-700 hover:bg-teal-50"
              >
                <Plus className="h-4 w-4" />
                إضافة موظف
              </Button>
            )}
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-teal-100/80 bg-card shadow-sm">
        <div className="space-y-3 border-b border-teal-100/70 px-5 py-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="relative">
              <Search className="pointer-events-none absolute right-3 top-3 h-4 w-4 text-muted-foreground" />
              <Input
                type="search"
                value={filter.q ?? ""}
                onChange={(e) => onFilterChange({ ...filter, q: e.target.value || undefined })}
                placeholder="بحث بالاسم أو البريد..."
                aria-label="البحث عن موظف"
                className="pr-9"
              />
            </div>

            <select
              value={filter.department ?? ""}
              onChange={(e) =>
                onFilterChange({
                  ...filter,
                  department: (e.target.value as Department) || undefined,
                })
              }
              aria-label="تصفية حسب القسم"
              className={selectClass}
            >
              <option value="">كل الأقسام</option>
              {DEPARTMENTS.map((dept) => (
                <option key={dept} value={dept}>
                  {DEPARTMENT_LABELS[dept]}
                </option>
              ))}
            </select>

            <select
              value={filter.role ?? ""}
              onChange={(e) =>
                onFilterChange({
                  ...filter,
                  role: (e.target.value as Role) || undefined,
                })
              }
              aria-label="تصفية حسب الدور"
              className={selectClass}
            >
              <option value="">كل الأدوار</option>
              {Object.values(Role).map((roleValue) => (
                <option key={roleValue} value={roleValue}>
                  {roleLabel(roleValue)}
                </option>
              ))}
            </select>

            <select
              value={filter.status ?? ""}
              onChange={(e) =>
                onFilterChange({
                  ...filter,
                  status: (e.target.value as UserStatus) || undefined,
                })
              }
              aria-label="تصفية حسب الحالة"
              className={selectClass}
            >
              <option value="">كل الحالات</option>
              {USER_STATUSES.map((statusValue) => (
                <option key={statusValue} value={statusValue}>
                  {STATUS_META[statusValue].label}
                </option>
              ))}
            </select>

            <select
              value={filter.warehouse_id ?? ""}
              onChange={(e) =>
                onFilterChange({
                  ...filter,
                  warehouse_id: e.target.value || undefined,
                })
              }
              aria-label="تصفية حسب المخزن"
              className={selectClass}
            >
              <option value="">كل المخازن</option>
              {warehouses.map((wh) => (
                <option key={wh.id} value={wh.id}>
                  {wh.name}
                </option>
              ))}
            </select>
          </div>

          {hasFilters && (
            <div className="flex justify-end">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onFilterChange({ pageSize: filter.pageSize })}
              >
                <X className="h-4 w-4" />
                مسح الفلاتر
              </Button>
            </div>
          )}
        </div>

        <div className="p-2 sm:p-4">
          <DataTable
            columns={columns}
            data={pageData ? [...pageData.items] : []}
            isLoading={data.kind === "loading"}
            error={data.kind === "error" ? new Error(data.message) : null}
            onRetry={data.kind === "error" ? data.retry : undefined}
            getRowKey={(row) => row.id}
            emptyTitle="لا يوجد موظفون"
            emptyDescription="لم يتم العثور على موظفين مطابقين لمعايير البحث الحالية."
          />

          {pageData && (
            <TablePagination
              page={pageData.page}
              totalPages={totalPages}
              total={pageData.total}
              onPageChange={onPageChange}
            />
          )}

          {isFetching && data.kind !== "loading" && (
            <p className="mt-2 text-center text-xs text-muted-foreground">جارٍ التحديث...</p>
          )}
        </div>
      </div>

      {/* Create Employee Dialog */}
      <Dialog
        open={modal.kind === "create"}
        onOpenChange={(open) => !open && setModal({ kind: "closed" })}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>إضافة موظف جديد</DialogTitle>
            <DialogDescription>أدخل بيانات الموظف الأساسية لإنشاء الحساب.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateSubmit} className="space-y-4">
            {(localError || actions.create.error) && (
              <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                <span>{localError ?? actions.create.error}</span>
              </div>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="create-name">الاسم</Label>
                <Input
                  id="create-name"
                  value={createValues.name}
                  onChange={(e) => setCreateValues((p) => ({ ...p, name: e.target.value }))}
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="create-email">البريد الإلكتروني</Label>
                <Input
                  id="create-email"
                  type="email"
                  value={createValues.email}
                  onChange={(e) => setCreateValues((p) => ({ ...p, email: e.target.value }))}
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="create-role">الدور</Label>
                <select
                  id="create-role"
                  value={createValues.role}
                  onChange={(e) =>
                    setCreateValues((p) => ({ ...p, role: e.target.value as Role }))
                  }
                  className={selectClass}
                >
                  {Object.values(Role).map((roleValue) => (
                    <option key={roleValue} value={roleValue}>
                      {roleLabel(roleValue)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="create-department">القسم</Label>
                <select
                  id="create-department"
                  value={createValues.department}
                  onChange={(e) =>
                    setCreateValues((p) => ({
                      ...p,
                      department: (e.target.value as Department) || "",
                    }))
                  }
                  className={selectClass}
                >
                  <option value="">تلقائي حسب الدور</option>
                  {DEPARTMENTS.map((dept) => (
                    <option key={dept} value={dept}>
                      {DEPARTMENT_LABELS[dept]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="create-phone">رقم الهاتف</Label>
                <Input
                  id="create-phone"
                  value={createValues.phone}
                  onChange={(e) => setCreateValues((p) => ({ ...p, phone: e.target.value }))}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="create-national-id">الرقم القومي</Label>
                <Input
                  id="create-national-id"
                  value={createValues.nationalId}
                  onChange={(e) => setCreateValues((p) => ({ ...p, nationalId: e.target.value }))}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="create-hire-date">تاريخ التعيين</Label>
                <Input
                  id="create-hire-date"
                  type="date"
                  value={createValues.hireDate}
                  onChange={(e) => setCreateValues((p) => ({ ...p, hireDate: e.target.value }))}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="create-warehouse">المخزن</Label>
                <select
                  id="create-warehouse"
                  value={createValues.assignedWarehouseId}
                  onChange={(e) =>
                    setCreateValues((p) => ({ ...p, assignedWarehouseId: e.target.value }))
                  }
                  className={selectClass}
                >
                  <option value="">بدون مخزن</option>
                  {warehouses.map((wh) => (
                    <option key={wh.id} value={wh.id}>
                      {wh.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setModal({ kind: "closed" })}
              >
                إلغاء
              </Button>
              <Button type="submit" disabled={actions.create.pending}>
                {actions.create.pending && <Loader2 className="h-4 w-4 animate-spin" />}
                حفظ الموظف
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Employee Metadata Dialog */}
      <Dialog
        open={modal.kind === "edit"}
        onOpenChange={(open) => !open && setModal({ kind: "closed" })}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>تعديل بيانات الموظف</DialogTitle>
            <DialogDescription>
              تحديث البيانات القابلة للتعديل فقط (البريد والدور والرقم القومي ثابتة).
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleEditSubmit} className="space-y-4">
            {(localError || actions.update.error) && (
              <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                <span>{localError ?? actions.update.error}</span>
              </div>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="edit-name">الاسم</Label>
                <Input
                  id="edit-name"
                  value={editValues.name}
                  onChange={(e) => setEditValues((p) => ({ ...p, name: e.target.value }))}
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-department">القسم</Label>
                <select
                  id="edit-department"
                  value={editValues.department}
                  onChange={(e) =>
                    setEditValues((p) => ({
                      ...p,
                      department: (e.target.value as Department) || "",
                    }))
                  }
                  className={selectClass}
                >
                  <option value="">—</option>
                  {DEPARTMENTS.map((dept) => (
                    <option key={dept} value={dept}>
                      {DEPARTMENT_LABELS[dept]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-phone">رقم الهاتف</Label>
                <Input
                  id="edit-phone"
                  value={editValues.phone}
                  onChange={(e) => setEditValues((p) => ({ ...p, phone: e.target.value }))}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-hire-date">تاريخ التعيين</Label>
                <Input
                  id="edit-hire-date"
                  type="date"
                  value={editValues.hireDate}
                  onChange={(e) => setEditValues((p) => ({ ...p, hireDate: e.target.value }))}
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="edit-warehouse">المخزن</Label>
                <select
                  id="edit-warehouse"
                  value={editValues.assignedWarehouseId}
                  onChange={(e) =>
                    setEditValues((p) => ({ ...p, assignedWarehouseId: e.target.value }))
                  }
                  className={selectClass}
                >
                  <option value="">بدون مخزن</option>
                  {warehouses.map((wh) => (
                    <option key={wh.id} value={wh.id}>
                      {wh.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setModal({ kind: "closed" })}
              >
                إلغاء
              </Button>
              <Button type="submit" disabled={actions.update.pending}>
                {actions.update.pending && <Loader2 className="h-4 w-4 animate-spin" />}
                حفظ التعديلات
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Change Status Dialog */}
      <Dialog
        open={modal.kind === "status"}
        onOpenChange={(open) => !open && setModal({ kind: "closed" })}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>تغيير حالة الموظف</DialogTitle>
            <DialogDescription>
              يجب توضيح سبب تغيير الحالة الوظيفية.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleStatusSubmit} className="space-y-4">
            {(localError || actions.status.error) && (
              <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                <span>{localError ?? actions.status.error}</span>
              </div>
            )}
            <div className="space-y-1">
              <Label htmlFor="status-select">الحالة الجديدة</Label>
              <select
                id="status-select"
                value={statusValues.status}
                onChange={(e) =>
                  setStatusValues((p) => ({ ...p, status: e.target.value as UserStatus }))
                }
                className={selectClass}
              >
                {USER_STATUSES.map((statusValue) => (
                  <option key={statusValue} value={statusValue}>
                    {STATUS_META[statusValue].label}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="status-reason">السبب</Label>
              <Input
                id="status-reason"
                value={statusValues.reason}
                onChange={(e) => setStatusValues((p) => ({ ...p, reason: e.target.value }))}
                placeholder="أدخل سبب تغيير الحالة..."
                required
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setModal({ kind: "closed" })}
              >
                إلغاء
              </Button>
              <Button type="submit" disabled={actions.status.pending}>
                {actions.status.pending && <Loader2 className="h-4 w-4 animate-spin" />}
                تأكيد التغيير
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
