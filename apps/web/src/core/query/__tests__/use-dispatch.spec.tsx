// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import * as dispatchApi from "@/core/api/dispatch";
import {
  useAssignmentBatches,
  useConfirmAssignmentBatch,
  useDecideAssignmentSuggestion,
  useMorningBatchSettings,
  usePreviewTechnicianRedistribution,
  useRunMorningBatch,
  useUpdateMorningBatchSettings,
} from "@/core/query/use-dispatch";

function createWrapper() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

describe("use-dispatch hooks", () => {
  it("loads morning batch settings and batches list", async () => {
    const settings = {
      enabled: true,
      cronTime: "08:00",
      weekdays: [0, 1, 2, 3, 4],
      dailyCap: 8,
      loadPenaltyKm: 3,
    };
    const batch = {
      id: "batch-1",
      type: "MORNING" as const,
      status: "DRAFT" as const,
      runDate: "2026-12-29",
      triggeredBy: null,
      technicianSnapshots: {},
      unplacedTicketIds: [],
      createdAt: "2026-12-29T06:00:00.000Z",
      updatedAt: "2026-12-29T06:00:00.000Z",
    };
    vi.spyOn(dispatchApi, "getMorningBatchSettings").mockResolvedValueOnce(settings);
    vi.spyOn(dispatchApi, "listAssignmentBatches").mockResolvedValueOnce({
      items: [batch],
      total: 1,
    });

    const wrapper = createWrapper();
    const { result: settingsResult } = renderHook(() => useMorningBatchSettings(), { wrapper });
    const { result: listResult } = renderHook(() => useAssignmentBatches({ page: 1 }), { wrapper });

    await waitFor(() => expect(settingsResult.current.data).toEqual(settings));
    await waitFor(() => expect(listResult.current.data?.total).toBe(1));
  });

  it("exposes mutation hooks backed by dispatch API functions", async () => {
    const batch = {
      id: "batch-2",
      type: "MORNING" as const,
      status: "COMPLETED" as const,
      runDate: "2026-12-29",
      triggeredBy: "admin-1",
      technicianSnapshots: {},
      unplacedTicketIds: [],
      createdAt: "2026-12-29T06:00:00.000Z",
      updatedAt: "2026-12-29T06:00:00.000Z",
    };
    vi.spyOn(dispatchApi, "runMorningBatch").mockResolvedValueOnce(batch);
    vi.spyOn(dispatchApi, "confirmAssignmentBatch").mockResolvedValueOnce(batch);
    vi.spyOn(dispatchApi, "updateMorningBatchSettings").mockResolvedValueOnce({
      enabled: false,
      cronTime: "08:00",
      weekdays: [0, 1, 2, 3, 4],
      dailyCap: 8,
      loadPenaltyKm: 3,
    });
    vi.spyOn(dispatchApi, "decideAssignmentSuggestion").mockResolvedValueOnce({
      id: "sug-1",
      batchId: "batch-2",
      ticketId: "tkt-1",
      suggestedTechnicianId: "tech-1",
      confirmedTechnicianId: null,
      status: "REJECTED",
      scoreDetails: {
        rule: "EQUITY_LOAD_PROXIMITY",
        monthlyInstalls: 0,
        activeLoad: 0,
        distanceKm: 1.5,
        warehouseFallback: false,
      },
      overrideReason: null,
      decidedBy: "cs-1",
      decidedAt: "2026-12-29T07:00:00.000Z",
      createdAt: "2026-12-29T06:00:00.000Z",
    });
    vi.spyOn(dispatchApi, "previewTechnicianRedistribution").mockResolvedValueOnce({
      sourceTechnicianId: "tech-1",
      batch,
    });

    const wrapper = createWrapper();
    const { result: run } = renderHook(() => useRunMorningBatch(), { wrapper });
    const { result: confirm } = renderHook(() => useConfirmAssignmentBatch(), { wrapper });
    const { result: updateSettings } = renderHook(() => useUpdateMorningBatchSettings(), {
      wrapper,
    });
    const { result: decide } = renderHook(() => useDecideAssignmentSuggestion(), { wrapper });
    const { result: preview } = renderHook(() => usePreviewTechnicianRedistribution(), { wrapper });

    expect((await run.current.mutateAsync()).id).toBe("batch-2");
    expect(
      (
        await confirm.current.mutateAsync({
          id: "batch-2",
          dto: { decisions: [{ suggestionId: "sug-1", decision: "CONFIRMED" }] },
        })
      ).status
    ).toBe("COMPLETED");
    expect(
      (await updateSettings.current.mutateAsync({ enabled: false, reason: "Holiday" })).enabled
    ).toBe(false);
    expect(
      (await decide.current.mutateAsync({ id: "sug-1", dto: { decision: "REJECTED" } })).status
    ).toBe("REJECTED");
    expect((await preview.current.mutateAsync("tech-1")).sourceTechnicianId).toBe("tech-1");
  });
});
