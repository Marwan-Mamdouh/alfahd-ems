"use client";

import { useState, useMemo, type FormEvent } from "react";
import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  Loader2,
  UserRoundPlus,
  X,
} from "lucide-react";
import {
  ALLOWED_ROUTER_TRANSITIONS,
  type RouterStatus,
} from "@alfahd/types";

import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ROUTER_STATUS_CONFIG, isTerminalRouterStatus } from "./router-display";
import type { RouterRow, RouterTransitionFormValues } from "./types";

interface WarehouseOption {
  id: string;
  name: string;
}

export interface RouterTransitionDialogProps {
  router: RouterRow;
  warehouses: WarehouseOption[];
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (values: RouterTransitionFormValues) => void | Promise<void>;
  onOpenAssign?: () => void;
  isSubmitting?: boolean;
  serverError?: string | null;
  conflict?: string | null;
}

const INPUT_CLASS =
  "h-11 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none transition-colors focus:border-teal-500 focus:ring-2 focus:ring-teal-500/10";
const LABEL_CLASS = "mb-2 block text-sm font-medium text-foreground";

function getStatusOptionLabel(status: RouterStatus): string {
  const label = ROUTER_STATUS_CONFIG[status]?.label;
  return label ? `${label} (${status})` : status;
}

export function RouterTransitionDialog({
  router,
  warehouses,
  isOpen,
  onClose,
  onSubmit,
  onOpenAssign,
  isSubmitting = false,
  serverError = null,
  conflict = null,
}: RouterTransitionDialogProps) {
  const [localSubmitting, setLocalSubmitting] = useState(false);
  const loading = isSubmitting || localSubmitting;

  async function handleWrappedSubmit(values: RouterTransitionFormValues) {
    if (loading) return;
    try {
      setLocalSubmitting(true);
      await onSubmit(values);
    } finally {
      setLocalSubmitting(false);
    }
  }

  return (
    <Dialog
      open={isOpen}
      disablePointerDismissal={loading}
      onOpenChange={(open) => {
        if (!open && !loading) {
          onClose();
        }
      }}
    >
      <DialogContent
        aria-modal="true"
        showCloseButton={false}
        dir="rtl"
        className="max-h-[90vh] max-w-lg overflow-y-auto rounded-2xl p-6 shadow-2xl"
      >
        {isOpen && (
          <RouterTransitionDialogBody
            key={router.id}
            router={router}
            warehouses={warehouses}
            onClose={onClose}
            onSubmit={handleWrappedSubmit}
            onOpenAssign={onOpenAssign}
            loading={loading}
            serverError={serverError}
            conflict={conflict}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

interface RouterTransitionDialogBodyProps {
  router: RouterRow;
  warehouses: WarehouseOption[];
  onClose: () => void;
  onSubmit: (values: RouterTransitionFormValues) => Promise<void>;
  onOpenAssign?: () => void;
  loading: boolean;
  serverError: string | null;
  conflict: string | null;
}

function RouterTransitionDialogBody({
  router,
  warehouses,
  onClose,
  onSubmit,
  onOpenAssign,
  loading,
  serverError,
  conflict,
}: RouterTransitionDialogBodyProps) {
  const allowedTransitions = useMemo<readonly RouterStatus[]>(
    () => ALLOWED_ROUTER_TRANSITIONS[router.status] ?? [],
    [router.status]
  );

  const [targetStatus, setTargetStatus] = useState<RouterStatus | "">("");
  const [targetWarehouseId, setTargetWarehouseId] = useState<string>(
    router.warehouseId ?? ""
  );
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState<{
    status?: string;
    targetWarehouseId?: string;
    reason?: string;
  }>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  const isTerminal = isTerminalRouterStatus(router.status);
  const showWarehouseField = targetStatus === "RETURNED" || targetStatus === "AVAILABLE";
  const requiresWarehouse =
    targetStatus === "AVAILABLE" ||
    (targetStatus === "RETURNED" && router.status === "INSTALLED_AT_CUSTOMER");
  const activeError = conflict || serverError || submitError;
  const currentStatusConfig = ROUTER_STATUS_CONFIG[router.status];

  function validate(): boolean {
    const nextErrors: typeof errors = {};

    if (!targetStatus) {
      nextErrors.status = "يرجى تحديد الحالة المستهدفة للانتقال.";
    } else if (!allowedTransitions.includes(targetStatus)) {
      nextErrors.status = "هذا الانتقال غير مسموح به وفق محددات دورة حياة الجهاز.";
    }

    if (targetStatus === "ASSIGNED_TO_TECHNICIAN") {
      nextErrors.status = "يتم صرف الجهاز للفني عبر زر (صرف وتخصيص للفني) لتوثيق العهدة.";
    }

    if (targetStatus === "INSTALLED_AT_CUSTOMER") {
      nextErrors.status = "التركيب لدى العميل مغلق في المرحلة الحالية وبانتظار مرحلة التذاكر (M3a).";
    }

    if (requiresWarehouse && !targetWarehouseId) {
      nextErrors.targetWarehouseId = "يرجى اختيار المخزن المستلم للجهاز.";
    }

    if (!reason.trim()) {
      nextErrors.reason = "سبب الانتقال مطلوب لتوثيق السجل الرقابي.";
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (loading || !validate()) return;

    try {
      setSubmitError(null);

      await onSubmit({
        status: targetStatus as RouterStatus,
        reason: reason.trim(),
        targetWarehouseId: showWarehouseField && targetWarehouseId ? targetWarehouseId : undefined,
        notes: notes.trim() || undefined,
      });

      onClose();
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "حدث خطأ غير متوقع أثناء تحديث حالة الراوتر."
      );
    }
  }

  return (
    <div>
      {/* Header */}
      <DialogHeader className="flex flex-row items-center justify-between gap-3 border-b pb-4 text-right sm:text-right">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700 dark:bg-teal-950 dark:text-teal-300">
            <ArrowRightLeft className="h-5 w-5" />
          </div>
          <div>
            <DialogTitle className="text-lg font-bold text-foreground">
              تغيير حالة دورة الراوتر
            </DialogTitle>
            <DialogDescription className="font-mono text-xs text-muted-foreground" dir="ltr">
              {router.serialNumber} — {router.productName}
            </DialogDescription>
          </div>
        </div>

        <DialogClose
          disabled={loading}
          aria-label="إغلاق"
          className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
        >
          <X className="h-5 w-5" />
        </DialogClose>
      </DialogHeader>

      {/* Current Status Pill */}
      <div className="my-4 flex items-center justify-between rounded-xl bg-muted/50 p-3">
        <span className="text-xs text-muted-foreground">الحالة الحالية للجهاز:</span>
        <span
          className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${
            currentStatusConfig?.className ?? ""
          }`}
        >
          {getStatusOptionLabel(router.status)}
        </span>
      </div>

      {/* Terminal Status Warning */}
      {isTerminal ? (
        <div className="space-y-4 py-4">
          <div className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-900 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-200">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
            <div>
              <p className="text-sm font-semibold">حالة نهائية غير قابلة للتغيير</p>
              <p className="mt-1 text-xs leading-relaxed">
                هذا الجهاز في حالة نهائية ({getStatusOptionLabel(router.status)}). لا يمكن تغيير حالته التشغيلية أو إعادته للخدمة بموجب اشتراطات دورة الحياة المعتمدة.
              </p>
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="button"
              onClick={onClose}
              className="h-10 rounded-lg border px-5 text-sm font-medium hover:bg-muted"
            >
              إغلاق
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="space-y-4 pt-2">
          {/* Target Status Selection */}
          <div>
            <label htmlFor="target-status" className={LABEL_CLASS}>
              الحالة الجديدة المستهدفة *
            </label>
            <select
              id="target-status"
              required
              value={targetStatus}
              onChange={(e) => {
                const val = e.target.value as RouterStatus;
                setTargetStatus(val);
                setErrors((prev) => ({ ...prev, status: undefined }));
              }}
              className={INPUT_CLASS}
            >
              <option value="">اختر الحالة التالية المسموحة...</option>
              {allowedTransitions.map((status) => {
                const isCustomerGate = status === "INSTALLED_AT_CUSTOMER";
                return (
                  <option
                    key={status}
                    value={status}
                    disabled={isCustomerGate}
                  >
                    {getStatusOptionLabel(status)}
                    {isCustomerGate ? " — (مؤجل لمرحلة M3a - التذاكر)" : ""}
                  </option>
                );
              })}
            </select>
            {errors.status && (
              <p className="mt-1 text-xs text-red-600">{errors.status}</p>
            )}
          </div>

          {/* Special Prompt for ASSIGNED_TO_TECHNICIAN */}
          {targetStatus === "ASSIGNED_TO_TECHNICIAN" && (
            <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-blue-900 dark:border-blue-900/50 dark:bg-blue-950/40 dark:text-blue-200">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <UserRoundPlus className="h-4 w-4 text-blue-600" />
                صرف وتخصيص الراوتر لفني
              </div>
              <p className="mt-1 text-xs leading-relaxed">
                يتطلب تسليم الجهاز لفني توثيق استلام العهدة وتحديد الفني المستلم بدقة. يرجى استخدام شاشة التخصيص المخصصة.
              </p>
              {onOpenAssign && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAssign();
                  }}
                  className="mt-3 inline-flex h-9 items-center gap-2 rounded-lg bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  <UserRoundPlus className="h-3.5 w-3.5" />
                  الانتقال لشاشة صرف وتخصيص الفني
                </button>
              )}
            </div>
          )}

          {/* Destination Warehouse (When returning or making available) */}
          {showWarehouseField && (
            <div>
              <label htmlFor="target-warehouse" className={LABEL_CLASS}>
                {requiresWarehouse ? "المخزن المستلم للراوتر *" : "المخزن المستلم للراوتر"}
              </label>
              <div className="relative">
                <select
                  id="target-warehouse"
                  required={requiresWarehouse}
                  value={targetWarehouseId}
                  onChange={(e) => {
                    setTargetWarehouseId(e.target.value);
                    setErrors((prev) => ({ ...prev, targetWarehouseId: undefined }));
                  }}
                  className={INPUT_CLASS}
                >
                  <option value="">اختر المخزن المستلم...</option>
                  {warehouses.map((wh) => (
                    <option key={wh.id} value={wh.id}>
                      {wh.name}
                    </option>
                  ))}
                </select>
              </div>
              {errors.targetWarehouseId && (
                <p className="mt-1 text-xs text-red-600">{errors.targetWarehouseId}</p>
              )}
              <p className="mt-1 text-xs text-muted-foreground">
                المخزن الفعلي الذي سيتم إرجاع الجهاز إليه وتحديث رصيده وعهدته.
              </p>
            </div>
          )}

          {/* Operational Reason (Mandatory >= 3 chars) */}
          <div>
            <label htmlFor="transition-reason" className={LABEL_CLASS}>
              سبب الانتقال التشغيلي (مطلوب للتدقيق الرقابي) *
            </label>
            <textarea
              id="transition-reason"
              required
              rows={2}
              maxLength={500}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                setErrors((prev) => ({ ...prev, reason: undefined }));
              }}
              placeholder="أدخل سبب الانتقال (مثال: فحص فني بعد الإرجاع، تلف أثناء النقل، تخريد نهائي...)"
              className="w-full resize-none rounded-lg border border-input bg-background p-3 text-sm outline-none transition-colors focus:border-teal-500"
            />
            {errors.reason && (
              <p className="mt-1 text-xs text-red-600">{errors.reason}</p>
            )}
          </div>

          {/* Optional Notes */}
          <div>
            <label htmlFor="transition-notes" className={LABEL_CLASS}>
              ملاحظات إضافية
            </label>
            <input
              id="transition-notes"
              type="text"
              maxLength={250}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="ملاحظات توثيقية اختيارية..."
              className={INPUT_CLASS}
            />
          </div>

          {/* Server / Conflict Error Alert */}
          {activeError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300"
            >
              <div className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" />
                {conflict ? "تعارض في حالة الجهاز" : "تعذر تغيير الحالة"}
              </div>
              <p className="mt-1">{activeError}</p>
            </div>
          )}

          {/* Buttons */}
          <div className="flex items-center justify-end gap-3 border-t pt-4">
            <button
              type="button"
              disabled={loading}
              onClick={onClose}
              className="h-10 rounded-lg border px-4 text-sm font-medium hover:bg-muted disabled:opacity-50"
            >
              إلغاء
            </button>

            <button
              type="submit"
              disabled={
                loading ||
                !targetStatus ||
                targetStatus === "ASSIGNED_TO_TECHNICIAN" ||
                targetStatus === "INSTALLED_AT_CUSTOMER"
              }
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-teal-600 px-5 text-sm font-semibold text-white hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
              {loading ? "جاري الحفظ..." : "تأكيد تغيير الحالة"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
