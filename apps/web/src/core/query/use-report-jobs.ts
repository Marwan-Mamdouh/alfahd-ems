"use client";

import { useCallback } from "react";
import { Role } from "@alfahd/types";
import {
  enqueueAttendanceReport,
  enqueueRouterExport,
  uploadIpCsvFile,
  fetchIpImportStatus,
} from "@/core/api/jobs";
import { useAsyncJob } from "@/core/query/use-async-job";
import type {
  AttendanceQueryDto,
  RouterReportQueryDto,
  JobStatusResponseDto,
} from "@/core/api/types";

export interface ReportJobHookOptions {
  onSuccess?: (job: JobStatusResponseDto) => void;
  onError?: (error: string) => void;
}

const ADMIN_ONLY_ROLES: readonly Role[] = [Role.ADMIN];

/**
 * Hook for generating and downloading Attendance Excel reports (F2).
 */
export function useAttendanceReport(options?: ReportJobHookOptions) {
  const {
    jobId,
    job,
    status,
    isAdmin,
    isRunning,
    isDownloading,
    downloadError,
    isCompleted,
    isFailed,
    isTimedOut,
    error,
    start,
    download,
    retryPolling,
    reset,
  } = useAsyncJob<AttendanceQueryDto | undefined>({
    enqueue: enqueueAttendanceReport,
    allowedRoles: ADMIN_ONLY_ROLES,
    defaultFilename: "attendance-report.xlsx",
    unauthorizedMessage: "Unauthorized: Only administrators can generate attendance reports",
    enqueueErrorMessage: "Failed to enqueue attendance report",
    downloadErrorMessage: "Failed to download attendance report",
    onSuccess: options?.onSuccess,
    onError: options?.onError,
  });

  const generateReport = useCallback(
    (query?: AttendanceQueryDto): Promise<string> => start(query),
    [start]
  );

  return {
    jobId,
    job,
    status,
    isAdmin,
    isGenerating: isRunning,
    isDownloading,
    downloadError,
    isCompleted,
    isFailed,
    isTimedOut,
    error,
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
  const {
    jobId,
    job,
    status,
    isAdmin,
    isRunning,
    isDownloading,
    downloadError,
    isCompleted,
    isFailed,
    isTimedOut,
    error,
    start,
    download,
    retryPolling,
    reset,
  } = useAsyncJob<RouterReportQueryDto | undefined>({
    enqueue: enqueueRouterExport,
    allowedRoles: ADMIN_ONLY_ROLES,
    defaultFilename: "router-inventory-report.xlsx",
    unauthorizedMessage: "Unauthorized: Only administrators can export router inventory",
    enqueueErrorMessage: "Failed to enqueue router export",
    downloadErrorMessage: "Failed to download router inventory report",
    onSuccess: options?.onSuccess,
    onError: options?.onError,
  });

  const exportRouters = useCallback(
    (dto?: RouterReportQueryDto): Promise<string> => start(dto),
    [start]
  );

  return {
    jobId,
    job,
    status,
    isAdmin,
    isExporting: isRunning,
    isDownloading,
    downloadError,
    isCompleted,
    isFailed,
    isTimedOut,
    error,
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
  const {
    jobId,
    job,
    status,
    isAdmin,
    isRunning,
    isCompleted,
    isFailed,
    isTimedOut,
    error,
    start,
    retryPolling,
    reset,
  } = useAsyncJob<File>({
    enqueue: uploadIpCsvFile,
    fetchStatusFn: fetchIpImportStatus,
    allowedRoles: ADMIN_ONLY_ROLES,
    unauthorizedMessage: "Unauthorized: Only administrators can import IP addresses",
    enqueueErrorMessage: "Failed to upload IP CSV",
    onSuccess: options?.onSuccess,
    onError: options?.onError,
  });

  const importFile = useCallback((file: File): Promise<string> => start(file), [start]);

  return {
    jobId,
    job,
    status,
    isAdmin,
    isImporting: isRunning,
    isCompleted,
    isFailed,
    isTimedOut,
    error,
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
