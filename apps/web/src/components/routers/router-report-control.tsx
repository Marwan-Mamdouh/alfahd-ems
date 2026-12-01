"use client";

import { useState } from "react";
import {
  Download,
  FileSpreadsheet,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Clock,
  RotateCw,
} from "lucide-react";
import type { RouterReportJobState } from "./types";

export interface RouterReportControlProps {
  /**
   * Current async report generation job state
   */
  job?: RouterReportJobState | null;
  /**
   * Whether current user is an explicitly authorized ADMIN
   */
  canExport?: boolean;
  /**
   * Whether trigger request is in-flight
   */
  isExporting?: boolean;
  /**
   * Whether authenticated file download is in-flight
   */
  isDownloading?: boolean;
  /**
   * Callback to trigger report export (POST /routers/export)
   */
  onExport?: () => void | Promise<void>;
  /**
   * Authenticated download callback (e.g. GET /jobs/:id/download with bearer auth)
   */
  onDownload?: (job: RouterReportJobState) => void | Promise<void>;
  /**
   * Callback to dismiss or reset the job status
   */
  onReset?: () => void;
  className?: string;
}

export function RouterReportControl({
  job,
  canExport = false,
  isExporting = false,
  isDownloading = false,
  onExport,
  onDownload,
  onReset,
  className = "",
}: RouterReportControlProps) {
  const [internalError, setInternalError] = useState<string | null>(null);
  const [localExporting, setLocalExporting] = useState(false);
  const [localDownloading, setLocalDownloading] = useState(false);

  const isPending =
    isExporting ||
    localExporting ||
    job?.status === "QUEUED" ||
    job?.status === "RUNNING";
  const downloading = isDownloading || localDownloading;

  const handleExport = async () => {
    if (!canExport || isPending || !onExport) return;
    setInternalError(null);
    try {
      setLocalExporting(true);
      await onExport();
    } catch (err) {
      setInternalError(
        err instanceof Error ? err.message : "فشلت عملية طلب تصدير التقرير"
      );
    } finally {
      setLocalExporting(false);
    }
  };

  const handleDownload = async () => {
    if (!canExport || !onDownload || downloading || !job || job.status !== "COMPLETED") {
      return;
    }
    setInternalError(null);
    try {
      setLocalDownloading(true);
      await onDownload(job);
    } catch (err) {
      setInternalError(
        err instanceof Error ? err.message : "تعذر تحميل ملف التقرير المصادق عليه."
      );
    } finally {
      setLocalDownloading(false);
    }
  };

  return (
    <div className={`space-y-3 ${className}`} dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h4 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <FileSpreadsheet className="h-4 w-4 text-teal-600" aria-hidden="true" />
            تصدير تقارير الأجهزة والراوترات
          </h4>
          <p className="mt-0.5 text-xs text-muted-foreground">
            توليد كشوفات تفصيلية للأجهزة والعهد عبر طابور المعالجة المركزي (للمدراء فقط)
          </p>
        </div>

        {canExport && (
          <button
            type="button"
            onClick={handleExport}
            disabled={!canExport || isPending || !onExport}
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-teal-600 bg-background px-3.5 text-xs font-semibold text-teal-700 transition-colors hover:bg-teal-50 disabled:cursor-not-allowed disabled:opacity-50 dark:text-teal-300 dark:hover:bg-teal-950/40"
            aria-label="تصدير تقرير الراوترات"
          >
            {isPending ? (
              <Loader2 className="h-4 w-4 animate-spin text-teal-600" aria-hidden="true" />
            ) : (
              <Download className="h-4 w-4 text-teal-600" aria-hidden="true" />
            )}
            <span>{isPending ? "جاري التجهيز..." : "تصدير التقرير"}</span>
          </button>
        )}
      </div>

      {/* Permission Warning if not allowed */}
      {!canExport && (
        <p className="text-xs italic text-muted-foreground">
          تصدير تقارير أجهزة الراوتر مقصور على مدير النظام (ADMIN) فقط.
        </p>
      )}

      {/* Integration Warning if authorized but no export callback wired */}
      {canExport && !onExport && !job && (
        <p className="text-xs text-muted-foreground">
          تصدير التقارير غير مفعّل في هذا العرض حتى يتم ربط واجهة الوظائف الخلفية (POST /routers/export).
        </p>
      )}

      {/* Internal Trigger / Download Error */}
      {internalError && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
          <span>{internalError}</span>
        </div>
      )}

      {/* Job Status Banner */}
      {job && (
        <div
          aria-live="polite"
          className="space-y-3 rounded-xl border bg-card p-4 text-xs shadow-sm"
        >
          {/* QUEUED */}
          {job.status === "QUEUED" && (
            <div className="flex items-center gap-3 text-amber-700 dark:text-amber-300">
              <Clock className="h-5 w-5 shrink-0 animate-pulse" aria-hidden="true" />
              <div>
                <p className="font-semibold">طلب التصدير في طابور المعالجة (QUEUED)</p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  تم إرسال الطلب لخادم المعالجة وبانتظار بدء التوليد.
                </p>
              </div>
            </div>
          )}

          {/* RUNNING */}
          {job.status === "RUNNING" && (
            <div className="space-y-2">
              <div className="flex items-center gap-2 font-semibold text-teal-700 dark:text-teal-300">
                <Loader2 className="h-4 w-4 animate-spin text-teal-600" aria-hidden="true" />
                <span>جاري تجهيز التقرير (RUNNING)...</span>
              </div>
              <div
                role="progressbar"
                aria-busy="true"
                aria-label="جاري تجهيز التقرير"
                className="h-2 w-full overflow-hidden rounded-full bg-muted"
              >
                <div className="h-full w-1/2 animate-pulse rounded-full bg-teal-600" />
              </div>
            </div>
          )}

          {/* COMPLETED */}
          {job.status === "COMPLETED" && (
            <div className="flex flex-wrap items-center justify-between gap-3 text-emerald-700 dark:text-emerald-300">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />
                <div>
                  <p className="font-semibold">تم تجهيز التقرير بنجاح (COMPLETED)</p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    {canExport && onDownload
                      ? "التقرير جاهز للتحميل عبر الجلسة المصادق عليها."
                      : "رابط التحميل المصادق عليه غير مربوط في هذه الواجهة."}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {canExport && onDownload ? (
                  <button
                    type="button"
                    disabled={downloading}
                    onClick={handleDownload}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {downloading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {downloading ? "جاري التحميل..." : "تحميل التقرير"}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled
                    className="inline-flex h-8 cursor-not-allowed items-center gap-1.5 rounded-lg bg-muted px-3 text-xs font-medium text-muted-foreground opacity-60"
                    title="يتطلب التحميل المصادق عليه صلاحية ADMIN وربط دالة التحميل"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    التحميل غير متاح
                  </button>
                )}

                {onReset && (
                  <button
                    type="button"
                    onClick={onReset}
                    className="inline-flex h-8 items-center rounded-lg border px-2.5 text-xs font-medium text-muted-foreground hover:bg-muted"
                    title="إغلاق التنبيه"
                  >
                    إغلاق
                  </button>
                )}
              </div>
            </div>
          )}

          {/* FAILED */}
          {job.status === "FAILED" && (
            <div className="flex flex-wrap items-center justify-between gap-3 text-rose-700 dark:text-rose-300">
              <div className="flex items-center gap-2">
                <AlertCircle className="h-5 w-5 shrink-0 text-rose-600" aria-hidden="true" />
                <div>
                  <p className="font-semibold">فشل تجهيز التقرير (FAILED)</p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    {job.error || "حدث خطأ غير متوقع أثناء معالجة التقرير."}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {canExport && onExport && (
                  <button
                    type="button"
                    onClick={handleExport}
                    disabled={isPending}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-2.5 text-xs font-semibold text-rose-800 hover:bg-rose-100 disabled:opacity-50 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-200"
                  >
                    <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                    إعادة المحاولة
                  </button>
                )}
                {onReset && (
                  <button
                    type="button"
                    onClick={onReset}
                    className="inline-flex h-8 items-center rounded-lg border px-2.5 text-xs font-medium text-muted-foreground hover:bg-muted"
                  >
                    إغلاق
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
