"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import { Role } from "@alfahd/types";
import { useAuthStore } from "@/core/auth/auth.store";
import {
  enqueueAttendanceReport,
  enqueueRouterExport,
  uploadIpCsvFile,
  fetchIpImportStatus,
  downloadReportFile,
} from "@/core/api/jobs";
import { extractErrorMessage } from "@/core/api/errors";
import { useJobPolling } from "@/core/query/use-job-polling";
import type {
  AttendanceQueryDto,
  RouterReportQueryDto,
  JobStatusResponseDto,
} from "@/core/api/types";

export interface ReportJobHookOptions {
  onSuccess?: (job: JobStatusResponseDto) => void;
  onError?: (error: string) => void;
}

/**
 * Hook for generating and downloading Attendance Excel reports (F2).
 */
export function useAttendanceReport(options?: ReportJobHookOptions) {
  const [jobId, setJobId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const submittingRef = useRef(false);
  const inFlightEnqueueRef = useRef<Promise<string> | null>(null);
  const onSuccessRef = useRef(options?.onSuccess);
  const onErrorRef = useRef(options?.onError);

  useEffect(() => {
    onSuccessRef.current = options?.onSuccess;
  }, [options?.onSuccess]);

  useEffect(() => {
    onErrorRef.current = options?.onError;
  }, [options?.onError]);

  const authUser = useAuthStore((s) => s.user);
  const userRole = authUser?.role ?? useAuthStore.getState().user?.role;
  const isAdmin = userRole === Role.ADMIN;

  const { job, status, isPolling, isCompleted, isFailed, isTimedOut, error, retryPolling } =
    useJobPolling({
      jobId,
      enabled: Boolean(jobId),
      onSuccess: (completedJob) => {
        onSuccessRef.current?.(completedJob);
      },
      onError: (err) => {
        onErrorRef.current?.(err);
      },
    });

  const generateReport = useCallback(
    async (query?: AttendanceQueryDto): Promise<string> => {
      const currentRole = useAuthStore.getState().user?.role;
      if (currentRole !== Role.ADMIN) {
        const msg = "Unauthorized: Only administrators can generate attendance reports";
        setSubmitError(msg);
        onErrorRef.current?.(msg);
        throw new Error(msg);
      }

      if (inFlightEnqueueRef.current) {
        return inFlightEnqueueRef.current;
      }

      if (submittingRef.current || (isPolling && jobId)) {
        return jobId ?? "";
      }

      submittingRef.current = true;
      const promise = (async () => {
        try {
          setIsSubmitting(true);
          setSubmitError(null);
          setDownloadError(null);
          const result = await enqueueAttendanceReport(query);
          setJobId(result.jobId);
          return result.jobId;
        } catch (err) {
          const msg = extractErrorMessage(err, "Failed to enqueue attendance report");
          setSubmitError(msg);
          onErrorRef.current?.(msg);
          throw err;
        } finally {
          submittingRef.current = false;
          inFlightEnqueueRef.current = null;
          setIsSubmitting(false);
        }
      })();

      inFlightEnqueueRef.current = promise;
      return promise;
    },
    [isPolling, jobId]
  );

  const download = useCallback(
    async (filename = "attendance-report.xlsx") => {
      const target = job?.downloadUrl || jobId;
      if (!target) return;
      try {
        setIsDownloading(true);
        setDownloadError(null);
        await downloadReportFile(target, filename);
      } catch (err) {
        const msg = extractErrorMessage(err, "Failed to download attendance report");
        setDownloadError(msg);
        throw err;
      } finally {
        setIsDownloading(false);
      }
    },
    [job?.downloadUrl, jobId]
  );

  const reset = useCallback(() => {
    setJobId(null);
    setSubmitError(null);
    setDownloadError(null);
  }, []);

  return {
    jobId,
    job,
    status,
    isAdmin,
    isGenerating: isSubmitting || isPolling,
    isDownloading,
    downloadError,
    isCompleted,
    isFailed,
    isTimedOut,
    error: submitError || error,
    generateReport,
    download,
    retryPolling,
    reset,
  };
}

/**
 * Hook for generating and downloading Router Inventory Excel reports (F5).
 */
export function useRouterExport(options?: ReportJobHookOptions) {
  const [jobId, setJobId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const submittingRef = useRef(false);
  const inFlightEnqueueRef = useRef<Promise<string> | null>(null);
  const onSuccessRef = useRef(options?.onSuccess);
  const onErrorRef = useRef(options?.onError);

  useEffect(() => {
    onSuccessRef.current = options?.onSuccess;
  }, [options?.onSuccess]);

  useEffect(() => {
    onErrorRef.current = options?.onError;
  }, [options?.onError]);

  const authUser = useAuthStore((s) => s.user);
  const userRole = authUser?.role ?? useAuthStore.getState().user?.role;
  const isAdmin = userRole === Role.ADMIN;

  const { job, status, isPolling, isCompleted, isFailed, isTimedOut, error, retryPolling } =
    useJobPolling({
      jobId,
      enabled: Boolean(jobId),
      onSuccess: (completedJob) => {
        onSuccessRef.current?.(completedJob);
      },
      onError: (err) => {
        onErrorRef.current?.(err);
      },
    });

  const exportRouters = useCallback(
    async (dto?: RouterReportQueryDto): Promise<string> => {
      const currentRole = useAuthStore.getState().user?.role;
      if (currentRole !== Role.ADMIN) {
        const msg = "Unauthorized: Only administrators can export router inventory";
        setSubmitError(msg);
        onErrorRef.current?.(msg);
        throw new Error(msg);
      }

      if (inFlightEnqueueRef.current) {
        return inFlightEnqueueRef.current;
      }

      if (submittingRef.current || (isPolling && jobId)) {
        return jobId ?? "";
      }

      submittingRef.current = true;
      const promise = (async () => {
        try {
          setIsSubmitting(true);
          setSubmitError(null);
          setDownloadError(null);
          const result = await enqueueRouterExport(dto);
          setJobId(result.jobId);
          return result.jobId;
        } catch (err) {
          const msg = extractErrorMessage(err, "Failed to enqueue router export");
          setSubmitError(msg);
          onErrorRef.current?.(msg);
          throw err;
        } finally {
          submittingRef.current = false;
          inFlightEnqueueRef.current = null;
          setIsSubmitting(false);
        }
      })();

      inFlightEnqueueRef.current = promise;
      return promise;
    },
    [isPolling, jobId]
  );

  const download = useCallback(
    async (filename = "router-inventory-report.xlsx") => {
      const target = job?.downloadUrl || jobId;
      if (!target) return;
      try {
        setIsDownloading(true);
        setDownloadError(null);
        await downloadReportFile(target, filename);
      } catch (err) {
        const msg = extractErrorMessage(err, "Failed to download router inventory report");
        setDownloadError(msg);
        throw err;
      } finally {
        setIsDownloading(false);
      }
    },
    [job?.downloadUrl, jobId]
  );

  const reset = useCallback(() => {
    setJobId(null);
    setSubmitError(null);
    setDownloadError(null);
  }, []);

  return {
    jobId,
    job,
    status,
    isAdmin,
    isExporting: isSubmitting || isPolling,
    isDownloading,
    downloadError,
    isCompleted,
    isFailed,
    isTimedOut,
    error: submitError || error,
    exportRouters,
    download,
    retryPolling,
    reset,
  };
}

/**
 * Hook for bulk IPv4 address CSV upload, background processing, and outcome reporting (F6).
 */
export function useIpImport(options?: ReportJobHookOptions) {
  const [jobId, setJobId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const submittingRef = useRef(false);
  const inFlightEnqueueRef = useRef<Promise<string> | null>(null);
  const onSuccessRef = useRef(options?.onSuccess);
  const onErrorRef = useRef(options?.onError);

  useEffect(() => {
    onSuccessRef.current = options?.onSuccess;
  }, [options?.onSuccess]);

  useEffect(() => {
    onErrorRef.current = options?.onError;
  }, [options?.onError]);

  const authUser = useAuthStore((s) => s.user);
  const userRole = authUser?.role ?? useAuthStore.getState().user?.role;
  const isAdmin = userRole === Role.ADMIN;

  const { job, status, isPolling, isCompleted, isFailed, isTimedOut, error, retryPolling } =
    useJobPolling({
      jobId,
      enabled: Boolean(jobId),
      fetchStatusFn: fetchIpImportStatus,
      onSuccess: (completedJob) => {
        onSuccessRef.current?.(completedJob);
      },
      onError: (err) => {
        onErrorRef.current?.(err);
      },
    });

  const importFile = useCallback(
    async (file: File): Promise<string> => {
      const currentRole = useAuthStore.getState().user?.role;
      if (currentRole !== Role.ADMIN) {
        const msg = "Unauthorized: Only administrators can import IP addresses";
        setSubmitError(msg);
        onErrorRef.current?.(msg);
        throw new Error(msg);
      }

      if (inFlightEnqueueRef.current) {
        return inFlightEnqueueRef.current;
      }

      if (submittingRef.current || (isPolling && jobId)) {
        return jobId ?? "";
      }

      submittingRef.current = true;
      const promise = (async () => {
        try {
          setIsSubmitting(true);
          setSubmitError(null);
          const result = await uploadIpCsvFile(file);
          setJobId(result.jobId);
          return result.jobId;
        } catch (err) {
          const msg = extractErrorMessage(err, "Failed to upload IP CSV");
          setSubmitError(msg);
          onErrorRef.current?.(msg);
          throw err;
        } finally {
          submittingRef.current = false;
          inFlightEnqueueRef.current = null;
          setIsSubmitting(false);
        }
      })();

      inFlightEnqueueRef.current = promise;
      return promise;
    },
    [isPolling, jobId]
  );

  const reset = useCallback(() => {
    setJobId(null);
    setSubmitError(null);
  }, []);

  return {
    jobId,
    job,
    status,
    isAdmin,
    isImporting: isSubmitting || isPolling,
    isCompleted,
    isFailed,
    isTimedOut,
    error: submitError || error,
    summary: {
      inserted: job?.inserted ?? 0,
      skipped: job?.skipped ?? 0,
      errors: job?.errors ?? [],
    },
    importFile,
    retryPolling,
    reset,
  };
}
