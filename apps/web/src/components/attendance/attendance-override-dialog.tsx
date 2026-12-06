"use client";

import { useState } from "react";
import type { AttendanceStatus } from "@alfahd/types";
import type { AttendanceListItemDto, OverrideAttendanceDto } from "@/core/api/types";
import type { Mutation } from "@/phase2-handoff/interfaces";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  cairoDatetimeLocalToIso,
  isoToCairoDatetimeLocal,
  validateAndSanitizeOverrideDto,
} from "./attendance-adapters";

export interface AttendanceOverrideDialogProps {
  open: boolean;
  record: AttendanceListItemDto | null;
  mutation: Mutation<OverrideAttendanceDto>;
  onSubmit: (id: string, dto: OverrideAttendanceDto) => Promise<void>;
  onClose: () => void;
  onClearError?: () => void;
}

const fieldClass =
  "h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

interface OverrideFormBodyProps {
  record: AttendanceListItemDto;
  mutation: Mutation<OverrideAttendanceDto>;
  onSubmit: (id: string, dto: OverrideAttendanceDto) => Promise<void>;
  onClose: () => void;
  onClearError?: () => void;
}

function OverrideFormBody({
  record,
  mutation,
  onSubmit,
  onClose,
  onClearError,
}: OverrideFormBodyProps) {
  const initialCheckInLocal = isoToCairoDatetimeLocal(record.checkInAt);
  const initialCheckOutLocal = isoToCairoDatetimeLocal(record.checkOutAt);

  const [status, setStatus] = useState<AttendanceStatus>(record.status);
  const [checkInLocal, setCheckInLocal] = useState<string>(initialCheckInLocal);
  const [checkOutLocal, setCheckOutLocal] = useState<string>(initialCheckOutLocal);
  const [overrideReason, setOverrideReason] = useState<string>(record.overrideReason ?? "");
  const [localError, setLocalError] = useState<string | null>(null);

  const handleClose = () => {
    onClearError?.();
    setLocalError(null);
    onClose();
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();

    const checkInChanged = checkInLocal !== initialCheckInLocal;
    const checkOutChanged = checkOutLocal !== initialCheckOutLocal;

    const checkInIso = checkInChanged && checkInLocal
      ? cairoDatetimeLocalToIso(checkInLocal)
      : undefined;
    if (checkInChanged && checkInLocal && !checkInIso) {
      setLocalError("صيغة وقت الحضور غير صالحة.");
      return;
    }

    const checkOutIso = checkOutChanged && checkOutLocal
      ? cairoDatetimeLocalToIso(checkOutLocal)
      : undefined;
    if (checkOutChanged && checkOutLocal && !checkOutIso) {
      setLocalError("صيغة وقت الانصراف غير صالحة.");
      return;
    }

    const validation = validateAndSanitizeOverrideDto(
      {
        status,
        overrideReason,
        ...(checkInIso ? { checkInAt: checkInIso } : {}),
        ...(checkOutIso ? { checkOutAt: checkOutIso } : {}),
      },
      record
    );

    if (!validation.dto) {
      setLocalError(validation.error ?? "بيانات التعديل غير صالحة.");
      return;
    }

    setLocalError(null);
    try {
      await onSubmit(record.id, validation.dto);
      onClose();
    } catch {
      // Preserve user input and allow controller mutation error state to display.
    }
  };

  const displayedError = localError ?? mutation.error ?? mutation.conflict;

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <div className="rounded-lg border bg-muted/30 p-3 text-sm">
        <p className="font-semibold text-foreground">{record.employeeName}</p>
        <p className="mt-1 text-xs text-muted-foreground">
          تاريخ العمل: <span dir="ltr">{record.workDate}</span>
        </p>
      </div>

      {displayedError && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
        >
          {displayedError}
        </div>
      )}

      <div>
        <label
          htmlFor="override-status"
          className="mb-1 block text-sm font-medium text-foreground"
        >
          حالة الحضور
        </label>
        <select
          id="override-status"
          value={status}
          disabled={mutation.pending}
          onChange={(e) => {
            onClearError?.();
            setLocalError(null);
            setStatus(e.target.value as AttendanceStatus);
          }}
          className={fieldClass}
        >
          <option value="ON_TIME">في الموعد</option>
          <option value="LATE">متأخر</option>
        </select>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label
            htmlFor="override-checkin"
            className="mb-1 block text-sm font-medium text-foreground"
          >
            وقت الحضور (بتوقيت القاهرة)
          </label>
          <input
            id="override-checkin"
            type="datetime-local"
            dir="ltr"
            value={checkInLocal}
            disabled={mutation.pending}
            aria-invalid={Boolean(mutation.fieldErrors.checkInAt)}
            onChange={(e) => {
              onClearError?.();
              setLocalError(null);
              setCheckInLocal(e.target.value);
            }}
            className={fieldClass}
          />
          {mutation.fieldErrors.checkInAt && (
            <p className="mt-1 text-xs text-red-600 dark:text-red-400">
              {mutation.fieldErrors.checkInAt}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="override-checkout"
            className="mb-1 block text-sm font-medium text-foreground"
          >
            وقت الانصراف (بتوقيت القاهرة)
          </label>
          <input
            id="override-checkout"
            type="datetime-local"
            dir="ltr"
            value={checkOutLocal}
            disabled={mutation.pending}
            aria-invalid={Boolean(mutation.fieldErrors.checkOutAt)}
            onChange={(e) => {
              onClearError?.();
              setLocalError(null);
              setCheckOutLocal(e.target.value);
            }}
            className={fieldClass}
          />
          {mutation.fieldErrors.checkOutAt && (
            <p className="mt-1 text-xs text-red-600 dark:text-red-400">
              {mutation.fieldErrors.checkOutAt}
            </p>
          )}
        </div>
      </div>

      <div>
        <label
          htmlFor="override-reason"
          className="mb-1 block text-sm font-medium text-foreground"
        >
          سبب التعديل الإداري <span className="text-red-600">*</span>
        </label>
        <textarea
          id="override-reason"
          rows={3}
          value={overrideReason}
          disabled={mutation.pending}
          aria-invalid={Boolean(mutation.fieldErrors.overrideReason)}
          placeholder="أدخل سبب التعديل الإداري (مطلوب)..."
          onChange={(e) => {
            onClearError?.();
            setLocalError(null);
            setOverrideReason(e.target.value);
          }}
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        {mutation.fieldErrors.overrideReason && (
          <p className="mt-1 text-xs text-red-600 dark:text-red-400">
            {mutation.fieldErrors.overrideReason}
          </p>
        )}
      </div>

      <DialogFooter className="gap-2">
        <Button type="button" variant="outline" disabled={mutation.pending} onClick={handleClose}>
          إلغاء
        </Button>
        <Button type="submit" disabled={mutation.pending}>
          {mutation.pending ? "جارٍ الحفظ..." : "حفظ التعديل"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function AttendanceOverrideDialog({
  open,
  record,
  mutation,
  onSubmit,
  onClose,
  onClearError,
}: AttendanceOverrideDialogProps) {
  const handleClose = () => {
    onClearError?.();
    onClose();
  };

  return (
    <Dialog open={open && Boolean(record)} onOpenChange={(nextOpen) => !nextOpen && handleClose()}>
      <DialogContent className="sm:max-w-lg" dir="rtl">
        <DialogHeader className="text-right sm:text-right">
          <DialogTitle>تعديل سجل الحضور إدارياً</DialogTitle>
        </DialogHeader>

        {open && record && (
          <OverrideFormBody
            key={record.id}
            record={record}
            mutation={mutation}
            onSubmit={onSubmit}
            onClose={onClose}
            onClearError={onClearError}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
