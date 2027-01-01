"use client";

import { useCallback, useRef, useState, type FormEvent } from "react";
import { Camera, Loader2, Upload, User, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { sanitizePhotoUrl } from "@/lib/safe-photo-url";
import { ALLOWED_EMPLOYEE_PHOTO_MIME_TYPES } from "./employee-adapters";
import { useDialogA11y, usePhotoSelection } from "./employee-form-helpers";
import type { ActionState, EmployeeRow } from "./types";

export interface EmployeePhotoDialogProps {
  employee: EmployeeRow | null;
  isOpen: boolean;
  action?: ActionState;
  isSubmitting?: boolean;
  errorMessage?: string | null;
  onClose: () => void;
  onUpload: (file: File) => Promise<void> | void;
}

function EmployeePhotoDialogContent({
  employee,
  action,
  isSubmitting = false,
  errorMessage,
  onClose,
  onUpload,
}: Omit<EmployeePhotoDialogProps, "isOpen" | "employee"> & { employee: EmployeeRow }) {
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [localSubmitting, setLocalSubmitting] = useState(false);
  const [failedPhotoUrl, setFailedPhotoUrl] = useState<string | null>(null);

  const dialogRef = useRef<HTMLDivElement>(null);
  const submittingRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const {
    selectedFile,
    previewUrl,
    error: photoSelectionError,
    setError: setPhotoSelectionError,
    handleFileChange,
    clearSelection,
  } = usePhotoSelection(fileInputRef);

  const isBusy = isSubmitting || Boolean(action?.pending) || localSubmitting;

  const handleClose = useCallback(() => {
    clearSelection();
    setSubmitError(null);
    onClose();
  }, [clearSelection, onClose]);

  useDialogA11y({
    isOpen: true,
    onClose: handleClose,
    disabled: isBusy,
    dialogRef,
  });

  const safePreviewUrl = sanitizePhotoUrl(previewUrl);
  const safeEmployeePhotoUrl = sanitizePhotoUrl(employee.photoUrl);
  const activePhotoUrl =
    safeEmployeePhotoUrl && failedPhotoUrl !== safeEmployeePhotoUrl
      ? safeEmployeePhotoUrl
      : null;
  const displayedError =
    photoSelectionError ?? submitError ?? errorMessage ?? action?.conflict ?? action?.error;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isBusy || submittingRef.current) return;

    if (!selectedFile) {
      setPhotoSelectionError("يرجى اختيار ملف صورة أولاً.");
      return;
    }

    try {
      submittingRef.current = true;
      setLocalSubmitting(true);
      setSubmitError(null);
      setPhotoSelectionError(null);
      await onUpload(selectedFile);
      handleClose();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "حدث خطأ أثناء رفع الصورة.");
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
      aria-labelledby="photo-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      dir="rtl"
    >
      <div className="relative w-full max-w-md rounded-2xl border bg-card p-6 shadow-xl animate-in fade-in-0 zoom-in-95">
        <button
          type="button"
          onClick={handleClose}
          disabled={isBusy}
          aria-label="إغلاق"
          className="absolute left-4 top-4 rounded-lg p-1 text-muted-foreground hover:bg-muted"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-100 text-teal-700 dark:bg-teal-950 dark:text-teal-300">
            <Camera className="h-6 w-6" />
          </div>
          <div>
            <h3 id="photo-dialog-title" className="text-lg font-bold text-foreground">
              تحديث الصورة الشخصية
            </h3>
            <p className="text-xs text-muted-foreground">
              للموظف: <span className="font-semibold text-foreground">{employee.name}</span>
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-input bg-muted/20 p-6">
            <div className="relative flex h-32 w-32 items-center justify-center overflow-hidden rounded-full border-2 border-slate-300 bg-muted shadow-inner dark:border-slate-700">
              {safePreviewUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={safePreviewUrl}
                  alt="معاينة الصورة الجديدة"
                  className="h-full w-full object-cover"
                />
              ) : activePhotoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={activePhotoUrl}
                  alt={employee.name}
                  onError={() => setFailedPhotoUrl(safeEmployeePhotoUrl)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <User
                  data-testid="employee-photo-placeholder"
                  aria-hidden="true"
                  className="h-14 w-14 text-muted-foreground"
                />
              )}
            </div>

            <p className="mt-3 text-center text-xs text-muted-foreground">
              {previewUrl ? "معاينة الصورة المختارة قبل الحفظ" : "الصورة الحالية للموظف"}
            </p>

            <input
              type="file"
              ref={fileInputRef}
              accept={ALLOWED_EMPLOYEE_PHOTO_MIME_TYPES.join(",")}
              onChange={(event) => {
                setSubmitError(null);
                handleFileChange(event);
              }}
              disabled={isBusy}
              aria-label="اختيار ملف الصورة الشخصية"
              aria-invalid={Boolean(displayedError)}
              aria-describedby={displayedError ? "photo-dialog-error" : undefined}
              className="hidden"
              id="photo-dialog-file-input"
            />

            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isBusy}
                onClick={() => fileInputRef.current?.click()}
                className="gap-1.5"
              >
                <Upload className="h-4 w-4" />
                {previewUrl ? "اختيار صورة أخرى" : "تحديد ملف صورة"}
              </Button>

              {(previewUrl || selectedFile) && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={isBusy}
                  onClick={() => {
                    setSubmitError(null);
                    clearSelection();
                  }}
                  className="text-destructive hover:bg-destructive/10"
                >
                  إلغاء التحديد
                </Button>
              )}
            </div>
            <p className="mt-2 text-center text-[11px] text-muted-foreground">
              الصيغ المدعومة: JPEG, PNG (الحد الأقصى: 5 ميجابايت).
            </p>
          </div>

          {displayedError && (
            <div
              id="photo-dialog-error"
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
            >
              {displayedError}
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
                  جاري الرفع...
                </>
              ) : (
                <>
                  <Upload className="h-4 w-4" />
                  حفظ ورفع الصورة
                </>
              )}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function EmployeePhotoDialog({ employee, isOpen, ...rest }: EmployeePhotoDialogProps) {
  if (!isOpen || !employee) return null;

  return <EmployeePhotoDialogContent key={employee.id} employee={employee} {...rest} />;
}
