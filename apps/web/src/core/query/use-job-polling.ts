"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { fetchJobStatus } from "@/core/api/jobs";
import { extractErrorMessage, httpStatus } from "@/core/api/errors";
import { queryKeys } from "@/core/query/query-keys";
import type { JobStatusResponseDto } from "@/core/api/types";

const NON_RETRYABLE_POLL_STATUSES = new Set([400, 401, 403, 404, 410]);

function isNonRetryablePollingError(err: unknown): boolean {
  const status = httpStatus(err);
  return status !== undefined && NON_RETRYABLE_POLL_STATUSES.has(status);
}

function mapPollingErrorMessage(err: unknown): string {
  const status = httpStatus(err);
  if (status === 401) {
    return "Unauthorized: Your session has expired. Please sign in again.";
  }
  if (status === 403) {
    return "Forbidden: You do not have permission to access this job.";
  }
  if (status === 404 || status === 410) {
    return "Job not found or has expired.";
  }
  return extractErrorMessage(err, "Failed to fetch job status");
}

export interface UseJobPollingOptions {
  jobId: string | null;
  enabled?: boolean;
  pollIntervalMs?: number;
  timeoutMs?: number;
  maxConsecutiveErrors?: number;
  fetchStatusFn?: (jobId: string, signal?: AbortSignal) => Promise<JobStatusResponseDto>;
  onSuccess?: (job: JobStatusResponseDto) => void;
  onError?: (error: string) => void;
}

export interface UseJobPollingResult {
  job: JobStatusResponseDto | null;
  status: JobStatusResponseDto["status"] | null;
  isPolling: boolean;
  isCompleted: boolean;
  isFailed: boolean;
  isTimedOut: boolean;
  error: string | null;
  refetch: () => void;
  retryPolling: () => void;
  isLoading: boolean;
}

export function useJobPolling({
  jobId,
  enabled = true,
  pollIntervalMs = 2_000,
  timeoutMs = 120_000,
  maxConsecutiveErrors = 3,
  fetchStatusFn = fetchJobStatus,
  onSuccess,
  onError,
}: UseJobPollingOptions): UseJobPollingResult {
  const [timedOutJobId, setTimedOutJobId] = useState<string | null>(null);
  const [consecutiveErrorState, setConsecutiveErrorState] = useState<{
    jobId: string | null;
    count: number;
  }>({ jobId: null, count: 0 });
  const consecutiveErrorsRef = useRef(0);
  const startTimeRef = useRef<number | null>(null);
  const completedHandledRef = useRef<string | null>(null);
  const failedHandledRef = useRef<string | null>(null);
  const pollingErrorHandledRef = useRef<boolean>(false);
  const onSuccessRef = useRef(onSuccess);
  const onErrorRef = useRef(onError);

  useEffect(() => {
    onSuccessRef.current = onSuccess;
  }, [onSuccess]);

  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  // Derived timeout & consecutive-error state tied strictly to current jobId
  const isTimedOut = Boolean(jobId && timedOutJobId === jobId);
  const consecutiveErrorCount =
    consecutiveErrorState.jobId === jobId ? consecutiveErrorState.count : 0;

  // Reset tracking refs when jobId changes
  useEffect(() => {
    startTimeRef.current = Date.now();
    consecutiveErrorsRef.current = 0;
    completedHandledRef.current = null;
    failedHandledRef.current = null;
    pollingErrorHandledRef.current = false;
  }, [jobId]);

  const isEnabled = Boolean(jobId) && enabled;

  const query = useQuery({
    queryKey: queryKeys.jobs.status(jobId ?? ""),
    queryFn: async ({ signal }) => {
      try {
        const data = await fetchStatusFn(jobId!, signal);
        consecutiveErrorsRef.current = 0;
        setConsecutiveErrorState({ jobId, count: 0 });
        return data;
      } catch (err) {
        consecutiveErrorsRef.current += 1;
        setConsecutiveErrorState({ jobId, count: consecutiveErrorsRef.current });
        throw err;
      }
    },
    enabled: isEnabled,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchInterval: (q) => {
      if (!isEnabled || isTimedOut) return false;

      const data = q.state.data;
      if (data?.status === "COMPLETED" || data?.status === "FAILED") {
        return false;
      }

      if (q.state.status === "error") {
        if (
          isNonRetryablePollingError(q.state.error) ||
          consecutiveErrorsRef.current >= maxConsecutiveErrors
        ) {
          return false;
        }
      }

      const startTime = startTimeRef.current ?? Date.now();
      const elapsed = Date.now() - startTime;
      if (elapsed >= timeoutMs) {
        return false;
      }

      return pollIntervalMs;
    },
    staleTime: 0,
    gcTime: 60_000,
  });

  const job = query.data ?? null;
  const status = job?.status ?? null;
  const isCompleted = status === "COMPLETED";
  const isFailed = status === "FAILED";
  const hasPollingStoppedOnError =
    Boolean(query.error) &&
    (isNonRetryablePollingError(query.error) || consecutiveErrorCount >= maxConsecutiveErrors);

  const isPolling =
    isEnabled &&
    !isTimedOut &&
    !isCompleted &&
    !isFailed &&
    !hasPollingStoppedOnError &&
    (status === "QUEUED" || status === "RUNNING" || status === null);

  // Handle completion callback once per jobId
  useEffect(() => {
    if (isCompleted && job && completedHandledRef.current !== job.id) {
      completedHandledRef.current = job.id;
      onSuccessRef.current?.(job);
    }
  }, [isCompleted, job]);

  // Handle failure callback once per jobId
  useEffect(() => {
    if (isFailed && job && failedHandledRef.current !== job.id) {
      failedHandledRef.current = job.id;
      onErrorRef.current?.(job.error || "Job failed");
    }
  }, [isFailed, job]);

  // Handle polling error callback once polling stops on error
  useEffect(() => {
    if (
      isEnabled &&
      !isCompleted &&
      !isFailed &&
      !isTimedOut &&
      hasPollingStoppedOnError &&
      query.error &&
      !pollingErrorHandledRef.current
    ) {
      pollingErrorHandledRef.current = true;
      onErrorRef.current?.(mapPollingErrorMessage(query.error));
    }
  }, [hasPollingStoppedOnError, isCompleted, isEnabled, isFailed, isTimedOut, query.error]);

  // Handle polling timeout error
  useEffect(() => {
    if (!isEnabled || isCompleted || isFailed || isTimedOut || hasPollingStoppedOnError) return;

    const timer = setTimeout(() => {
      if (jobId) {
        setTimedOutJobId(jobId);
      }
      onErrorRef.current?.(
        "استغرقت معالجة الطلب وقتاً أطول من المتوقع (120 ثانية). يمكنك إعادة التحقق من الحالة."
      );
    }, timeoutMs);

    return () => clearTimeout(timer);
  }, [hasPollingStoppedOnError, isEnabled, isCompleted, isFailed, isTimedOut, timeoutMs, jobId]);

  const retryPolling = useCallback(() => {
    startTimeRef.current = Date.now();
    consecutiveErrorsRef.current = 0;
    pollingErrorHandledRef.current = false;
    setConsecutiveErrorState({ jobId, count: 0 });
    setTimedOutJobId(null);
    void query.refetch();
  }, [jobId, query]);

  let resolvedError: string | null = null;
  if (isTimedOut) {
    resolvedError =
      "استغرقت معالجة الطلب وقتاً أطول من المتوقع (120 ثانية). يمكنك إعادة التحقق من الحالة دون إعادة رفع الملف.";
  } else if (isFailed) {
    resolvedError = job?.error || "Job execution failed";
  } else if (query.error) {
    resolvedError = mapPollingErrorMessage(query.error);
  }

  return {
    job,
    status,
    isPolling,
    isCompleted,
    isFailed,
    isTimedOut,
    error: resolvedError,
    refetch: () => {
      void query.refetch();
    },
    retryPolling,
    isLoading: query.isLoading,
  };
}
