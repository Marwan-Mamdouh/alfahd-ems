"use client";

import { useCallback, useRef, useState, type FormEvent } from "react";
import { Info, Loader2, ShieldAlert, UserCheck, X } from "lucide-react";
import { USER_STATUSES, type UserStatus } from "@alfahd/types";

import { Button } from "@/components/ui/button";
import { statusLabel } from "@/core/auth/employee-labels";
import { SELECT_FIELD_CLASS, useDialogA11y } from "./employee-form-helpers";
import { EmployeeStatusBadge } from "./employee-status-badge";
import type { EmployeeRow, Mutation, UpdateEmployeeStatusDto } from "./types";

export interface EmployeeStatusDialogProps {
  employee: EmployeeRow | null;
  isOpen: boolean;
  initialNewStatus?: UserStatus;
  mutation?: Mutation<UpdateEmployeeStatusDto>;
  isSubmitting?: boolean;
  errorMessage?: string | null;
  onClose: () => void;
  onSubmit: (value: UpdateEmployeeStatusDto) => Promise<void> | void;
}

function resolveDefaultStatus(employee: EmployeeRow, initialNewStatus?: UserStatus): UserStatus {
  if (initialNewStatus) return initialNewStatus;
  return employee.status === "ACTIVE" ? "ON_LEAVE" : "ACTIVE";
}

function EmployeeStatusDialogContent({
  employee,
  initialNewStatus,
  mutation,
  isSubmitting = false,
  errorMessage,
  onClose,
  onSubmit,
}: Omit<EmployeeStatusDialogProps, "isOpen" | "employee"> & { employee: EmployeeRow }) {
  const [newStatus, setNewStatus] = useState<UserStatus>(() =>
    resolveDefaultStatus(employee, initialNewStatus)
  );
  const [reason, setReason] = useState("");
  const [statusError, setStatusError] = useState<string | null>(null);
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [localSubmitting, setLocalSubmitting] = useState(false);

  const dialogRef = useRef<HTMLDivElement>(null);
  const submittingRef = useRef(false);

  const isBusy = isSubmitting || Boolean(mutation?.pending) || localSubmitting;

  const handleClose = useCallback(() => {
    setReason("");
    setStatusError(null);
    setReasonError(null);
    setSubmitError(null);
    onClose();
  }, [onClose]);

  useDialogA11y({
    isOpen: true,
    onClose: handleClose,
    disabled: isBusy,
    dialogRef,
  });

  const isInactive = newStatus === "INACTIVE";
  const isSameStatus = newStatus === employee.status;
  const resolvedStatusError = statusError ?? mutation?.fieldErrors?.status ?? null;
  const resolvedReasonError = reasonError ?? mutation?.fieldErrors?.reason ?? null;
  const displayedAlertError =
    submitError ?? errorMessage ?? mutation?.conflict ?? mutation?.error ?? null;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (isBusy || submittingRef.current) return;

    setStatusError(null);
    setReasonError(null);
    setSubmitError(null);

    if (isSameStatus) {
      setStatusError("يرجى اختيار حالة مختلفة عن الحالة الحالية للموظف.");
      return;
    }

    const trimmedReason = reason.trim();
    if (!trimmedReason) {
      setReasonError("سبب تغيير الحالة إلزامي لتوثيق سجل التدقيق والرقابة.");
      return;
    }

    if (trimmedReason.length < 3) {
      setReasonError("يرجى كتابة سبب مفصل لتغيير الحالة (3 أحرف على الأقل).");
      return;
    }

    try {
      submittingRef.current = true;
      setLocalSubmitting(true);
      await onSubmit({ status: newStatus, reason: trimmedReason });
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "حدث خطأ أثناء تحديث حالة الموظف.");
    } finally {
      submittingRef.current = false;
      setLocalSubmitting(false);
    }
  };

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-labelledby="status-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      dir="rtl"
    >
      <div className="relative w-full max-w-lg rounded-2xl border bg-card p-6 shadow-xl animate-in fade-in-0 zoom-in-95">
        <button
          type="button"
          onClick={handleClose}
          disabled={isBusy}
          aria-label="إغلاق"
          className="absolute left-4 top-4 rounded-lg p-1 text-muted-foreground hover:bg-muted"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="mb-4 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300">
            <UserCheck className="h-6 w-6" />
          </div>
          <div>
            <h3 id="status-dialog-title" className="text-lg font-bold text-foreground">
              تغيير حالة الموظف
            </h3>
            <p className="text-xs text-muted-foreground">
              تعديل الحالة التشغيلية مع تسجيل سبب التدقيق الأمني الإلزامي.
            </p>
          </div>
        </div>

        <div className="mb-4 rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs dark:border-slate-800 dark:bg-slate-900/40">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-foreground">{employee.name}</span>
            <div className="flex items-center gap-1.5">
              <span className="text-muted-foreground">الحالة الحالية:</span>
              <EmployeeStatusBadge status={employee.status} />
            </div>
          </div>
          <div className="mt-1 text-muted-foreground" dir="ltr">
            {employee.email}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div>
            <label
              htmlFor="new-status-select"
              className="mb-1.5 block text-sm font-medium text-foreground"
            >
              الحالة الجديدة <span className="text-destructive">*</span>
            </label>
            <select
              id="new-status-select"
              value={newStatus}
              onChange={(e) => {
                setNewStatus(e.target.value as UserStatus);
                setStatusError(null);
                setSubmitError(null);
              }}
              disabled={isBusy}
              className={SELECT_FIELD_CLASS}
              aria-invalid={Boolean(resolvedStatusError)}
              aria-describedby={resolvedStatusError ? "new-status-select-error" : undefined}
            >
              {USER_STATUSES.map((statusOption) => (
                <option key={statusOption} value={statusOption}>
                  {statusLabel(statusOption)}{" "}
                  {statusOption === employee.status ? "(الحالية)" : ""}
                </option>
              ))}
            </select>
            {resolvedStatusError && (
              <p id="new-status-select-error" className="mt-1 text-xs text-destructive">
                {resolvedStatusError}
              </p>
            )}
          </div>

          {isInactive && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
            >
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
              <div>
                <strong className="block font-semibold">
                  تحذير أمني: إنهاء الجلسات النشطة (Revoke Active Sessions)
                </strong>
                عند تحويل الموظف إلى «غير نشط»، سيقوم النظام فوراً بإلغاء كافة الرموز المميزة
                (Refresh Tokens) المسجلة في Redis وطرد الموظف من أي جلسة مفتوحة ومنعه من تسجيل
                الدخول.
              </div>
            </div>
          )}

          {newStatus === "ON_LEAVE" && (
            <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <div>
                <strong className="block font-semibold">إجازة رسمية (ON_LEAVE)</strong>
                يتم تعليق إسناد المهام وجداول العمل مؤقتاً، مع بقاء صلاحيات الحساب والجلسات دون
                إنهاء قسري.
              </div>
            </div>
          )}

          {newStatus === "ACTIVE" && employee.status !== "ACTIVE" && (
            <div className="flex items-start gap-2.5 rounded-lg border border-teal-200 bg-teal-50 p-3 text-xs text-teal-800 dark:border-teal-900 dark:bg-teal-950/40 dark:text-teal-300">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-teal-600 dark:text-teal-400" />
              <div>
                <strong className="block font-semibold">تفعيل الحساب (ACTIVE)</strong>
                سيتم استئناف الصلاحيات الكاملة وتمكين الموظف من تسجيل الدخول والعمل في النظام.
              </div>
            </div>
          )}

          <div>
            <label
              htmlFor="status-reason-input"
              className="mb-1.5 block text-sm font-medium text-foreground"
            >
              سبب تغيير الحالة <span className="text-destructive">*</span>
            </label>
            <textarea
              id="status-reason-input"
              rows={3}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                setReasonError(null);
                setSubmitError(null);
              }}
              placeholder="يرجى كتابة سبب توثيقي مفصل (مثال: انتهاء فترة الإجازة، استقالة رسمية، إلخ)..."
              disabled={isBusy}
              className="w-full rounded-md border border-input bg-background p-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
              aria-invalid={Boolean(resolvedReasonError)}
              aria-describedby={resolvedReasonError ? "status-reason-error" : "status-reason-hint"}
            />
            {resolvedReasonError && (
              <p id="status-reason-error" className="mt-1 text-xs text-destructive">
                {resolvedReasonError}
              </p>
            )}
            <p id="status-reason-hint" className="mt-1 text-[11px] text-muted-foreground">
              * هذا السبب إلزامي طبقاً لسياسات تدقيق وتوثيق تغييرات الموظفين (Audit History).
            </p>
          </div>

          {displayedAlertError && (
            <div
              id="status-dialog-error"
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
            >
              {displayedAlertError}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 border-t pt-4">
            <Button type="button" variant="outline" disabled={isBusy} onClick={handleClose}>
              إلغاء
            </Button>

            <Button
              type="submit"
              disabled={isBusy}
              className="gap-2 bg-teal-600 text-white hover:bg-teal-700"
            >
              {isBusy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  جاري التحديث...
                </>
              ) : (
                <>تأكيد التغيير إلى {statusLabel(newStatus)}</>
              )}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function EmployeeStatusDialog({
  employee,
  isOpen,
  initialNewStatus,
  ...rest
}: EmployeeStatusDialogProps) {
  if (!isOpen || !employee) return null;

  return (
    <EmployeeStatusDialogContent
      key={`${employee.id}|${initialNewStatus ?? ""}`}
      employee={employee}
      initialNewStatus={initialNewStatus}
      {...rest}
    />
  );
}
