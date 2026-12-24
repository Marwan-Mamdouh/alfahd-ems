// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { PREVIEW_REDISTRIBUTION_PREVIEW, PREVIEW_TECHNICIANS } from "@/phase3-proposal/fixtures";
import { TechnicianDetail } from "../technician-detail";
import { TechnicianRedistributionDialog } from "../technician-redistribution-dialog";
import { TechnicianTable } from "../technician-table";
import { TechniciansPreviewWorkspace } from "../technicians-preview-workspace";

afterEach(() => {
  cleanup();
});

describe("Technician Operations UI Components (Phase 3 Proposal)", () => {
  it("renders loading, empty, error with retry, and populated TechnicianTable", () => {
    const retry = vi.fn();
    const { rerender } = render(<TechnicianTable data={{ kind: "loading" }} />);
    expect(screen.getByRole("status")).toBeDefined();

    rerender(<TechnicianTable data={{ kind: "empty" }} />);
    expect(screen.getByText("لا يوجد فنيون مطابقون")).toBeDefined();

    rerender(<TechnicianTable data={{ kind: "error", message: "تعذر الجلب", retry }} />);
    fireEvent.click(screen.getByRole("button", { name: /إعادة المحاولة/ }));
    expect(retry).toHaveBeenCalledTimes(1);

    const onAssignTicket = vi.fn();
    const onViewDetail = vi.fn();
    rerender(
      <TechnicianTable
        data={{
          kind: "ready",
          value: {
            items: PREVIEW_TECHNICIANS,
            total: PREVIEW_TECHNICIANS.length,
            page: 1,
            pageSize: 20,
          },
        }}
        capabilities={{ assignTicket: true }}
        onViewDetail={onViewDetail}
        onAssignTicket={onAssignTicket}
      />
    );

    // ACTIVE technician has assign button; ON_LEAVE / INACTIVE do not
    expect(screen.getByTestId("technician-assign-btn-tech-1")).toBeDefined();
    expect(screen.queryByTestId("technician-assign-btn-tech-3")).toBeNull();
    expect(screen.queryByTestId("technician-assign-btn-tech-4")).toBeNull();

    fireEvent.click(screen.getByTestId("technician-assign-btn-tech-1"));
    expect(onAssignTicket).toHaveBeenCalledWith(PREVIEW_TECHNICIANS[0]);

    fireEvent.click(screen.getByTestId("technician-open-tech-3"));
    expect(onViewDetail).toHaveBeenCalledWith(PREVIEW_TECHNICIANS[2]);
  });

  it("renders TechnicianDetail with availability notice for ON_LEAVE technician", () => {
    const onSelectTicket = vi.fn();
    const { rerender } = render(
      <TechnicianDetail
        data={{ kind: "ready", value: PREVIEW_TECHNICIANS[0] }}
        capabilities={{ assignTicket: true }}
        onAssignTicket={vi.fn()}
        onSelectTicket={onSelectTicket}
      />
    );

    expect(screen.getByTestId("technician-detail-assign-btn")).toBeDefined();
    fireEvent.click(screen.getByText("TCK-20261208-0001"));
    expect(onSelectTicket).toHaveBeenCalledWith(PREVIEW_TECHNICIANS[0].assignedTickets[0]);

    rerender(
      <TechnicianDetail
        data={{ kind: "ready", value: PREVIEW_TECHNICIANS[2] }}
        capabilities={{ assignTicket: true }}
        onAssignTicket={vi.fn()}
      />
    );
    expect(screen.queryByTestId("technician-detail-assign-btn")).toBeNull();
    expect(screen.getByText(/يُستثنى من التعيين اليدوي/)).toBeDefined();
  });

  it("wires Redistribute Open Tickets triggers and validates explicit confirmation, permissions, and errors in TechnicianRedistributionDialog", async () => {
    const onRedistribute = vi.fn();
    render(
      <TechnicianDetail
        data={{ kind: "ready", value: PREVIEW_TECHNICIANS[0] }}
        capabilities={{ assignTicket: true, redistribute: true }}
        onRedistribute={onRedistribute}
      />
    );
    fireEvent.click(screen.getByTestId("technician-detail-redistribute-btn"));
    expect(onRedistribute).toHaveBeenCalledWith(PREVIEW_TECHNICIANS[0]);
    cleanup();

    const onConfirmRedistribution = vi.fn(async () => {});
    const onClose = vi.fn();

    // Unauthorized role cannot confirm
    const { rerender } = render(
      <TechnicianRedistributionDialog
        isOpen={true}
        technician={PREVIEW_TECHNICIANS[0]}
        previewState={{ kind: "ready", value: PREVIEW_REDISTRIBUTION_PREVIEW }}
        availableTechnicians={PREVIEW_TECHNICIANS}
        capabilities={{ redistribute: false }}
        onClose={onClose}
        onConfirmRedistribution={onConfirmRedistribution}
      />
    );
    expect(screen.getByTestId("redistribution-forbidden-alert")).toBeDefined();
    expect(screen.queryByTestId("redistribution-confirm-btn")).toBeNull();

    // Authorized role sees preview, requires explicit ack before confirm
    rerender(
      <TechnicianRedistributionDialog
        isOpen={true}
        technician={PREVIEW_TECHNICIANS[0]}
        previewState={{ kind: "ready", value: PREVIEW_REDISTRIBUTION_PREVIEW }}
        availableTechnicians={PREVIEW_TECHNICIANS}
        capabilities={{ redistribute: true }}
        onClose={onClose}
        onConfirmRedistribution={onConfirmRedistribution}
      />
    );

    const dialog = screen.getByTestId("technician-redistribution-dialog");
    expect(dialog.textContent).toContain("TCK-20261208-0001");
    expect(dialog.textContent).toContain("كريم طارق إبراهيم");

    const confirmBtn = screen.getByTestId("redistribution-confirm-btn") as HTMLButtonElement;
    expect(confirmBtn.disabled).toBe(true);

    fireEvent.click(screen.getByTestId("redistribution-explicit-ack"));
    expect(confirmBtn.disabled).toBe(false);

    fireEvent.click(confirmBtn);
    await waitFor(() =>
      expect(onConfirmRedistribution).toHaveBeenCalledWith("tech-1", "batch-redist-20261208")
    );

    // Cancel invokes onClose
    fireEvent.click(screen.getByTestId("redistribution-cancel-btn"));
    expect(onClose).toHaveBeenCalledTimes(1);

    // Error state with retry
    const retry = vi.fn();
    rerender(
      <TechnicianRedistributionDialog
        isOpen={true}
        technician={PREVIEW_TECHNICIANS[0]}
        previewState={{ kind: "error", message: "تعذر جلب المعاينة", retry }}
        availableTechnicians={PREVIEW_TECHNICIANS}
        capabilities={{ redistribute: true }}
        onClose={onClose}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: /إعادة المحاولة/ }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("mounts exactly one TechnicianRedistributionDialog when opened from TechniciansPreviewWorkspace", async () => {
    render(<TechniciansPreviewWorkspace />);

    fireEvent.click(screen.getByTestId("technician-redistribute-btn-tech-1"));
    const dialogs = screen.getAllByTestId("technician-redistribution-dialog");
    expect(dialogs).toHaveLength(1);

    fireEvent.click(screen.getByTestId("redistribution-cancel-btn"));
    await waitFor(() =>
      expect(screen.queryByTestId("technician-redistribution-dialog")).toBeNull()
    );
  });

  it("displays confirmed replacement technician, overrideReason, and missing-name fallback in TechnicianRedistributionDialog", () => {
    const baseSuggestion = PREVIEW_REDISTRIBUTION_PREVIEW.batch.suggestions![0];

    const { rerender } = render(
      <TechnicianRedistributionDialog
        isOpen={true}
        technician={PREVIEW_TECHNICIANS[0]}
        previewState={{ kind: "ready", value: PREVIEW_REDISTRIBUTION_PREVIEW }}
        availableTechnicians={PREVIEW_TECHNICIANS}
        capabilities={{ redistribute: true }}
        onClose={vi.fn()}
      />
    );

    expect(screen.getByTestId("redistribution-tech-sug-redist-1").textContent).toContain(
      "كريم طارق إبراهيم"
    );
    expect(screen.queryByTestId("redistribution-override-reason-sug-redist-1")).toBeNull();

    // After override -> confirmed technician name and overrideReason are shown
    const overriddenPreview = {
      ...PREVIEW_REDISTRIBUTION_PREVIEW,
      batch: {
        ...PREVIEW_REDISTRIBUTION_PREVIEW.batch,
        suggestions: [
          {
            ...baseSuggestion,
            status: "CONFIRMED" as const,
            confirmedTechnicianId: "tech-3",
            confirmedTechnicianName: "فني بديل معتمد",
            overrideReason: "الأقرب لموقع العميل",
          },
        ],
      },
    };
    rerender(
      <TechnicianRedistributionDialog
        isOpen={true}
        technician={PREVIEW_TECHNICIANS[0]}
        previewState={{ kind: "ready", value: overriddenPreview }}
        availableTechnicians={PREVIEW_TECHNICIANS}
        capabilities={{ redistribute: true }}
        onClose={vi.fn()}
      />
    );
    expect(screen.getByTestId("redistribution-tech-sug-redist-1").textContent).toContain(
      "فني بديل معتمد"
    );
    expect(screen.getByTestId("redistribution-override-reason-sug-redist-1").textContent).toContain(
      "الأقرب لموقع العميل"
    );

    // Unresolved missing name falls back to "اسم غير متاح"
    const missingNamePreview = {
      ...PREVIEW_REDISTRIBUTION_PREVIEW,
      batch: {
        ...PREVIEW_REDISTRIBUTION_PREVIEW.batch,
        suggestions: [
          {
            ...baseSuggestion,
            suggestedTechnicianId: "unknown-id",
            suggestedTechnicianName: null,
            confirmedTechnicianId: null,
            confirmedTechnicianName: null,
          },
        ],
      },
    };
    rerender(
      <TechnicianRedistributionDialog
        isOpen={true}
        technician={PREVIEW_TECHNICIANS[0]}
        previewState={{ kind: "ready", value: missingNamePreview }}
        availableTechnicians={[]}
        capabilities={{ redistribute: true }}
        onClose={vi.fn()}
      />
    );
    expect(screen.getByTestId("redistribution-tech-sug-redist-1").textContent).toContain(
      "اسم غير متاح"
    );

    // Absent optional suggestions array does not throw
    const absentSuggestionsPreview = {
      ...PREVIEW_REDISTRIBUTION_PREVIEW,
      batch: {
        ...PREVIEW_REDISTRIBUTION_PREVIEW.batch,
        suggestions: undefined,
      },
    };
    rerender(
      <TechnicianRedistributionDialog
        isOpen={true}
        technician={PREVIEW_TECHNICIANS[0]}
        previewState={{ kind: "ready", value: absentSuggestionsPreview }}
        availableTechnicians={PREVIEW_TECHNICIANS}
        capabilities={{ redistribute: true }}
        onClose={vi.fn()}
      />
    );
    expect(screen.queryByTestId("redistribution-suggestions-list")).toBeNull();
  });

  it("guards reject action against duplicate clicks, surfaces errors, and allows retry in TechnicianRedistributionDialog", async () => {
    let shouldFail = true;
    let rejectDeferred!: (err: Error) => void;
    let resolveDeferred!: () => void;

    const onRejectSuggestion = vi.fn(
      () =>
        new Promise<void>((resolve, reject) => {
          resolveDeferred = resolve;
          rejectDeferred = reject;
          if (!shouldFail) return;
        })
    );

    const { rerender } = render(
      <TechnicianRedistributionDialog
        isOpen={true}
        technician={PREVIEW_TECHNICIANS[0]}
        previewState={{ kind: "ready", value: PREVIEW_REDISTRIBUTION_PREVIEW }}
        availableTechnicians={PREVIEW_TECHNICIANS}
        capabilities={{ redistribute: false }}
        onClose={vi.fn()}
        onRejectSuggestion={onRejectSuggestion}
      />
    );
    expect(screen.queryByTestId("redistribution-reject-sug-redist-1")).toBeNull();

    rerender(
      <TechnicianRedistributionDialog
        isOpen={true}
        technician={PREVIEW_TECHNICIANS[0]}
        previewState={{ kind: "ready", value: PREVIEW_REDISTRIBUTION_PREVIEW }}
        availableTechnicians={PREVIEW_TECHNICIANS}
        capabilities={{ redistribute: true }}
        onClose={vi.fn()}
        onRejectSuggestion={onRejectSuggestion}
      />
    );

    const rejectBtn = screen.getByTestId("redistribution-reject-sug-redist-1") as HTMLButtonElement;
    // Rapid duplicate clicks invoke callback only once
    fireEvent.click(rejectBtn);
    fireEvent.click(rejectBtn);
    await waitFor(() => expect(onRejectSuggestion).toHaveBeenCalledTimes(1));
    expect(rejectBtn.disabled).toBe(true);

    // Rejection displays accessible error and clears pending state for retry
    rejectDeferred(new Error("تعذر استبعاد المقترح من الخادم"));
    await waitFor(() =>
      expect(screen.getByTestId("redistribution-error-alert").textContent).toContain(
        "تعذر استبعاد المقترح من الخادم"
      )
    );
    expect(rejectBtn.disabled).toBe(false);
    expect(screen.getByTestId("redistribution-item-sug-redist-1")).toBeDefined();

    // Retry succeeds and clears pending state
    shouldFail = false;
    fireEvent.click(rejectBtn);
    await waitFor(() => expect(onRejectSuggestion).toHaveBeenCalledTimes(2));
    resolveDeferred();
    await waitFor(() => expect(rejectBtn.disabled).toBe(false));
  });

  it("allows redistribute trigger for ON_LEAVE technicians with open tickets only", () => {
    const onLeaveWithTickets = {
      ...PREVIEW_TECHNICIANS[2],
      id: "tech-on-leave-open",
      status: "ON_LEAVE" as const,
      assignedTicketsCount: 2,
      assignedTickets: PREVIEW_TECHNICIANS[0].assignedTickets,
    };
    const onLeaveEmpty = {
      ...PREVIEW_TECHNICIANS[2],
      id: "tech-on-leave-empty",
      status: "ON_LEAVE" as const,
      assignedTicketsCount: 0,
      assignedTickets: [],
    };

    const { rerender } = render(
      <TechnicianTable
        data={{
          kind: "ready",
          value: { items: [onLeaveWithTickets, onLeaveEmpty], total: 2, page: 1, pageSize: 20 },
        }}
        capabilities={{ redistribute: true }}
        onRedistribute={vi.fn()}
      />
    );

    expect(screen.getByTestId("technician-redistribute-btn-tech-on-leave-open")).toBeDefined();
    expect(screen.queryByTestId("technician-redistribute-btn-tech-on-leave-empty")).toBeNull();

    rerender(
      <TechnicianDetail
        data={{ kind: "ready", value: onLeaveWithTickets }}
        capabilities={{ redistribute: true }}
        onRedistribute={vi.fn()}
      />
    );
    expect(screen.getByTestId("technician-detail-redistribute-btn")).toBeDefined();

    rerender(
      <TechnicianDetail
        data={{ kind: "ready", value: onLeaveEmpty }}
        capabilities={{ redistribute: true }}
        onRedistribute={vi.fn()}
      />
    );
    expect(screen.queryByTestId("technician-detail-redistribute-btn")).toBeNull();
  });

  it("keeps batch confirm button out of spinning state while rejecting a single row", async () => {
    let resolveReject!: () => void;
    const onRejectSuggestion = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveReject = resolve;
        })
    );

    render(
      <TechnicianRedistributionDialog
        isOpen={true}
        technician={PREVIEW_TECHNICIANS[0]}
        previewState={{ kind: "ready", value: PREVIEW_REDISTRIBUTION_PREVIEW }}
        availableTechnicians={PREVIEW_TECHNICIANS}
        capabilities={{ redistribute: true }}
        onClose={vi.fn()}
        onConfirmRedistribution={vi.fn(async () => {})}
        onRejectSuggestion={onRejectSuggestion}
      />
    );

    const rejectBtn = screen.getByTestId("redistribution-reject-sug-redist-1") as HTMLButtonElement;
    const confirmBtn = screen.getByTestId("redistribution-confirm-btn") as HTMLButtonElement;

    fireEvent.click(rejectBtn);
    await waitFor(() => expect(onRejectSuggestion).toHaveBeenCalledTimes(1));

    expect(rejectBtn.disabled).toBe(true);
    expect(confirmBtn.disabled).toBe(true);
    expect(confirmBtn.textContent).toContain("تأكيد إعادة التوزيع");
    expect(confirmBtn.textContent).not.toContain("جارٍ التنفيذ...");

    resolveReject();
    await waitFor(() => expect(rejectBtn.disabled).toBe(false));
  });
});
