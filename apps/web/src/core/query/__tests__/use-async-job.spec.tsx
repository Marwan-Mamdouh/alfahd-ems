// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Role } from "@alfahd/types";
import { useAuthStore } from "@/core/auth/auth.store";
import * as jobsApi from "@/core/api/jobs";
import type { JobStatusResponseDto } from "@/core/api/types";
import { useAsyncJob, type UseAsyncJobConfig } from "../use-async-job";

function setAuthUser(role: Role, id = "user-1") {
  useAuthStore.setState({
    user: {
      id,
      email: `${role.toLowerCase()}@alfahd.local`,
      role,
      isActive: true,
      createdAt: "2026-01-01",
    },
  });
}

describe("useAsyncJob", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.restoreAllMocks();
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    useAuthStore.getState().clearSession();
  });

  afterEach(() => {
    vi.useRealTimers();
    cleanup();
    queryClient.clear();
  });

  function renderAsyncJob<TInput, TJob extends JobStatusResponseDto = JobStatusResponseDto>(
    config: UseAsyncJobConfig<TInput, TJob>
  ) {
    let result!: ReturnType<typeof useAsyncJob<TInput, TJob>>;
    function TestComponent() {
      result = useAsyncJob(config);
      return null;
    }

    const rendered = render(
      <QueryClientProvider client={queryClient}>
        <TestComponent />
      </QueryClientProvider>
    );

    return {
      get current() {
        return result;
      },
      unmount: rendered.unmount,
    };
  }

  it("rejects unauthorized roles by default (ADMIN-only) and supports custom allowedRoles", async () => {
    setAuthUser(Role.TECHNICIAN);
    const enqueue = vi.fn().mockResolvedValue({ jobId: "job-unauth-1" });
    const onError = vi.fn();

    const hook = renderAsyncJob<{ filter?: string }>({
      enqueue,
      unauthorizedMessage: "Unauthorized: custom message",
      onError,
    });

    expect(hook.current.isAuthorized).toBe(false);
    expect(hook.current.isAdmin).toBe(false);

    await act(async () => {
      await expect(hook.current.start({ filter: "all" })).rejects.toThrow(
        "Unauthorized: custom message"
      );
    });
    expect(enqueue).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledWith("Unauthorized: custom message");
    await waitFor(() => {
      expect(hook.current.submitError).toBe("Unauthorized: custom message");
    });

    hook.unmount();

    const customHook = renderAsyncJob<{ filter?: string }>({
      enqueue,
      allowedRoles: [Role.TECHNICIAN, Role.ADMIN],
    });
    expect(customHook.current.isAuthorized).toBe(true);
    expect(customHook.current.isAdmin).toBe(false);
  });

  it("deduplicates concurrent start calls into a single enqueue request", async () => {
    setAuthUser(Role.ADMIN);
    let resolveEnqueue!: (value: { jobId: string }) => void;
    const enqueue = vi.fn(
      () =>
        new Promise<{ jobId: string }>((resolve) => {
          resolveEnqueue = resolve;
        })
    );
    const fetchStatusFn = vi.fn().mockResolvedValue({
      id: "job-dedup-1",
      status: "COMPLETED",
      downloadUrl: "https://res.cloudinary.com/demo/raw/upload/file.xlsx",
    } satisfies JobStatusResponseDto);

    const hook = renderAsyncJob<{ warehouseId: string }>({
      enqueue,
      fetchStatusFn,
    });

    let p1!: Promise<string>;
    let p2!: Promise<string>;
    act(() => {
      p1 = hook.current.start({ warehouseId: "wh-1" });
      p2 = hook.current.start({ warehouseId: "wh-1" });
    });

    expect(enqueue).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveEnqueue({ jobId: "job-dedup-1" });
      const [id1, id2] = await Promise.all([p1, p2]);
      expect(id1).toBe("job-dedup-1");
      expect(id2).toBe("job-dedup-1");
    });

    await waitFor(() => {
      expect(hook.current.isCompleted).toBe(true);
    });
    expect(hook.current.jobId).toBe("job-dedup-1");
  });

  it("times out polling after timeoutMs and exposes isTimedOut error state", async () => {
    vi.useFakeTimers();
    setAuthUser(Role.ADMIN);
    const onError = vi.fn();
    const enqueue = vi.fn().mockResolvedValue({ jobId: "job-timeout-1" });
    const fetchStatusFn = vi.fn().mockResolvedValue({
      id: "job-timeout-1",
      status: "RUNNING",
    } satisfies JobStatusResponseDto);

    const hook = renderAsyncJob<void>({
      enqueue,
      fetchStatusFn,
      pollIntervalMs: 1_000,
      timeoutMs: 3_000,
      onError,
    });

    await act(async () => {
      await hook.current.start();
    });

    expect(hook.current.isPolling).toBe(true);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(3_100);
    });

    expect(hook.current.isTimedOut).toBe(true);
    expect(hook.current.isPolling).toBe(false);
    expect(hook.current.error).toBeTruthy();
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it("clears timeout and refetches status on retryPolling", async () => {
    vi.useFakeTimers();
    setAuthUser(Role.ADMIN);
    let callCount = 0;
    const enqueue = vi.fn().mockResolvedValue({ jobId: "job-retry-1" });
    const fetchStatusFn = vi.fn(async (): Promise<JobStatusResponseDto> => {
      callCount += 1;
      if (callCount <= 2) {
        return { id: "job-retry-1", status: "RUNNING" };
      }
      return { id: "job-retry-1", status: "COMPLETED" };
    });

    const hook = renderAsyncJob<void>({
      enqueue,
      fetchStatusFn,
      pollIntervalMs: 5_000,
      timeoutMs: 3_000,
    });

    await act(async () => {
      await hook.current.start();
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(3_100);
    });

    expect(hook.current.isTimedOut).toBe(true);

    await act(async () => {
      hook.current.retryPolling();
    });

    expect(hook.current.isTimedOut).toBe(false);

    await act(async () => {
      await Promise.resolve();
      await vi.advanceTimersByTimeAsync(5_100);
    });

    expect(fetchStatusFn.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(hook.current.isCompleted).toBe(true);
  });

  it("clears jobId, submitError, and downloadError on reset()", async () => {
    setAuthUser(Role.ADMIN);
    const enqueue = vi.fn().mockResolvedValue({ jobId: "job-reset-1" });
    const fetchStatusFn = vi.fn().mockResolvedValue({
      id: "job-reset-1",
      status: "COMPLETED",
      downloadUrl: "/jobs/job-reset-1/download",
    } satisfies JobStatusResponseDto);
    vi.spyOn(jobsApi, "downloadReportFile").mockRejectedValue(new Error("Download failed"));

    const hook = renderAsyncJob<void>({
      enqueue,
      fetchStatusFn,
      defaultFilename: "custom.xlsx",
    });

    await act(async () => {
      await hook.current.start();
    });

    await waitFor(() => {
      expect(hook.current.isCompleted).toBe(true);
    });

    await act(async () => {
      await expect(hook.current.download()).rejects.toThrow("Download failed");
    });

    expect(hook.current.downloadError).toBe("Download failed");

    act(() => {
      hook.current.reset();
    });

    expect(hook.current.jobId).toBeNull();
    expect(hook.current.job).toBeNull();
    expect(hook.current.status).toBeNull();
    expect(hook.current.submitError).toBeNull();
    expect(hook.current.downloadError).toBeNull();
    expect(hook.current.error).toBeNull();
  });

  it("downloads file via downloadReportFile and tracks download error state", async () => {
    setAuthUser(Role.ADMIN);
    const enqueue = vi.fn().mockResolvedValue({ jobId: "job-dl-1" });
    const fetchStatusFn = vi.fn().mockResolvedValue({
      id: "job-dl-1",
      status: "COMPLETED",
      downloadUrl: "https://res.cloudinary.com/demo/raw/upload/export.xlsx",
    } satisfies JobStatusResponseDto);
    const downloadSpy = vi.spyOn(jobsApi, "downloadReportFile").mockResolvedValueOnce();

    const hook = renderAsyncJob<void>({
      enqueue,
      fetchStatusFn,
      defaultFilename: "default-export.xlsx",
      downloadErrorMessage: "Export download failed",
    });

    await act(async () => {
      await hook.current.start();
    });

    await waitFor(() => {
      expect(hook.current.isCompleted).toBe(true);
    });

    await act(async () => {
      await hook.current.download();
    });

    expect(downloadSpy).toHaveBeenCalledWith(
      "https://res.cloudinary.com/demo/raw/upload/export.xlsx",
      "default-export.xlsx"
    );
    expect(hook.current.isDownloading).toBe(false);
    expect(hook.current.downloadError).toBeNull();

    downloadSpy.mockRejectedValueOnce(new Error("Expired link"));

    await act(async () => {
      await expect(hook.current.download("override.xlsx")).rejects.toThrow("Expired link");
    });

    expect(downloadSpy).toHaveBeenLastCalledWith(
      "https://res.cloudinary.com/demo/raw/upload/export.xlsx",
      "override.xlsx"
    );
    expect(hook.current.isDownloading).toBe(false);
    expect(hook.current.downloadError).toBe("Expired link");
  });
});
