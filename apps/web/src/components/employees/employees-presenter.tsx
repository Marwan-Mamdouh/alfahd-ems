"use client";

import { useMemo, useReducer, useRef, useState, type ChangeEvent } from "react";
import { Plus, Upload, Users } from "lucide-react";
import { TablePagination } from "@/components/shared/data-table/pagination";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { EmployeeFilter, EmployeeProps, EmployeeRow } from "@/phase2-handoff/interfaces";
import { departmentLabel, statusLabel } from "@/core/auth/employee-labels";
import { roleLabel } from "@/core/auth/role-labels";
import { EmployeeAttendanceHistory } from "@/components/attendance/employee-attendance-history";
import { EmployeeFilters, type EmployeeFiltersValue } from "./employee-filters";
import {
  EmployeeForm,
  getInitialEmployeeFormValues,
  type EmployeeFormValues,
} from "./employee-form";
import {
  EmployeeAvatar,
  EmployeeTable,
  type EmployeeRow as LegacyEmployeeRow,
} from "./employee-table";
import {
  validateEmployeePhotoFile,
  type EmployeeFormSubmitResult,
} from "./employee-adapters";
import type { EmployeeContainerExtras } from "./use-employees-controller";

export type EmployeesPresenterProps = EmployeeProps & Partial<EmployeeContainerExtras>;

export function adaptRowToLegacy(row: EmployeeRow): LegacyEmployeeRow {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone ?? null,
    department: row.department ?? "",
    role: row.role,
    warehouseId: row.assignedWarehouseId ?? null,
    warehouseName: row.warehouseName,
    photoUrl: row.photoUrl,
    status: row.status,
  };
}

export function adaptFiltersToLegacy(filter: EmployeeFilter): EmployeeFiltersValue {
  return {
    search: filter.q ?? "",
    department: filter.department ?? "",
    role: filter.role ?? "",
    status: filter.status ?? "",
  };
}

export function adaptLegacyFiltersToFilter(
  next: EmployeeFiltersValue,
  current: EmployeeFilter
): EmployeeFilter {
  return {
    ...current,
    q: next.search || undefined,
    department: next.department || undefined,
    role: next.role || undefined,
    status: next.status || undefined,
  };
}

export type PresenterModalState =
  | { kind: "closed" }
  | { kind: "create"; values: EmployeeFormValues; submitError: string | null }
  | { kind: "edit"; row: EmployeeRow; values: EmployeeFormValues; submitError: string | null }
  | { kind: "detail"; employeeId: string };

export type PresenterModalAction =
  | { type: "OPEN_CREATE" }
  | { type: "OPEN_EDIT"; row: EmployeeRow }
  | { type: "OPEN_DETAIL"; employeeId: string }
  | { type: "UPDATE_VALUES"; values: EmployeeFormValues }
  | { type: "SUBMIT_ERROR"; message: string; updatedRow?: EmployeeRow }
  | { type: "CLOSE" };

export function presenterModalReducer(
  state: PresenterModalState,
  action: PresenterModalAction
): PresenterModalState {
  switch (action.type) {
    case "OPEN_CREATE":
      return { kind: "create", values: getInitialEmployeeFormValues(null), submitError: null };
    case "OPEN_EDIT":
      return {
        kind: "edit",
        row: action.row,
        values: getInitialEmployeeFormValues(adaptRowToLegacy(action.row)),
        submitError: null,
      };
    case "OPEN_DETAIL":
      return { kind: "detail", employeeId: action.employeeId };
    case "UPDATE_VALUES":
      if (state.kind !== "create" && state.kind !== "edit") return state;
      return { ...state, values: action.values, submitError: null };
    case "SUBMIT_ERROR":
      if (state.kind === "edit" && action.updatedRow) {
        return {
          ...state,
          row: action.updatedRow,
          values:
            action.updatedRow.status !== state.row.status
              ? { ...state.values, statusReason: "" }
              : state.values,
          submitError: action.message,
        };
      }
      if (state.kind !== "create" && state.kind !== "edit") return state;
      return { ...state, submitError: action.message };
    case "CLOSE":
      return { kind: "closed" };
  }
}

export function EmployeesPresenter(props: EmployeesPresenterProps) {
  const {
    data,
    filter,
    capabilities,
    actions,
    createdPhotoRetry,
    onFilterChange,
    onPageChange,
    onPhoto,
  } = props;

  const warehouses = props.warehouses ?? [];
  const warehouseLookup = props.warehouseLookup ?? { kind: "empty" as const };
  const detail = props.detail ?? { kind: "empty" as const };
  const isFetching = props.isFetching ?? false;
  const onOpenDetail = props.onOpenDetail ?? (() => {});
  const onCloseDetail = props.onCloseDetail ?? (() => {});
  const onClearErrors = props.onClearErrors ?? (() => {});
  const onDismissCreatedPhotoRetry = props.onDismissCreatedPhotoRetry ?? (() => {});
  const onSubmitForm =
    props.onSubmitForm ??
    (async (): Promise<EmployeeFormSubmitResult> => ({
      ok: false,
      error: "تعذر حفظ التغييرات.",
    }));

  const [modal, dispatchModal] = useReducer(presenterModalReducer, { kind: "closed" });
  const [detailPhotoError, setDetailPhotoError] = useState<string | null>(null);
  const [showDetailAttendance, setShowDetailAttendance] = useState(false);
  const detailFileInputRef = useRef<HTMLInputElement>(null);

  const pageData = data.kind === "ready" ? data.value : null;
  const f1RowsById = useMemo(() => {
    const map = new Map<string, EmployeeRow>();
    if (pageData) {
      for (const row of pageData.items) {
        map.set(row.id, row);
      }
    }
    return map;
  }, [pageData]);

  const legacyRows = useMemo(
    () => (pageData ? pageData.items.map(adaptRowToLegacy) : []),
    [pageData]
  );

  const totalPages = pageData ? Math.max(1, Math.ceil(pageData.total / pageData.pageSize)) : 1;
  const detailRow = modal.kind === "detail" && detail.kind === "ready" ? detail.value : undefined;

  const closeModal = () => {
    if (modal.kind === "detail") onCloseDetail();
    onDismissCreatedPhotoRetry();
    onClearErrors();
    setDetailPhotoError(null);
    setShowDetailAttendance(false);
    dispatchModal({ type: "CLOSE" });
  };

  const openDetail = (employeeId: string) => {
    setDetailPhotoError(null);
    setShowDetailAttendance(false);
    onOpenDetail(employeeId);
    dispatchModal({ type: "OPEN_DETAIL", employeeId });
  };

  const handleDetailPhotoChange = async (
    employeeId: string,
    event: ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    const validationError = validateEmployeePhotoFile(file);
    if (validationError) {
      setDetailPhotoError(validationError);
      return;
    }

    setDetailPhotoError(null);
    try {
      await onPhoto(employeeId, file);
    } catch (error) {
      setDetailPhotoError(
        error instanceof Error ? error.message : "تعذر رفع الصورة الشخصية."
      );
    }
  };

  const handleFormSubmit = async (cleanedValues: EmployeeFormValues) => {
    if (modal.kind !== "create" && modal.kind !== "edit") return;
    const result = await onSubmitForm(
      cleanedValues,
      modal.kind === "edit" ? modal.row : null
    );
    dispatchModal(
      result.ok
        ? { type: "CLOSE" }
        : {
            type: "SUBMIT_ERROR",
            message: result.error,
            updatedRow: result.updatedRow,
          }
    );
  };

  const activeError = useMemo(() => {
    if (modal.kind === "create") {
      return modal.submitError ?? actions.create.error ?? actions.photo.error;
    }
    if (modal.kind === "edit") {
      return (
        modal.submitError ??
        actions.update.error ??
        actions.status.error ??
        actions.photo.error
      );
    }
    return null;
  }, [
    modal,
    actions.create.error,
    actions.update.error,
    actions.status.error,
    actions.photo.error,
  ]);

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
              {pageData?.total ?? 0} موظف
            </div>
            {capabilities.create && (
              <Button
                type="button"
                onClick={() => {
                  onDismissCreatedPhotoRetry();
                  onClearErrors();
                  dispatchModal({ type: "OPEN_CREATE" });
                }}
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
          <EmployeeFilters
            value={adaptFiltersToLegacy(filter)}
            hasExtraFilters={Boolean(filter.warehouse_id)}
            onChange={(next) => onFilterChange(adaptLegacyFiltersToFilter(next, filter))}
            onReset={() => onFilterChange({ page: 1, pageSize: filter.pageSize })}
          />

          {warehouseLookup.kind === "loading" && (
            <p className="text-xs text-muted-foreground">جارٍ تحميل المخازن...</p>
          )}
          {warehouseLookup.kind === "error" && (
            <div role="alert" className="flex items-center gap-3 text-sm text-destructive">
              <span>{warehouseLookup.message}</span>
              <Button type="button" onClick={warehouseLookup.retry}>
                إعادة المحاولة
              </Button>
            </div>
          )}

          <div className="max-w-xs">
            <select
              value={filter.warehouse_id ?? ""}
              onChange={(e) =>
                onFilterChange({ ...filter, warehouse_id: e.target.value || undefined })
              }
              aria-label="تصفية حسب المخزن"
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="">كل المخازن</option>
              {warehouses.map((wh) => (
                <option key={wh.id} value={wh.id}>
                  {wh.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="p-2 sm:p-4">
          <EmployeeTable
            employees={legacyRows}
            isLoading={data.kind === "loading"}
            error={data.kind === "error" ? new Error(data.message) : null}
            onRetry={data.kind === "error" ? data.retry : undefined}
            onEmployeeClick={(legacyRow) => {
              const row = f1RowsById.get(legacyRow.id);
              if (row && capabilities.edit) {
                onClearErrors();
                dispatchModal({ type: "OPEN_EDIT", row });
              } else {
                openDetail(legacyRow.id);
              }
            }}
            onEmployeeDetails={(legacyRow) => openDetail(legacyRow.id)}
          />

          {pageData && (
            <TablePagination
              page={pageData.page}
              totalPages={totalPages}
              total={pageData.total}
              onPageChange={onPageChange}
            />
          )}

          {isFetching && (
            <p className="mt-2 text-center text-xs text-muted-foreground">جارٍ التحديث...</p>
          )}
        </div>
      </div>

      <Dialog open={modal.kind === "create" || modal.kind === "edit"} onOpenChange={(open) => !open && closeModal()}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {modal.kind === "edit" ? "تعديل بيانات الموظف" : "إضافة موظف جديد"}
            </DialogTitle>
          </DialogHeader>
          {(modal.kind === "create" || modal.kind === "edit") && (
            <EmployeeForm
              employee={modal.kind === "edit" ? adaptRowToLegacy(modal.row) : null}
              warehouses={warehouses}
              values={modal.values}
              onValuesChange={(values) => {
                onClearErrors();
                dispatchModal({ type: "UPDATE_VALUES", values });
              }}
              onSubmit={handleFormSubmit}
              onCancel={closeModal}
              isSubmitting={
                actions.create.pending ||
                actions.update.pending ||
                actions.status.pending ||
                actions.photo.pending
              }
              externalError={activeError}
              canUploadPhoto={capabilities.uploadPhoto}
              currentPhotoUrl={modal.kind === "edit" ? modal.row.photoUrl : null}
              createdPhotoRetry={modal.kind === "create" ? createdPhotoRetry : null}
              onRetrySuccess={() => {
                onDismissCreatedPhotoRetry();
                onClearErrors();
                dispatchModal({ type: "CLOSE" });
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={modal.kind === "detail"} onOpenChange={(open) => !open && closeModal()}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>تفاصيل الموظف</DialogTitle>
          </DialogHeader>
          {detail.kind === "loading" && (
            <p className="py-4 text-sm text-muted-foreground">جارٍ تحميل البيانات...</p>
          )}
          {detail.kind === "error" && (
            <div className="py-4 text-sm text-destructive">
              <p>{detail.message}</p>
              <Button type="button" onClick={detail.retry}>
                إعادة المحاولة
              </Button>
            </div>
          )}
          {detail.kind === "empty" && (
            <p className="py-4 text-sm text-muted-foreground">لم يتم العثور على الموظف.</p>
          )}
          {detail.kind === "ready" && (
            <div className="space-y-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <EmployeeAvatar
                    photoUrl={detail.value.photoUrl}
                    name={detail.value.name}
                    size="lg"
                  />
                  <div>
                    <p className="text-lg font-semibold">{detail.value.name}</p>
                    <p dir="ltr" className="text-muted-foreground">
                      {detail.value.email}
                    </p>
                  </div>
                </div>
                {capabilities.uploadPhoto && (
                  <div>
                    <input
                      ref={detailFileInputRef}
                      type="file"
                      accept="image/jpeg,image/png"
                      aria-label="تحديث الصورة الشخصية"
                      disabled={actions.photo.pending}
                      onChange={(event) => void handleDetailPhotoChange(detail.value.id, event)}
                      className="hidden"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={actions.photo.pending}
                      onClick={() => detailFileInputRef.current?.click()}
                    >
                      <Upload className="h-4 w-4" />
                      {actions.photo.pending ? "جاري الرفع..." : "تحديث الصورة"}
                    </Button>
                  </div>
                )}
              </div>
              {(detailPhotoError || actions.photo.error) && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700"
                >
                  {detailPhotoError ?? actions.photo.error}
                </div>
              )}
              <dl className="grid grid-cols-2 gap-2 pt-2">
                <dt className="text-muted-foreground">القسم</dt>
                <dd>{departmentLabel(detail.value.department)}</dd>
                <dt className="text-muted-foreground">الدور</dt>
                <dd>{roleLabel(detail.value.role)}</dd>
                <dt className="text-muted-foreground">المخزن</dt>
                <dd>{detail.value.warehouseName ?? "—"}</dd>
                <dt className="text-muted-foreground">الحالة</dt>
                <dd>{statusLabel(detail.value.status)}</dd>
                <dt className="text-muted-foreground">تاريخ التوظيف</dt>
                <dd>{detail.value.hireDate ?? "—"}</dd>
              </dl>

              {props.detailAttendance && props.detailAttendance.capabilities.view && (
                <div className="space-y-3 border-t pt-4">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-foreground">سجل الحضور والانصراف</span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setShowDetailAttendance((prev) => !prev)}
                    >
                      {showDetailAttendance ? "إخفاء سجل الحضور" : "عرض سجل الحضور"}
                    </Button>
                  </div>
                  {showDetailAttendance && (
                    <EmployeeAttendanceHistory
                      {...props.detailAttendance}
                      employeeName={detail.value.name}
                      department={detail.value.department}
                    />
                  )}
                </div>
              )}
            </div>
          )}
          {capabilities.edit && detailRow && (
            <div className="mt-5 flex justify-end">
              <Button
                type="button"
                onClick={() => {
                  onCloseDetail();
                  onClearErrors();
                  dispatchModal({ type: "OPEN_EDIT", row: detailRow });
                }}
              >
                تعديل بيانات الموظف
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
