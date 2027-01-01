"use client";

import { useState } from "react";
import { CheckCircle2, Download, Loader2, AlertCircle } from "lucide-react";
import type { AttendanceFilter, ReportJob } from "@/phase2-handoff/interfaces";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { validateReportDateRange } from "./attendance-adapters";

export interface AttendanceExportDialogProps {
  open: boolean;
  initialFilter: AttendanceFilter;
  job: ReportJob;
  pending: boolean;
  error: string | null;
  onStartExport: (reportFilter: AttendanceFilter) => Promise<void>;
  onReset: () => void;
  onClose: () => void;
}

const fieldClass =
  "h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

function ExportDialogBody({
  initialFilter,
  job,
  pending,
  error,
  onStartExport,
  onReset,
  handleClose,
}: Omit<AttendanceExportDialogProps, "open" | "onClose"> & {
  handleClose: () => void;
}) {
  const [from, setFrom] = useState<string>(initialFilter.from ?? "");
  const [to, setTo] = useState<string>(initialFilter.to ?? "");
  const [validationError, setValidationError] = useState<string | null>(null);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const rangeErr = validateReportDateRange(from, to);
    if (rangeErr) {
      setValidationError(rangeErr);
      return;
    }
    setValidationError(null);
    try {
      await onStartExport({
        ...initialFilter,
        from,
        to,
      });
    } catch {
      // Error surfaced via job/error props.
    }
  };

  const activeError =
    validationError ??
    (job.kind === "error" ? job.message : null) ??
    (job.kind === "complete" ? job.download.action.error : null) ??
    error;

  const isWorking = job.kind === "submitting" || job.kind === "polling" || pending;

  return (
    <div className="space-y-4">
      {job.kind === "idle" && (
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <p className="text-sm text-muted-foreground">
            حدد نطاق التاريخ المطلوب لتجهيز ملف Excel (بحد أقصى 366 يوماً).
          </p>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="export-date-from"
                className="mb-1 block text-xs text-muted-foreground"
              >
                من تاريخ <span className="text-red-600">*</span>
              </label>
              <input
                id="export-date-from"
                type="date"
                value={from}
                onChange={(e) => {
                  setValidationError(null);
                  setFrom(e.target.value);
                }}
                className={fieldClass}
              />
            </div>
            <div>
              <label htmlFor="export-date-to" className="mb-1 block text-xs text-muted-foreground">
                إلى تاريخ <span className="text-red-600">*</span>
              </label>
              <input
                id="export-date-to"
                type="date"
                value={to}
                onChange={(e) => {
                  setValidationError(null);
                  setTo(e.target.value);
                }}
                className={fieldClass}
              />
            </div>
          </div>

          {activeError && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{activeError}</span>
            </div>
          )}

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={handleClose}>
              إلغاء
            </Button>
            <Button type="submit" disabled={isWorking}>
              {isWorking ? "جارٍ التجهيز..." : "تجهيز التقرير"}
            </Button>
          </DialogFooter>
        </form>
      )}

      {(job.kind === "submitting" || job.kind === "polling") && (
        <div className="flex flex-col items-center justify-center space-y-3 p-6 text-center">
          <Loader2 className="h-8 w-8 animate-spin text-teal-600" />
          <p className="text-sm font-medium">
            {job.kind === "submitting"
              ? "جارٍ إرسال طلب التقرير..."
              : job.job.status === "QUEUED"
                ? "التقرير في قائمة الانتظار..."
                : "جارٍ إنشاء ملف التقرير..."}
          </p>
        </div>
      )}

      {job.kind === "complete" && (
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-sm font-medium text-teal-700 dark:text-teal-300">
            <CheckCircle2 className="h-5 w-5 shrink-0" />
            <span>تم تجهيز التقرير بنجاح.</span>
          </div>

          {activeError && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{activeError}</span>
            </div>
          )}

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={handleClose}>
              إغلاق
            </Button>
            {job.download.canDownload && (
              <Button
                type="button"
                disabled={job.download.action.pending}
                onClick={() => {
                  void (async () => {
                    try {
                      await job.download.onDownload(job.job.id);
                    } catch {
                      // Error surfaced via job.download.action.error.
                    }
                  })();
                }}
              >
                <Download className="h-4 w-4" />
                {job.download.action.pending ? "جارٍ التحميل..." : "تحميل التقرير (.xlsx)"}
              </Button>
            )}
          </DialogFooter>
        </div>
      )}

      {job.kind === "error" && (
        <div className="space-y-4">
          <div
            role="alert"
            className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
          >
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{activeError ?? "تعذر إنشاء تقرير الحضور."}</span>
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={handleClose}>
              إغلاق
            </Button>
            <Button type="button" onClick={onReset}>
              المحاولة مجدداً
            </Button>
          </DialogFooter>
        </div>
      )}
    </div>
  );
}

export function AttendanceExportDialog({
  open,
  initialFilter,
  job,
  pending,
  error,
  onStartExport,
  onReset,
  onClose,
}: AttendanceExportDialogProps) {
  const handleClose = () => {
    if (job.kind === "polling" || job.kind === "submitting") return;
    onReset();
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => !nextOpen && handleClose()}>
      <DialogContent className="sm:max-w-md" dir="rtl">
        <DialogHeader className="text-right sm:text-right">
          <DialogTitle>تصدير تقرير الحضور (Excel)</DialogTitle>
        </DialogHeader>

        {open && (
          <ExportDialogBody
            initialFilter={initialFilter}
            job={job}
            pending={pending}
            error={error}
            onStartExport={onStartExport}
            onReset={onReset}
            handleClose={handleClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
