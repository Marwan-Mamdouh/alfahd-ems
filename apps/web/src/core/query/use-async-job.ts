"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import { Role } from "@alfahd/types";
import { useAuthStore } from "@/core/auth/auth.store";
import { downloadReportFile } from "@/core/api/jobs";
import { extractErrorMessage } from "@/core/api/errors";
import { useJobPolling } from "@/core/query/use-job-polling";
import type { JobStatusResponseDto } from "@/core/api/types";

export type JobStatusResponse = JobStatusResponseDto;

const DEFAULT_ALLOWED_ROLES: readonly Role[] = [Role.ADMIN];

export interface UseAsyncJobConfig<
  TInput = void,
  TJob extends JobStatusResponse = JobStatusResponse,
> {
  enqueue: (input: TInput) => Promise<{ jobId: string }>;
  fetchStatusFn?: (jobId: string, signal?: AbortSignal) => Promise<TJob>;
  allowedRoles?: readonly Role[];
  pollIntervalMs?: number;
  timeoutMs?: number;
  maxConsecutiveErrors?: number;
  defaultFilename?: string;
  unauthorizedMessage?: string;
  enqueueErrorMessage?: string;
  downloadErrorMessage?: string;
  onSuccess?: (job: TJob) => void;
  onError?: (error: string) => void;
}

export interface UseAsyncJobResult<
  TInput = void,
  TJob extends JobStatusResponse = JobStatusResponse,
> {
  jobId: string | null;
  job: TJob | null;
  status: TJob["status"] | null;
  isAuthorized: boolean;
  isAdmin: boolean;
  isSubmitting: boolean;
  isPolling: boolean;
  isRunning: boolean;
  isCompleted: boolean;
  isFailed: boolean;
  isTimedOut: boolean;
  isDownloading: boolean;
  submitError: string | null;
  downloadError: string | null;
  error: string | null;
  start: (input: TInput) => Promise<string>;
  download: (filename?: string) => Promise<void>;
  retryPolling: () => void;
  reset: () => void;
}

/**
 * Shared hook for role-gated asynchronous jobs with concurrent-submit dedup,
 * TanStack Query v5 polling, error extraction, and optional authenticated file download.
 */
export function useAsyncJob<TInput = void, TJob extends JobStatusResponse = JobStatusResponse>(
  config: UseAsyncJobConfig<TInput, TJob>
): UseAsyncJobResult<TInput, TJob> {
  const {
    enqueue,
    fetchStatusFn,
    allowedRoles = DEFAULT_ALLOWED_ROLES,
    pollIntervalMs,
    timeoutMs,
    maxConsecutiveErrors,
    defaultFilename = "report.xlsx",
    unauthorizedMessage = "Unauthorized: You do not have permission to run this job",
    enqueueErrorMessage = "Failed to enqueue job",
    downloadErrorMessage = "Failed to download file",
    onSuccess,
    onError,
  } = config;

  const [jobId, setJobId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const submittingRef = useRef(false);
  const inFlightEnqueueRef = useRef<Promise<string> | null>(null);
  const enqueueRef = useRef(enqueue);
  const allowedRolesRef = useRef(allowedRoles);
  const unauthorizedMessageRef = useRef(unauthorizedMessage);
  const enqueueErrorMessageRef = useRef(enqueueErrorMessage);
  const onSuccessRef = useRef(onSuccess);
  const onErrorRef = useRef(onError);

  useEffect(() => {
    enqueueRef.current = enqueue;
  }, [enqueue]);

  useEffect(() => {
    allowedRolesRef.current = allowedRoles;
  }, [allowedRoles]);

  useEffect(() => {
    unauthorizedMessageRef.current = unauthorizedMessage;
  }, [unauthorizedMessage]);

  useEffect(() => {
    enqueueErrorMessageRef.current = enqueueErrorMessage;
  }, [enqueueErrorMessage]);

  useEffect(() => {
    onSuccessRef.current = onSuccess;
  }, [onSuccess]);

  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  const authUser = useAuthStore((s) => s.user);
  const userRole = authUser?.role ?? useAuthStore.getState().user?.role;
  const isAuthorized = Boolean(userRole && allowedRoles.includes(userRole));
  const isAdmin = userRole === Role.ADMIN;

  const {
    job: polledJob,
    status,
    isPolling,
    isCompleted,
    isFailed,
    isTimedOut,
    error: pollingError,
    retryPolling,
  } = useJobPolling({
    jobId,
    enabled: Boolean(jobId),
    pollIntervalMs,
    timeoutMs,
    maxConsecutiveErrors,
    fetchStatusFn,
    onSuccess: (completedJob) => {
      onSuccessRef.current?.(completedJob as TJob);
    },
    onError: (err) => {
      onErrorRef.current?.(err);
    },
  });

  const job = polledJob as TJob | null;

  const start = useCallback(
    async (input: TInput): Promise<string> => {
      const currentRole = useAuthStore.getState().user?.role;
      if (!currentRole || !allowedRolesRef.current.includes(currentRole)) {
        const msg = unauthorizedMessageRef.current;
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
          const result = await enqueueRef.current(input);
          setJobId(result.jobId);
          return result.jobId;
        } catch (err) {
          const msg = extractErrorMessage(err, enqueueErrorMessageRef.current);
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
    async (filename = defaultFilename) => {
      const target = job?.downloadUrl || jobId;
      if (!target) return;
      try {
        setIsDownloading(true);
        setDownloadError(null);
        await downloadReportFile(target, filename);
      } catch (err) {
        const msg = extractErrorMessage(err, downloadErrorMessage);
        setDownloadError(msg);
        throw err;
      } finally {
        setIsDownloading(false);
      }
    },
    [job?.downloadUrl, jobId, defaultFilename, downloadErrorMessage]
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
    isAuthorized,
    isAdmin,
    isSubmitting,
    isPolling,
    isRunning: isSubmitting || isPolling,
    isCompleted,
    isFailed,
    isTimedOut,
    isDownloading,
    submitError,
    downloadError,
    error: submitError || pollingError,
    start,
    download,
    retryPolling,
    reset,
  };
}
