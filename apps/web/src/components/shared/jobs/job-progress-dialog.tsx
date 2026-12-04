"use client";

import React, { useState } from "react";
import {
  Loader2,
  Download,
  AlertCircle,
  CheckCircle2,
  Upload,
  Clock,
  RotateCw,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Role } from "@alfahd/types";
import { useAuthStore } from "@/core/auth/auth.store";
import { ENDPOINTS } from "@/core/api/endpoints";
import { CsvDropzone } from "@/components/shared/csv/csv-dropzone";
import { ImportSummary } from "@/components/shared/csv/import-summary";
import { useJobPolling } from "@/core/query/use-job-polling";
import {
  uploadCsvFile,
  downloadReportFile,
  fetchJobStatus,
  fetchIpImportStatus,
} from "@/core/api/jobs";
import type { JobStatusResponseDto } from "@/core/api/types";

export type JobDialogMode = "import" | "export";

export interface JobProgressDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode?: JobDialogMode;
  title: string;
  description?: string;
  uploadEndpoint?: string;
  requiredCsvHeaders?: string[];
  initialJobId?: string | null;
  downloadFilename?: string;
  fetchStatusFn?: (jobId: string, signal?: AbortSignal) => Promise<JobStatusResponseDto>;
  onJobComplete?: (job: JobStatusResponseDto) => void;
}

export function JobProgressDialog({
  open,
  onOpenChange,
  mode = "import",
  title,
  description,
  uploadEndpoint,
  requiredCsvHeaders,
  initialJobId = null,
  downloadFilename = "report.xlsx",
  fetchStatusFn,
  onJobComplete,
}: JobProgressDialogProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadedJobId, setUploadedJobId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);

  const authUser = useAuthStore((s) => s.user);
  const userRole = authUser?.role ?? useAuthStore.getState().user?.role;
  const isAdmin = userRole === Role.ADMIN;

  const activeJobId = uploadedJobId ?? initialJobId;

  const resolvedFetchStatusFn =
    fetchStatusFn ??
    (uploadEndpoint === ENDPOINTS.ipAddresses.import ||
    uploadEndpoint?.endsWith("/ip-addresses/import")
      ? fetchIpImportStatus
      : fetchJobStatus);

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      setSelectedFile(null);
      setUploadedJobId(null);
      setIsSubmitting(false);
      setSubmitError(null);
      setDownloadError(null);
      setIsDownloading(false);
    }
    onOpenChange(nextOpen);
  };

  const { job, status, isPolling, isCompleted, isFailed, isTimedOut, error, retryPolling } =
    useJobPolling({
      jobId: activeJobId,
      enabled: open && Boolean(activeJobId),
      fetchStatusFn: resolvedFetchStatusFn,
      onSuccess: (completedJob) => {
        onJobComplete?.(completedJob);
      },
    });

  const handleStartUpload = async () => {
    if (!selectedFile || !uploadEndpoint) return;

    const currentRole = useAuthStore.getState().user?.role;
    if (currentRole !== Role.ADMIN) {
      setSubmitError("Unauthorized: Only administrators can trigger imports");
      return;
    }

    try {
      setIsSubmitting(true);
      setSubmitError(null);
      const result = await uploadCsvFile(uploadEndpoint, selectedFile);
      setUploadedJobId(result.jobId);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Failed to upload and enqueue import job"
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDownload = async () => {
    const target = job?.downloadUrl || activeJobId;
    if (!target) return;
    try {
      setIsDownloading(true);
      setDownloadError(null);
      await downloadReportFile(target, downloadFilename);
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : "Download failed");
    } finally {
      setIsDownloading(false);
    }
  };

  const handleReset = () => {
    setSelectedFile(null);
    setUploadedJobId(null);
    setSubmitError(null);
    setDownloadError(null);
  };

  const showPollingError = Boolean(error) && !isPolling && !isCompleted && !isFailed && !isTimedOut;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md" data-testid="job-progress-dialog">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>

        <div className="py-2 space-y-4">
          {/* STEP 1: File selection for import mode when no job is active */}
          {mode === "import" && !activeJobId && (
            <div className="space-y-4">
              {!isAdmin && (
                <div
                  role="alert"
                  className="flex items-center gap-2 p-3 text-sm text-destructive rounded-lg bg-destructive/10 border border-destructive/20"
                >
                  <AlertCircle className="size-4 shrink-0" />
                  <span>عذراً، عمليات الاستيراد والتقارير مقتصرة على مديري النظام فقط (ADMIN).</span>
                </div>
              )}
              <CsvDropzone
                onFileSelect={setSelectedFile}
                selectedFile={selectedFile}
                requiredHeaders={requiredCsvHeaders}
                disabled={isSubmitting || !isAdmin}
              />
              {submitError && (
                <div
                  role="alert"
                  className="flex items-center gap-2 p-3 text-sm text-destructive rounded-lg bg-destructive/10 border border-destructive/20"
                >
                  <AlertCircle className="size-4 shrink-0" />
                  <span>{submitError}</span>
                </div>
              )}
            </div>
          )}

          {/* STEP 2: Job Active / Polling state */}
          {isPolling && (
            <div
              className="flex flex-col items-center justify-center p-8 text-center space-y-3"
              data-testid="job-polling-state"
            >
              <div className="relative flex items-center justify-center size-14 rounded-full bg-primary/10 text-primary">
                <Loader2 className="size-7 animate-spin" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-medium">
                  {status === "QUEUED" ? "Waiting in background queue..." : "Processing job..."}
                </p>
                <p className="text-xs text-muted-foreground">
                  This may take a few moments. Please keep this window open.
                </p>
              </div>
            </div>
          )}

          {/* STEP 2.5: Polling Timeout / Recoverable Polling Error */}
          {isTimedOut && (
            <div
              className="rounded-xl border border-amber-500/20 bg-amber-500/10 p-4 text-sm space-y-3 text-amber-900 dark:text-amber-200"
              data-testid="job-timeout-state"
            >
              <div className="flex items-center gap-2 font-medium">
                <Clock className="size-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>{error}</span>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={retryPolling}
                className="gap-2"
                data-testid="retry-polling-btn"
              >
                <RotateCw className="size-3.5" />
                <span>Retry Status Check</span>
              </Button>
            </div>
          )}

          {showPollingError && (
            <div
              role="alert"
              className="rounded-xl border border-destructive/20 bg-destructive/10 p-4 text-sm text-destructive space-y-3"
              data-testid="job-polling-error-state"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="size-5 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-semibold">Unable to check job status</p>
                  <p className="text-xs text-destructive/90">{error}</p>
                </div>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={retryPolling}
                className="gap-2"
                data-testid="retry-polling-error-btn"
              >
                <RotateCw className="size-3.5" />
                <span>Retry Status Check</span>
              </Button>
            </div>
          )}

          {/* STEP 3: Job Completed */}
          {isCompleted && (
            <div className="space-y-4" data-testid="job-completed-state">
              <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 font-medium text-sm">
                <CheckCircle2 className="size-5 shrink-0" />
                <span>
                  {mode === "export"
                    ? "Report generated successfully!"
                    : "Import processed successfully!"}
                </span>
              </div>

              {mode === "import" && job && (
                <ImportSummary inserted={job.inserted} skipped={job.skipped} errors={job.errors} />
              )}

              {mode === "export" && (
                <div className="flex flex-col items-center justify-center p-6 border rounded-xl bg-muted/20 text-center space-y-3">
                  <p className="text-sm text-muted-foreground">
                    Your Excel report has been prepared and is ready for download.
                  </p>
                  <Button
                    type="button"
                    onClick={handleDownload}
                    disabled={isDownloading}
                    className="gap-2"
                    data-testid="download-report-btn"
                  >
                    {isDownloading ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <Download className="size-4" />
                    )}
                    <span>Download Report (.xlsx)</span>
                  </Button>
                  {downloadError && (
                    <div
                      role="alert"
                      className="flex items-center gap-2 p-2.5 text-xs text-destructive rounded-lg bg-destructive/10 border border-destructive/20 w-full text-left"
                      data-testid="job-download-error"
                    >
                      <AlertCircle className="size-4 shrink-0" />
                      <span>{downloadError}</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* STEP 4: Job Failed */}
          {isFailed && (
            <div
              className="flex items-start gap-3 p-4 text-sm text-destructive rounded-xl bg-destructive/10 border border-destructive/20"
              data-testid="job-failed-state"
            >
              <AlertCircle className="size-5 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold">Operation failed</p>
                <p className="text-xs text-destructive/90">
                  {error || "The background job encountered an error."}
                </p>
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          {mode === "import" && !activeJobId && (
            <Button
              type="button"
              onClick={handleStartUpload}
              disabled={!selectedFile || isSubmitting || !isAdmin}
              className="gap-2"
              data-testid="start-import-btn"
            >
              {isSubmitting ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Upload className="size-4" />
              )}
              <span>Upload & Import</span>
            </Button>
          )}

          {isFailed && mode === "import" && (
            <Button type="button" variant="outline" onClick={handleReset}>
              Try Again
            </Button>
          )}

          {(isCompleted ||
            isFailed ||
            isTimedOut ||
            showPollingError ||
            (!activeJobId && mode === "import")) && (
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isPolling}
            >
              Close
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
