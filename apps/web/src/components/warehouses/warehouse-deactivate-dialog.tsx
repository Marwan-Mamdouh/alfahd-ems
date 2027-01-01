"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { AlertTriangle, Loader2, PowerOff, ShieldAlert, X } from "lucide-react";
import type { WarehouseRow } from "./types";

export interface WarehouseDeactivateDialogProps {
  warehouse: WarehouseRow | null;
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (warehouseId: string) => Promise<void> | void;
  isPending?: boolean;
  error?: string | null;
  conflict?: string | null;
}

export function WarehouseDeactivateDialog({
  warehouse,
  isOpen,
  onClose,
  onConfirm,
  isPending = false,
  error = null,
  conflict = null,
}: WarehouseDeactivateDialogProps) {
  const previousActiveElementRef = useRef<HTMLElement | null>(null);

  // Track opener element and restore focus on close
  useEffect(() => {
    if (isOpen) {
      if (typeof document !== "undefined" && document.activeElement instanceof HTMLElement) {
        previousActiveElementRef.current = document.activeElement;
      }
    } else if (
      previousActiveElementRef.current &&
      typeof previousActiveElementRef.current.focus === "function"
    ) {
      previousActiveElementRef.current.focus();
      previousActiveElementRef.current = null;
    }
  }, [isOpen]);

  if (!isOpen || !warehouse) return null;

  return (
    <WarehouseDeactivateDialogContent
      key={warehouse.id}
      warehouse={warehouse}
      onClose={onClose}
      onConfirm={onConfirm}
      isPending={isPending}
      error={error}
      conflict={conflict}
    />
  );
}

interface WarehouseDeactivateDialogContentProps {
  warehouse: WarehouseRow;
  onClose: () => void;
  onConfirm: (warehouseId: string) => Promise<void> | void;
  isPending: boolean;
  error: string | null;
  conflict: string | null;
}

function WarehouseDeactivateDialogContent({
  warehouse,
  onClose,
  onConfirm,
  isPending,
  error,
  conflict,
}: WarehouseDeactivateDialogContentProps) {
  const [localPending, setLocalPending] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const cancelButtonRef = useRef<HTMLButtonElement | null>(null);

  const loading = isPending || localPending;
  const isConflict = Boolean(conflict);
  const activeError = conflict || error || localError;

  // Focus cancel button by default for safety when dialog mounts
  useEffect(() => {
    const timer = setTimeout(() => {
      cancelButtonRef.current?.focus();
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  const handleKeyDown = useCallback(
    (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (!loading) {
          event.preventDefault();
          onClose();
        }
        return;
      }

      if (event.key === "Tab" && dialogRef.current) {
        const focusableElements = dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        const focusable = Array.from(focusableElements);
        if (focusable.length === 0) return;

        const first = focusable[0];
        const last = focusable[focusable.length - 1];

        if (!dialogRef.current.contains(document.activeElement)) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
          return;
        }

        if (event.shiftKey) {
          if (document.activeElement === first) {
            event.preventDefault();
            last.focus();
          }
        } else {
          if (document.activeElement === last) {
            event.preventDefault();
            first.focus();
          }
        }
      }
    },
    [loading, onClose]
  );

  // Global key listener for Escape and Tab trapping while mounted
  useEffect(() => {
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleKeyDown]);

  async function handleConfirm() {
    if (loading) return;

    try {
      setLocalPending(true);
      setLocalError(null);
      await onConfirm(warehouse.id);
      onClose();
    } catch (err) {
      // Retain dialog state and surface the conflict/error
      setLocalError(
        err instanceof Error
          ? err.message
          : "تعذر تعطيل المخزن. يرجى مراجعة تبعيات المخزن وإعادة المحاولة."
      );
    } finally {
      setLocalPending(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="deactivate-dialog-title"
      aria-describedby="deactivate-dialog-desc"
      dir="rtl"
    >
      <div
        ref={dialogRef}
        className="w-full max-w-lg rounded-2xl border border-slate-200 bg-card p-6 shadow-xl dark:border-slate-800"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
              <PowerOff className="h-5 w-5" />
            </div>
            <div>
              <h2 id="deactivate-dialog-title" className="text-lg font-bold text-foreground">
                تعطيل المخزن: {warehouse.name}
              </h2>
              <p id="deactivate-dialog-desc" className="text-xs text-muted-foreground mt-0.5">
                تأكيد إجراء التعطيل الإداري للمخزن وإيقاف العمليات التشغيلية الجديدة.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={onClose}
            aria-label="إغلاق نافذة التعطيل"
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="my-5 space-y-4 text-sm">
          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-900/40">
            <p className="font-semibold text-foreground">تفاصيل المخزن:</p>
            <div className="mt-2 space-y-1.5 text-xs text-muted-foreground">
              <p>
                <span className="font-medium text-foreground">الاسم:</span> {warehouse.name}
              </p>
              <p>
                <span className="font-medium text-foreground">العنوان:</span> {warehouse.address}
              </p>
              <p>
                <span className="font-medium text-foreground">الحالة الحالية:</span>{" "}
                <span
                  className={`font-medium ${
                    warehouse.isActive
                      ? "text-teal-600 dark:text-teal-400"
                      : "text-slate-600 dark:text-slate-400"
                  }`}
                >
                  {warehouse.isActive ? "نشط" : "معطل"}
                </span>
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <div className="text-xs leading-relaxed">
                <p className="font-semibold">تنبيه تشغيلي حول التعطيل:</p>
                <p className="mt-1 text-amber-800 dark:text-amber-300">
                  سيتم تغيير حالة المخزن إلى <strong>معطل</strong>. لا يمكن إنشاء حركات مخزون جديدة
                  أو تعيين موظفين أو تسجيل حضور عبر سياجه الجغرافي. تُحفظ كافة السجلات التاريخية
                  السابقة دون حذف.
                </p>
              </div>
            </div>
          </div>

          {/* 409 Conflict / Backend Error Alert */}
          {activeError && (
            <div
              role="alert"
              data-testid="deactivate-conflict-alert"
              className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-200"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                <div className="text-xs">
                  <p className="font-semibold">
                    {isConflict ? "تعذر إتمام التعطيل (تعارض في البيانات):" : "تعذر إتمام التعطيل:"}
                  </p>
                  <p className="mt-1 leading-relaxed">{activeError}</p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Actions Footer */}
        <div className="flex items-center justify-end gap-3 border-t pt-4">
          <button
            ref={cancelButtonRef}
            type="button"
            disabled={loading}
            onClick={onClose}
            className="h-10 rounded-lg border border-slate-200 px-4 text-sm font-medium hover:bg-muted disabled:opacity-50 dark:border-slate-800"
          >
            إلغاء
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={handleConfirm}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-amber-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <PowerOff className="h-4 w-4" />
            )}
            {loading ? "جاري التعطيل..." : "تأكيد التعطيل"}
          </button>
        </div>
      </div>
    </div>
  );
}
