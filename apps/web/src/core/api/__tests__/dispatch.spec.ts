import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/core/api/axios-instance";
import {
  confirmAssignmentBatch,
  decideAssignmentSuggestion,
  getAssignmentBatchById,
  getMorningBatchSettings,
  listAssignmentBatches,
  previewTechnicianRedistribution,
  runMorningBatch,
  updateMorningBatchSettings,
} from "@/core/api/dispatch";

vi.mock("@/core/api/axios-instance", async () => {
  const actual = await vi.importActual<typeof import("@/core/api/axios-instance")>(
    "@/core/api/axios-instance"
  );
  return {
    ...actual,
    api: {
      get: vi.fn(),
      post: vi.fn(),
      patch: vi.fn(),
    },
  };
});

describe("dispatch API client", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("reads and updates morning batch settings", async () => {
    const settings = {
      enabled: true,
      cronTime: "08:00",
      weekdays: [0, 1, 2, 3, 4],
      dailyCap: 8,
      loadPenaltyKm: 3,
    };
    vi.mocked(api.get).mockResolvedValueOnce({ data: { data: settings } });
    vi.mocked(api.patch).mockResolvedValueOnce({ data: { data: { ...settings, dailyCap: 10 } } });

    expect(await getMorningBatchSettings()).toEqual(settings);
    expect(api.get).toHaveBeenCalledWith("/dispatch/settings/morning-batch");

    const updated = await updateMorningBatchSettings({ dailyCap: 10, reason: "Peak season" });
    expect(updated.dailyCap).toBe(10);
    expect(api.patch).toHaveBeenCalledWith("/dispatch/settings/morning-batch", {
      dailyCap: 10,
      reason: "Peak season",
    });
  });

  it("runs, lists, fetches, confirms batches, decides suggestions, and previews redistribution", async () => {
    const batch = {
      id: "batch-1",
      type: "MORNING",
      status: "DRAFT",
      runDate: "2026-12-29",
      triggeredBy: "admin-1",
      technicianSnapshots: {},
      unplacedTicketIds: [],
      createdAt: "2026-12-29T06:00:00.000Z",
      updatedAt: "2026-12-29T06:00:00.000Z",
      suggestions: [],
    };
    vi.mocked(api.post).mockResolvedValueOnce({ data: { data: batch } });
    expect(await runMorningBatch()).toEqual(batch);
    expect(api.post).toHaveBeenCalledWith("/dispatch/batches/morning/run");

    vi.mocked(api.get).mockResolvedValueOnce({ data: { data: { items: [batch], total: 1 } } });
    expect(await listAssignmentBatches({ type: "MORNING", page: 1, limit: 10 })).toEqual({
      items: [batch],
      total: 1,
    });
    expect(api.get).toHaveBeenCalledWith("/dispatch/batches", {
      params: { type: "MORNING", page: 1, limit: 10 },
    });

    vi.mocked(api.get).mockResolvedValueOnce({ data: { data: batch } });
    expect(await getAssignmentBatchById("batch-1")).toEqual(batch);
    expect(api.get).toHaveBeenCalledWith("/dispatch/batches/batch-1");

    const confirmPayload = {
      decisions: [{ suggestionId: "sug-1", decision: "CONFIRMED" as const }],
    };
    vi.mocked(api.post).mockResolvedValueOnce({
      data: { data: { ...batch, status: "COMPLETED" } },
    });
    expect((await confirmAssignmentBatch("batch-1", confirmPayload)).status).toBe("COMPLETED");
    expect(api.post).toHaveBeenCalledWith("/dispatch/batches/batch-1/confirm", confirmPayload);

    const suggestion = {
      id: "sug-1",
      batchId: "batch-1",
      ticketId: "tkt-1",
      suggestedTechnicianId: "tech-1",
      confirmedTechnicianId: null,
      status: "REJECTED",
      scoreDetails: {
        rule: "EQUITY_LOAD_PROXIMITY",
        monthlyInstalls: 0,
        activeLoad: 0,
        distanceKm: 1.2,
        warehouseFallback: false,
      },
      overrideReason: null,
      decidedBy: "cs-1",
      decidedAt: "2026-12-29T07:00:00.000Z",
      createdAt: "2026-12-29T06:00:00.000Z",
    };
    vi.mocked(api.post).mockResolvedValueOnce({ data: { data: suggestion } });
    expect((await decideAssignmentSuggestion("sug-1", { decision: "REJECTED" })).status).toBe(
      "REJECTED"
    );
    expect(api.post).toHaveBeenCalledWith("/dispatch/suggestions/sug-1/decision", {
      decision: "REJECTED",
    });

    const preview = { sourceTechnicianId: "tech-1", batch: { ...batch, type: "REDISTRIBUTION" } };
    vi.mocked(api.post).mockResolvedValueOnce({ data: { data: preview } });
    expect(await previewTechnicianRedistribution("tech-1")).toEqual(preview);
    expect(api.post).toHaveBeenCalledWith("/dispatch/redistribute/tech-1/preview");
  });
});
