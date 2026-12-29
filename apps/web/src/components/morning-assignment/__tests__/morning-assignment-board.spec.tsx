// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TicketStatus } from "@alfahd/types";
import { TicketDetail } from "@/components/tickets/ticket-detail";
import {
  PREVIEW_INTRADAY_SUGGESTION,
  PREVIEW_MORNING_BATCH,
  PREVIEW_MORNING_SETTINGS,
  PREVIEW_TECHNICIANS,
  PREVIEW_TICKETS,
} from "@/phase3-proposal/fixtures";
import { IntradaySuggestionCard } from "../intraday-suggestion-card";
import { MorningAssignmentBoard } from "../morning-assignment-board";
import { MorningBatchSettingsPanel } from "../morning-batch-settings-panel";
import { SuggestionOverrideDialog } from "../suggestion-override-dialog";

afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

describe("MorningAssignmentBoard & M3b Dispatch UI (#158)", () => {
  it("renders loading, empty (with manual run), and error states with retry callback", async () => {
    const retry = vi.fn();
    const onRun = vi.fn(async () => {});

    const { rerender } = render(
      <MorningAssignmentBoard data={{ kind: "loading" }} technicians={PREVIEW_TECHNICIANS} />
    );
    expect(screen.getByRole("status")).toBeDefined();

    rerender(
      <MorningAssignmentBoard
        data={{ kind: "empty" }}
        technicians={PREVIEW_TECHNICIANS}
        capabilities={{ runBatch: true }}
        onRunMorningBatch={onRun}
      />
    );
    expect(screen.getByText("لا توجد دفعة توزيع صباحي اليوم")).toBeDefined();
    fireEvent.click(screen.getByTestId("morning-batch-run-btn"));
    await waitFor(() => expect(onRun).toHaveBeenCalledTimes(1));

    rerender(
      <MorningAssignmentBoard
        data={{ kind: "error", message: "فشل التحميل", retry }}
        technicians={PREVIEW_TECHNICIANS}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: /إعادة المحاولة/ }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("handles manual Morning Batch Run pending guard, conflict/error, and unauthorized hiding", async () => {
    let resolveRun!: () => void;
    const onRunMorningBatch = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveRun = resolve;
        })
    );

    const { rerender } = render(
      <MorningAssignmentBoard
        data={{ kind: "ready", value: PREVIEW_MORNING_BATCH }}
        technicians={PREVIEW_TECHNICIANS}
        capabilities={{ view: true, runBatch: false }}
        onRunMorningBatch={onRunMorningBatch}
      />
    );
    expect(screen.queryByTestId("morning-batch-run-btn")).toBeNull();

    rerender(
      <MorningAssignmentBoard
        data={{ kind: "ready", value: PREVIEW_MORNING_BATCH }}
        technicians={PREVIEW_TECHNICIANS}
        capabilities={{ view: true, runBatch: true }}
        runConflict="توجد دفعة مسودة قائمة بالفعل لهذا اليوم"
        onRunMorningBatch={onRunMorningBatch}
      />
    );
    expect(screen.getByTestId("morning-batch-run-error").textContent).toContain(
      "توجد دفعة مسودة قائمة"
    );

    const runBtn = screen.getByTestId("morning-batch-run-btn") as HTMLButtonElement;
    fireEvent.click(runBtn);
    fireEvent.click(runBtn);
    await waitFor(() => expect(onRunMorningBatch).toHaveBeenCalledTimes(1));
    expect(runBtn.disabled).toBe(true);

    resolveRun();
    await waitFor(() => expect(runBtn.disabled).toBe(false));
  });

  it("renders technician fairness snapshots and per-row scoreDetails (including null distance and warehouseFallback)", () => {
    render(
      <MorningAssignmentBoard
        data={{ kind: "ready", value: PREVIEW_MORNING_BATCH }}
        technicians={PREVIEW_TECHNICIANS}
      />
    );

    const summary = screen.getByTestId("technician-fairness-summary");
    expect(summary.textContent).toContain("أحمد حسن محمود");
    expect(summary.textContent).toContain("4");
    expect(summary.textContent).toContain("كريم طارق إبراهيم");
    expect(summary.textContent).toContain("2");

    const score1 = screen.getByTestId("suggestion-score-sug-1");
    expect(score1.textContent).toContain("2.4 كم");
    expect(score1.textContent).toContain("تركيبات الشهر: 2");
    expect(score1.textContent).toContain("الحمل النشط: 1");

    const score2 = screen.getByTestId("suggestion-score-sug-2");
    expect(score2.textContent).toContain("غير متاحة");
    expect(score2.textContent).toContain("مرجع المخزن (بديل)");
  });

  it("blocks override without reason or whitespace-only, preserves input on failure, and supports confirm/reject", async () => {
    let shouldFail = true;
    const onOverrideSuggestion = vi.fn(async () => {
      if (shouldFail) {
        throw new Error("تعارض في التجاوز من الخادم");
      }
    });
    const onConfirmSuggestion = vi.fn(async () => {});
    const onRejectSuggestion = vi.fn(async () => {});
    const onConfirmBatch = vi.fn(async () => {});

    render(
      <MorningAssignmentBoard
        data={{ kind: "ready", value: PREVIEW_MORNING_BATCH }}
        technicians={PREVIEW_TECHNICIANS}
        capabilities={{
          view: true,
          confirmBatch: true,
          overrideSuggestion: true,
          rejectSuggestion: true,
        }}
        onConfirmBatch={onConfirmBatch}
        onConfirmSuggestion={onConfirmSuggestion}
        onOverrideSuggestion={onOverrideSuggestion}
        onRejectSuggestion={onRejectSuggestion}
      />
    );

    // Open override dialog for sug-1
    fireEvent.click(screen.getByTestId("suggestion-override-sug-1"));
    expect(screen.getByTestId("suggestion-override-dialog")).toBeDefined();

    // Select active tech-1 (ON_LEAVE tech-3 is excluded)
    const techSelect = screen.getByTestId("suggestion-override-tech-select") as HTMLSelectElement;
    expect(techSelect.textContent).not.toContain("يوسف علاء الدين");
    fireEvent.change(techSelect, { target: { value: "tech-1" } });

    // Empty reason -> blocked
    fireEvent.click(screen.getByTestId("suggestion-override-submit-btn"));
    expect(screen.getByTestId("suggestion-override-error")).toBeDefined();
    expect(onOverrideSuggestion).not.toHaveBeenCalled();

    // Whitespace-only reason -> blocked
    fireEvent.change(screen.getByTestId("suggestion-override-reason-input"), {
      target: { value: "   \n\t  " },
    });
    fireEvent.click(screen.getByTestId("suggestion-override-submit-btn"));
    expect(screen.getByTestId("suggestion-override-error")).toBeDefined();
    expect(onOverrideSuggestion).not.toHaveBeenCalled();

    // Valid reason -> server error preserves typed input
    const reasonInput = screen.getByTestId(
      "suggestion-override-reason-input"
    ) as HTMLTextAreaElement;
    fireEvent.change(reasonInput, { target: { value: "  أقرب فني متاح حالياً  " } });
    fireEvent.click(screen.getByTestId("suggestion-override-submit-btn"));
    await waitFor(() => expect(onOverrideSuggestion).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId("suggestion-override-error").textContent).toContain(
      "تعارض في التجاوز من الخادم"
    );
    expect(reasonInput.value).toBe("  أقرب فني متاح حالياً  ");

    // Retry succeeds with trimmed overrideReason
    shouldFail = false;
    fireEvent.click(screen.getByTestId("suggestion-override-submit-btn"));
    await waitFor(() =>
      expect(onOverrideSuggestion).toHaveBeenLastCalledWith({
        suggestionId: "sug-1",
        overrideTechnicianId: "tech-1",
        overrideReason: "أقرب فني متاح حالياً",
      })
    );
    await waitFor(() => expect(screen.queryByTestId("suggestion-override-dialog")).toBeNull());

    // Per-row confirm and reject
    fireEvent.click(screen.getByTestId("suggestion-confirm-sug-1"));
    await waitFor(() => expect(onConfirmSuggestion).toHaveBeenCalledWith("sug-1"));

    fireEvent.click(screen.getByTestId("suggestion-reject-sug-2"));
    await waitFor(() => expect(onRejectSuggestion).toHaveBeenCalledWith("sug-2"));

    // Batch confirm
    fireEvent.click(screen.getByTestId("batch-confirm-open-btn"));
    fireEvent.click(screen.getByTestId("batch-confirm-submit-btn"));
    await waitFor(() => expect(onConfirmBatch).toHaveBeenCalledWith("batch-20261208"));
  });

  it("prevents actions on resolved suggestions and unauthorized roles", () => {
    const confirmedBatch = {
      ...PREVIEW_MORNING_BATCH,
      status: "COMPLETED" as const,
      suggestions: (PREVIEW_MORNING_BATCH.suggestions ?? []).map((s) => ({
        ...s,
        status: "CONFIRMED" as const,
      })),
    };

    const { rerender } = render(
      <MorningAssignmentBoard
        data={{ kind: "ready", value: confirmedBatch }}
        technicians={PREVIEW_TECHNICIANS}
        capabilities={{
          view: true,
          confirmBatch: true,
          overrideSuggestion: true,
          rejectSuggestion: true,
        }}
        onConfirmBatch={vi.fn()}
        onConfirmSuggestion={vi.fn()}
        onOverrideSuggestion={vi.fn()}
        onRejectSuggestion={vi.fn()}
      />
    );
    expect(screen.queryByTestId("suggestion-confirm-sug-1")).toBeNull();
    expect(screen.queryByTestId("suggestion-override-sug-1")).toBeNull();
    expect(screen.queryByTestId("suggestion-reject-sug-1")).toBeNull();
    expect(screen.queryByTestId("batch-confirm-open-btn")).toBeNull();

    // Unauthorized role on PROPOSED batch
    rerender(
      <MorningAssignmentBoard
        data={{ kind: "ready", value: PREVIEW_MORNING_BATCH }}
        technicians={PREVIEW_TECHNICIANS}
        capabilities={{
          view: true,
          confirmBatch: false,
          overrideSuggestion: false,
          rejectSuggestion: false,
        }}
        onConfirmBatch={vi.fn()}
        onConfirmSuggestion={vi.fn()}
        onOverrideSuggestion={vi.fn()}
        onRejectSuggestion={vi.fn()}
      />
    );
    expect(screen.queryByTestId("suggestion-confirm-sug-1")).toBeNull();
    expect(screen.queryByTestId("suggestion-override-sug-1")).toBeNull();
    expect(screen.queryByTestId("suggestion-reject-sug-1")).toBeNull();
  });

  it("opens UnplacedTicketsDrawer with unplacedTicketIds, handles missing details, and triggers quick navigation", () => {
    const onManualAssignUnplaced = vi.fn();
    const onEditCustomerGps = vi.fn();

    render(
      <MorningAssignmentBoard
        data={{ kind: "ready", value: PREVIEW_MORNING_BATCH }}
        technicians={PREVIEW_TECHNICIANS}
        canManualAssignUnplaced={true}
        canEditCustomerGps={true}
        onManualAssignUnplaced={onManualAssignUnplaced}
        onEditCustomerGps={onEditCustomerGps}
      />
    );

    const trigger = screen.getByTestId("unplaced-tickets-trigger");
    expect(trigger.textContent).toContain("(1)");
    fireEvent.click(trigger);

    const drawer = screen.getByTestId("unplaced-tickets-drawer");
    expect(drawer.textContent).toContain("TCK-20261208-0009");

    fireEvent.click(screen.getByTestId("unplaced-manual-assign-tck-unplaced"));
    expect(onManualAssignUnplaced).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId("unplaced-edit-gps-tck-unplaced"));
    expect(onEditCustomerGps).toHaveBeenCalledWith("cust-103", expect.anything());
  });

  it("never auto-confirms suggestions on a timer (ADR 0001)", () => {
    vi.useFakeTimers();
    const onConfirmBatch = vi.fn(async () => {});
    const onConfirmSuggestion = vi.fn(async () => {});
    const onOverrideSuggestion = vi.fn(async () => {});
    const onRejectSuggestion = vi.fn(async () => {});

    render(
      <MorningAssignmentBoard
        data={{ kind: "ready", value: PREVIEW_MORNING_BATCH }}
        technicians={PREVIEW_TECHNICIANS}
        capabilities={{
          view: true,
          confirmBatch: true,
          overrideSuggestion: true,
          rejectSuggestion: true,
        }}
        onConfirmBatch={onConfirmBatch}
        onConfirmSuggestion={onConfirmSuggestion}
        onOverrideSuggestion={onOverrideSuggestion}
        onRejectSuggestion={onRejectSuggestion}
      />
    );

    vi.advanceTimersByTime(2 * 60 * 60 * 1000);

    expect(onConfirmBatch).not.toHaveBeenCalled();
    expect(onConfirmSuggestion).not.toHaveBeenCalled();
    expect(onOverrideSuggestion).not.toHaveBeenCalled();
    expect(onRejectSuggestion).not.toHaveBeenCalled();
  });

  it("blocks no-op overrides (same suggested technician) and empty selection in SuggestionOverrideDialog", async () => {
    const onSubmit = vi.fn(async () => {});
    const suggestion = PREVIEW_MORNING_BATCH.suggestions![0]; // suggestedTechnicianId = "tech-2"

    render(
      <SuggestionOverrideDialog
        isOpen={true}
        suggestion={suggestion}
        technicians={PREVIEW_TECHNICIANS}
        onClose={vi.fn()}
        onSubmit={onSubmit}
      />
    );

    const select = screen.getByTestId("suggestion-override-tech-select") as HTMLSelectElement;
    // Defaults to empty selection
    expect(select.value).toBe("");

    fireEvent.change(screen.getByTestId("suggestion-override-reason-input"), {
      target: { value: "سبب تجاوز صحيح" },
    });

    // Empty technician blocked
    fireEvent.click(screen.getByTestId("suggestion-override-submit-btn"));
    expect(screen.getByTestId("suggestion-override-error")).toBeDefined();
    expect(onSubmit).not.toHaveBeenCalled();

    // Selecting the exact same suggested technician is blocked with Confirm guidance
    fireEvent.change(select, { target: { value: suggestion.suggestedTechnicianId } });
    fireEvent.click(screen.getByTestId("suggestion-override-submit-btn"));
    expect(screen.getByTestId("suggestion-override-error").textContent).toContain("تأكيد");
    expect(onSubmit).not.toHaveBeenCalled();

    // Selecting a different active technician succeeds with trimmed reason
    fireEvent.change(select, { target: { value: "tech-1" } });
    fireEvent.change(screen.getByTestId("suggestion-override-reason-input"), {
      target: { value: "  توزيع بديل  " },
    });
    fireEvent.click(screen.getByTestId("suggestion-override-submit-btn"));
    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        suggestionId: suggestion.id,
        overrideTechnicianId: "tech-1",
        overrideReason: "توزيع بديل",
      })
    );
  });

  it("guards handleConfirmBatch against duplicate clicks, keeps dialog open on failure, and allows retry", async () => {
    let rejectFirst!: (err: Error) => void;
    let resolveSecond!: () => void;
    let callCount = 0;
    const onConfirmBatch = vi.fn(
      () =>
        new Promise<void>((resolve, reject) => {
          callCount += 1;
          if (callCount === 1) {
            rejectFirst = reject;
          } else {
            resolveSecond = resolve;
          }
        })
    );

    render(
      <MorningAssignmentBoard
        data={{ kind: "ready", value: PREVIEW_MORNING_BATCH }}
        technicians={PREVIEW_TECHNICIANS}
        capabilities={{ view: true, confirmBatch: true }}
        onConfirmBatch={onConfirmBatch}
      />
    );

    fireEvent.click(screen.getByTestId("batch-confirm-open-btn"));
    const submitBtn = screen.getByTestId("batch-confirm-submit-btn") as HTMLButtonElement;

    // Rapid duplicate clicks invoke callback only once
    fireEvent.click(submitBtn);
    fireEvent.click(submitBtn);
    await waitFor(() => expect(onConfirmBatch).toHaveBeenCalledTimes(1));
    expect(submitBtn.disabled).toBe(true);

    // Error keeps confirmation panel open and surfaces accessible alert
    rejectFirst(new Error("فشل اعتماد الدفعة من الخادم"));
    await waitFor(() =>
      expect(screen.getByTestId("morning-batch-action-error").textContent).toContain(
        "فشل اعتماد الدفعة من الخادم"
      )
    );
    expect(screen.getByTestId("batch-confirm-submit-btn")).toBeDefined();
    expect(submitBtn.disabled).toBe(false);

    // Retry succeeds and closes confirmation panel
    fireEvent.click(submitBtn);
    await waitFor(() => expect(onConfirmBatch).toHaveBeenCalledTimes(2));
    resolveSecond();
    await waitFor(() => expect(screen.queryByTestId("batch-confirm-submit-btn")).toBeNull());
  });

  it("distinguishes absent optional suggestions from empty suggestions array", () => {
    const { rerender } = render(
      <MorningAssignmentBoard
        data={{
          kind: "ready",
          value: { ...PREVIEW_MORNING_BATCH, suggestions: undefined },
        }}
        technicians={PREVIEW_TECHNICIANS}
      />
    );
    expect(screen.getByTestId("morning-batch-suggestions-absent")).toBeDefined();

    rerender(
      <MorningAssignmentBoard
        data={{
          kind: "ready",
          value: { ...PREVIEW_MORNING_BATCH, suggestions: [] },
        }}
        technicians={PREVIEW_TECHNICIANS}
      />
    );
    expect(screen.getByTestId("morning-batch-suggestions-empty")).toBeDefined();
  });
});

describe("IntradaySuggestionCard & TicketDetail Integration (#158)", () => {
  it("renders INTRADAY banner only for PENDING tickets, enforces override reason, and supports confirm/reject", async () => {
    const onConfirm = vi.fn(async () => {});
    const onOverride = vi.fn(async () => {});
    const onReject = vi.fn(async () => {});

    // Non-pending ticket -> hidden
    const { rerender } = render(
      <TicketDetail
        data={{ kind: "ready", value: PREVIEW_TICKETS[0] }} // IN_PROGRESS
        intradaySuggestion={PREVIEW_INTRADAY_SUGGESTION}
        intradayTechnicians={PREVIEW_TECHNICIANS}
        intradayCapabilities={{
          confirmBatch: true,
          overrideSuggestion: true,
          rejectSuggestion: true,
        }}
        onConfirmIntradaySuggestion={onConfirm}
        onOverrideIntradaySuggestion={onOverride}
        onRejectIntradaySuggestion={onReject}
      />
    );
    expect(screen.queryByTestId("intraday-suggestion-card")).toBeNull();

    // PENDING ticket -> visible
    rerender(
      <TicketDetail
        data={{ kind: "ready", value: PREVIEW_TICKETS[1] }} // PENDING
        intradaySuggestion={PREVIEW_INTRADAY_SUGGESTION}
        intradayTechnicians={PREVIEW_TECHNICIANS}
        intradayCapabilities={{
          confirmBatch: true,
          overrideSuggestion: true,
          rejectSuggestion: true,
        }}
        onConfirmIntradaySuggestion={onConfirm}
        onOverrideIntradaySuggestion={onOverride}
        onRejectIntradaySuggestion={onReject}
      />
    );

    const card = screen.getByTestId("intraday-suggestion-card");
    expect(card.textContent).toContain("1.8 كم");

    fireEvent.click(screen.getByTestId("intraday-confirm-btn"));
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith("sug-intraday-1"));

    fireEvent.click(screen.getByTestId("intraday-reject-btn"));
    await waitFor(() => expect(onReject).toHaveBeenCalledWith("sug-intraday-1"));

    // Override requires reason
    fireEvent.click(screen.getByTestId("intraday-override-open-btn"));
    fireEvent.change(screen.getByTestId("suggestion-override-tech-select"), {
      target: { value: "tech-1" },
    });
    fireEvent.click(screen.getByTestId("suggestion-override-submit-btn"));
    expect(screen.getByTestId("suggestion-override-error")).toBeDefined();
    expect(onOverride).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId("suggestion-override-reason-input"), {
      target: { value: "الفني في نفس الشارع" },
    });
    fireEvent.click(screen.getByTestId("suggestion-override-submit-btn"));
    await waitFor(() =>
      expect(onOverride).toHaveBeenCalledWith({
        suggestionId: "sug-intraday-1",
        overrideTechnicianId: "tech-1",
        overrideReason: "الفني في نفس الشارع",
      })
    );
  });

  it("blocks intraday actions when suggestion is SUPERSEDED or unauthorized", () => {
    render(
      <IntradaySuggestionCard
        suggestion={{ ...PREVIEW_INTRADAY_SUGGESTION, status: "SUPERSEDED" }}
        ticketStatus={TicketStatus.PENDING}
        technicians={PREVIEW_TECHNICIANS}
        capabilities={{ confirmBatch: true, overrideSuggestion: true, rejectSuggestion: true }}
        onConfirm={vi.fn()}
        onOverride={vi.fn()}
        onReject={vi.fn()}
      />
    );

    expect(screen.queryByTestId("intraday-confirm-btn")).toBeNull();
    expect(screen.queryByTestId("intraday-override-open-btn")).toBeNull();
    expect(screen.queryByTestId("intraday-reject-btn")).toBeNull();
  });
});

describe("Admin-Only MorningBatchSettingsPanel (#158)", () => {
  it("fails closed when capabilities are missing or non-ADMIN (CS / TECHNICIAN)", () => {
    const { rerender } = render(
      <MorningBatchSettingsPanel
        data={{ kind: "ready", value: PREVIEW_MORNING_SETTINGS }}
        onSave={vi.fn()}
      />
    );
    expect(screen.getByTestId("dispatch-settings-forbidden")).toBeDefined();
    expect(screen.queryByTestId("dispatch-settings-form")).toBeNull();

    rerender(
      <MorningBatchSettingsPanel
        data={{ kind: "ready", value: PREVIEW_MORNING_SETTINGS }}
        capabilities={{ view: false, edit: false }}
        onSave={vi.fn()}
      />
    );
    expect(screen.getByTestId("dispatch-settings-forbidden")).toBeDefined();
  });

  it("validates cronTime, numeric limits, weekdays, mandatory audit reason, prevents duplicate submit, and preserves input on error", async () => {
    let failFirst = true;
    let resolvePending!: () => void;
    const onSave = vi.fn(
      () =>
        new Promise<void>((resolve, reject) => {
          if (failFirst) {
            reject(new Error("فشل حفظ الإعدادات من الخادم"));
            return;
          }
          resolvePending = resolve;
        })
    );

    render(
      <MorningBatchSettingsPanel
        data={{ kind: "ready", value: PREVIEW_MORNING_SETTINGS }}
        capabilities={{ view: true, edit: true }}
        onSave={onSave}
      />
    );

    expect(screen.getByTestId("dispatch-settings-timezone").textContent).toBe("Africa/Cairo");

    // Invalid cronTime, dailyCap, loadPenaltyKm, missing reason
    fireEvent.change(screen.getByTestId("dispatch-settings-cron-time"), {
      target: { value: "25:99" },
    });
    fireEvent.change(screen.getByTestId("dispatch-settings-daily-cap"), {
      target: { value: "0" },
    });
    fireEvent.change(screen.getByTestId("dispatch-settings-load-penalty"), {
      target: { value: "-2" },
    });
    fireEvent.change(screen.getByTestId("dispatch-settings-reason"), {
      target: { value: "   " },
    });

    fireEvent.click(screen.getByTestId("dispatch-settings-submit-btn"));
    expect(screen.getByTestId("dispatch-settings-cron-error")).toBeDefined();
    expect(screen.getByTestId("dispatch-settings-cap-error")).toBeDefined();
    expect(screen.getByTestId("dispatch-settings-penalty-error")).toBeDefined();
    expect(screen.getByTestId("dispatch-settings-reason-error")).toBeDefined();
    expect(onSave).not.toHaveBeenCalled();

    // Fix fields and toggle Friday (5) on
    fireEvent.change(screen.getByTestId("dispatch-settings-cron-time"), {
      target: { value: "08:30" },
    });
    fireEvent.change(screen.getByTestId("dispatch-settings-daily-cap"), {
      target: { value: "10" },
    });
    fireEvent.change(screen.getByTestId("dispatch-settings-load-penalty"), {
      target: { value: "4" },
    });
    fireEvent.click(screen.getByTestId("dispatch-weekday-5"));
    fireEvent.change(screen.getByTestId("dispatch-settings-reason"), {
      target: { value: "  تمديد ساعات التوزيع  " },
    });

    // First attempt fails -> error shown, inputs preserved
    fireEvent.click(screen.getByTestId("dispatch-settings-submit-btn"));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId("dispatch-settings-error").textContent).toContain(
      "فشل حفظ الإعدادات من الخادم"
    );
    expect((screen.getByTestId("dispatch-settings-cron-time") as HTMLInputElement).value).toBe(
      "08:30"
    );

    // Second attempt succeeds with duplicate submit prevention while pending
    failFirst = false;
    const submitBtn = screen.getByTestId("dispatch-settings-submit-btn") as HTMLButtonElement;
    fireEvent.click(submitBtn);
    fireEvent.click(submitBtn);
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2));
    expect(submitBtn.disabled).toBe(true);
    expect(onSave).toHaveBeenLastCalledWith({
      enabled: true,
      cronTime: "08:30",
      weekdays: [0, 1, 2, 3, 4, 5],
      dailyCap: 10,
      loadPenaltyKm: 4,
      reason: "تمديد ساعات التوزيع",
    });

    resolvePending();
    await waitFor(() => expect(submitBtn.disabled).toBe(false));
  });

  it("blocks empty weekdays even when scheduled batch is disabled", () => {
    const onSave = vi.fn().mockResolvedValue(undefined);

    render(
      <MorningBatchSettingsPanel
        data={{ kind: "ready", value: PREVIEW_MORNING_SETTINGS }}
        capabilities={{ view: true, edit: true }}
        onSave={onSave}
      />
    );

    fireEvent.click(screen.getByTestId("dispatch-settings-enabled"));
    for (const day of PREVIEW_MORNING_SETTINGS.weekdays) {
      fireEvent.click(screen.getByTestId(`dispatch-weekday-${day}`));
    }
    fireEvent.change(screen.getByTestId("dispatch-settings-reason"), {
      target: { value: "Pause schedule temporarily" },
    });
    fireEvent.click(screen.getByTestId("dispatch-settings-submit-btn"));

    expect(screen.getByTestId("dispatch-settings-weekdays-error").textContent).toContain(
      "يجب اختيار يوم عمل واحد على الأقل."
    );
    expect(onSave).not.toHaveBeenCalled();
  });

  it("renders 'اسم غير متاح' instead of raw IDs or fabricated labels when names are missing", () => {
    const batchWithMissingNames = {
      ...PREVIEW_MORNING_BATCH,
      triggeredBy: "user-uuid-999",
      triggeredByName: null,
      technicianSnapshots: {
        "unknown-tech-id-123": {
          monthlyCompletedInstalls: 1,
          activeLoadAtRun: 0,
          warehouseId: "wh-1",
        },
      },
      suggestions: [
        {
          ...PREVIEW_MORNING_BATCH.suggestions![0],
          id: "sug-missing-name",
          suggestedTechnicianId: "unknown-tech-id-123",
          suggestedTechnicianName: null,
          confirmedTechnicianId: "unknown-confirmed-id-456",
          confirmedTechnicianName: null,
        },
      ],
    };

    render(
      <MorningAssignmentBoard
        data={{ kind: "ready", value: batchWithMissingNames }}
        technicians={PREVIEW_TECHNICIANS}
      />
    );

    const boardText = screen.getByTestId("morning-assignment-board").textContent ?? "";
    expect(boardText).toContain("اسم غير متاح");
    expect(boardText).not.toContain("user-uuid-999");
    expect(boardText).not.toContain("unknown-tech-id-123");
    expect(boardText).not.toContain("unknown-confirmed-id-456");
    expect(boardText).not.toContain("فني (unknown-tech-id-123)");
  });
});
