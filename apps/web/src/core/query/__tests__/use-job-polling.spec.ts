// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from "axios";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { api } from "@/core/api/axios-instance";
import { queryKeys } from "../query-keys";
import { fetchJobStatus } from "@/core/api/jobs";
import { useJobPolling } from "../use-job-polling";
import type { JobStatusResponseDto } from "@/core/api/types";

describe("Job Polling Query Lifecycle", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.restoreAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: {
          retry: false,
        },
      },
    });
  });

  it("fetches job status and updates query cache correctly", async () => {
    const mockRunningJob: JobStatusResponseDto = {
      id: "job-poll-1",
      status: "RUNNING",
      downloadUrl: null,
      error: null,
    };

    api.defaults.adapter = async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
      return {
        data: { data: mockRunningJob },
        status: 200,
        statusText: "OK",
        headers: {},
        config,
      };
    };

    const key = queryKeys.jobs.status("job-poll-1");
    const result = await queryClient.fetchQuery({
      queryKey: key,
      queryFn: () => fetchJobStatus("job-poll-1"),
    });

    expect(result.id).toBe("job-poll-1");
    expect(result.status).toBe("RUNNING");
    expect(queryClient.getQueryData(key)).toEqual(mockRunningJob);
  });

  it("transitions from RUNNING to COMPLETED and stores outcome payload", async () => {
    const mockCompletedJob: JobStatusResponseDto = {
      id: "job-poll-2",
      status: "COMPLETED",
      downloadUrl: "/jobs/job-poll-2/download",
      error: null,
      inserted: 50,
      skipped: 2,
      errors: [],
    };

    api.defaults.adapter = async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
      return {
        data: { data: mockCompletedJob },
        status: 200,
        statusText: "OK",
        headers: {},
        config,
      };
    };

    const key = queryKeys.jobs.status("job-poll-2");
    const result = await queryClient.fetchQuery({
      queryKey: key,
      queryFn: () => fetchJobStatus("job-poll-2"),
    });

    expect(result.status).toBe("COMPLETED");
    expect(result.downloadUrl).toBe("/jobs/job-poll-2/download");
    expect(result.inserted).toBe(50);
  });

  it("stores generic error when job status is FAILED", async () => {
    const mockFailedJob: JobStatusResponseDto = {
      id: "job-poll-3",
      status: "FAILED",
      downloadUrl: null,
      error: "Report generation failed",
    };

    api.defaults.adapter = async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
      return {
        data: { data: mockFailedJob },
        status: 200,
        statusText: "OK",
        headers: {},
        config,
      };
    };

    const key = queryKeys.jobs.status("job-poll-3");
    const result = await queryClient.fetchQuery({
      queryKey: key,
      queryFn: () => fetchJobStatus("job-poll-3"),
    });

    expect(result.status).toBe("FAILED");
    expect(result.error).toBe("Report generation failed");
  });

  describe("useJobPolling React hook", () => {
    afterEach(() => {
      vi.useRealTimers();
      cleanup();
      queryClient.clear();
    });

    it("polls QUEUED -> RUNNING -> COMPLETED and stops polling at COMPLETED", async () => {
      const states: JobStatusResponseDto[] = [
        { id: "job-1", status: "QUEUED", downloadUrl: null, error: null },
        { id: "job-1", status: "RUNNING", downloadUrl: null, error: null },
        { id: "job-1", status: "COMPLETED", downloadUrl: "/jobs/job-1/download", error: null },
      ];
      let callCount = 0;
      const fetchFn = vi.fn(async () => {
        const idx = Math.min(callCount, states.length - 1);
        callCount += 1;
        return states[idx];
      });
      const onSuccess = vi.fn();

      let latest: ReturnType<typeof useJobPolling> | undefined;
      function Harness() {
        latest = useJobPolling({
          jobId: "job-1",
          pollIntervalMs: 25,
          fetchStatusFn: fetchFn,
          onSuccess,
        });
        return null;
      }

      render(
        React.createElement(
          QueryClientProvider,
          { client: queryClient },
          React.createElement(Harness)
        )
      );

      await waitFor(() => {
        expect(latest?.isCompleted).toBe(true);
      });

      expect(onSuccess).toHaveBeenCalledTimes(1);
      expect(latest?.isPolling).toBe(false);
      const countAtComplete = fetchFn.mock.calls.length;

      await new Promise((r) => setTimeout(r, 80));
      expect(fetchFn.mock.calls.length).toBe(countAtComplete);
    });

    it("stops polling at FAILED and invokes onError once", async () => {
      const fetchFn = vi.fn(async (): Promise<JobStatusResponseDto> => ({
        id: "job-fail",
        status: "FAILED",
        downloadUrl: null,
        error: "Report generation failed",
      }));
      const onError = vi.fn();

      let latest: ReturnType<typeof useJobPolling> | undefined;
      function Harness() {
        latest = useJobPolling({
          jobId: "job-fail",
          pollIntervalMs: 25,
          fetchStatusFn: fetchFn,
          onError,
        });
        return null;
      }

      render(
        React.createElement(
          QueryClientProvider,
          { client: queryClient },
          React.createElement(Harness)
        )
      );

      await waitFor(() => {
        expect(latest?.isFailed).toBe(true);
      });

      expect(onError).toHaveBeenCalledTimes(1);
      expect(onError).toHaveBeenCalledWith("Report generation failed");
      expect(latest?.isPolling).toBe(false);
      const countAtFail = fetchFn.mock.calls.length;

      await new Promise((r) => setTimeout(r, 80));
      expect(fetchFn.mock.calls.length).toBe(countAtFail);
    });

    it("stops polling immediately on 404/403/401 polling error and surfaces safe message", async () => {
      const makeStatusErr = (status: number) =>
        new AxiosError(
          `HTTP ${status}`,
          "ERR_BAD_REQUEST",
          {} as InternalAxiosRequestConfig,
          {},
          {
            status,
            statusText: "Error",
            headers: {},
            config: {} as InternalAxiosRequestConfig,
            data: {},
          }
        );

      const fetchFn = vi.fn().mockRejectedValue(makeStatusErr(404));
      const onError = vi.fn();

      let latest: ReturnType<typeof useJobPolling> | undefined;
      function Harness() {
        latest = useJobPolling({
          jobId: "job-missing",
          pollIntervalMs: 25,
          fetchStatusFn: fetchFn,
          onError,
        });
        return null;
      }

      render(
        React.createElement(
          QueryClientProvider,
          { client: queryClient },
          React.createElement(Harness)
        )
      );

      await waitFor(() => {
        expect(latest?.error).toBe("Job not found or has expired.");
      });

      expect(latest?.isPolling).toBe(false);
      expect(onError).toHaveBeenCalledWith("Job not found or has expired.");

      await new Promise((r) => setTimeout(r, 80));
      expect(fetchFn).toHaveBeenCalledTimes(1);
    });

    it("stops polling on unmount", async () => {
      const fetchFn = vi.fn(async (): Promise<JobStatusResponseDto> => ({
        id: "job-unmount",
        status: "RUNNING",
        downloadUrl: null,
        error: null,
      }));

      function Harness() {
        useJobPolling({
          jobId: "job-unmount",
          pollIntervalMs: 25,
          fetchStatusFn: fetchFn,
        });
        return null;
      }

      const { unmount } = render(
        React.createElement(
          QueryClientProvider,
          { client: queryClient },
          React.createElement(Harness)
        )
      );

      await waitFor(() => {
        expect(fetchFn).toHaveBeenCalled();
      });

      unmount();
      const countAtUnmount = fetchFn.mock.calls.length;

      await new Promise((r) => setTimeout(r, 80));
      expect(fetchFn.mock.calls.length).toBe(countAtUnmount);
    });

    it("sets isTimedOut when timeout elapses and retryPolling resumes status polling without re-enqueue", async () => {
      let currentStatus: JobStatusResponseDto["status"] = "RUNNING";
      const fetchFn = vi.fn(async (): Promise<JobStatusResponseDto> => ({
        id: "job-timeout",
        status: currentStatus,
        downloadUrl: currentStatus === "COMPLETED" ? "/jobs/job-timeout/download" : null,
        error: null,
      }));

      let latest: ReturnType<typeof useJobPolling> | undefined;
      function Harness() {
        latest = useJobPolling({
          jobId: "job-timeout",
          pollIntervalMs: 20,
          timeoutMs: 55,
          fetchStatusFn: fetchFn,
        });
        return null;
      }

      render(
        React.createElement(
          QueryClientProvider,
          { client: queryClient },
          React.createElement(Harness)
        )
      );

      await waitFor(() => {
        expect(latest?.isTimedOut).toBe(true);
      });
      expect(latest?.isPolling).toBe(false);

      currentStatus = "COMPLETED";
      act(() => {
        latest?.retryPolling();
      });

      await waitFor(() => {
        expect(latest?.isCompleted).toBe(true);
      });
      expect(latest?.isTimedOut).toBe(false);
    });

    it("tracks consecutive errors rather than cumulative errors and resets budget on retryPolling", async () => {
      let attempt = 0;
      const fetchFn = vi.fn(async (): Promise<JobStatusResponseDto> => {
        attempt += 1;
        // Attempt 1: error, Attempt 2: RUNNING (resets streak), Attempt 3 & 4: 2 consecutive errors -> stops (maxConsecutiveErrors=2)
        // After retryPolling: Attempt 5: error (allowed because budget reset), Attempt 6: COMPLETED
        if (attempt === 1 || attempt === 3 || attempt === 4 || attempt === 5) {
          throw new Error(`Transient error ${attempt}`);
        }
        if (attempt === 2) {
          return { id: "job-streak", status: "RUNNING", downloadUrl: null, error: null };
        }
        return {
          id: "job-streak",
          status: "COMPLETED",
          downloadUrl: "/jobs/job-streak/download",
          error: null,
        };
      });

      const onError = vi.fn();
      let latest: ReturnType<typeof useJobPolling> | undefined;
      function Harness() {
        latest = useJobPolling({
          jobId: "job-streak",
          pollIntervalMs: 20,
          maxConsecutiveErrors: 2,
          fetchStatusFn: fetchFn,
          onError,
        });
        return null;
      }

      render(
        React.createElement(
          QueryClientProvider,
          { client: queryClient },
          React.createElement(Harness)
        )
      );

      // Should NOT stop at attempt 1 or 3; stops at attempt 4 (2 consecutive errors)
      await waitFor(() => {
        expect(onError).toHaveBeenCalledTimes(1);
      });
      expect(attempt).toBe(4);
      expect(latest?.isPolling).toBe(false);
      expect(latest?.error).toBe("Transient error 4");

      // Retry resets consecutive error counter so attempt 5 doesn't immediately halt polling
      act(() => {
        latest?.retryPolling();
      });

      await waitFor(() => {
        expect(latest?.isCompleted).toBe(true);
      });
      expect(attempt).toBe(6);
    });
  });
});
