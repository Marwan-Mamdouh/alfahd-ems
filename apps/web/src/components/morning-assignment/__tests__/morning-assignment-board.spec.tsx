// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { PREVIEW_MORNING_BATCH, PREVIEW_TECHNICIANS } from "@/phase3-proposal/fixtures";
import { MorningAssignmentBoard } from "../morning-assignment-board";

afterEach(() => {
  cleanup();
});

describe("MorningAssignmentBoard (M3b Proposal)", () => {
  it("renders loading, empty, and error states with retry callback", () => {
    const retry = vi.fn();
    const { rerender } = render(
      <MorningAssignmentBoard data={{ kind: "loading" }} technicians={PREVIEW_TECHNICIANS} />
    );
    expect(screen.getByRole("status")).toBeDefined();

    rerender(<MorningAssignmentBoard data={{ kind: "empty" }} technicians={PREVIEW_TECHNICIANS} />);
    expect(screen.getByText("لا توجد دفعة توزيع صباحي اليوم")).toBeDefined();

    rerender(
      <MorningAssignmentBoard
        data={{ kind: "error", message: "فشل التحميل", retry }}
        technicians={PREVIEW_TECHNICIANS}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: /إعادة المحاولة/ }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("renders suggestions, unplaceable PENDING section, reassign dropdown, and confirm flow", async () => {
    const onConfirmBatch = vi.fn(async () => {});
    const onReassignSuggestion = vi.fn(async () => {});

    render(
      <MorningAssignmentBoard
        data={{ kind: "ready", value: PREVIEW_MORNING_BATCH }}
        technicians={PREVIEW_TECHNICIANS}
        capabilities={{
          view: true,
          confirmBatch: true,
          overrideSuggestion: true,
        }}
        onConfirmBatch={onConfirmBatch}
        onReassignSuggestion={onReassignSuggestion}
      />
    );

    expect(screen.getByTestId("morning-assignment-proposal-banner")).toBeDefined();
    expect(screen.getByTestId("batch-pending-review-badge")).toBeDefined();
    expect(screen.getByTestId("unplaceable-tickets-section").textContent).toContain(
      "TCK-20261208-0009"
    );

    // Override / reassign suggestion (excludes ON_LEAVE tech-3)
    const select = screen.getByTestId("suggestion-reassign-sug-1");
    expect(select.textContent).not.toContain("يوسف علاء الدين");
    fireEvent.change(select, { target: { value: "tech-1" } });
    await waitFor(() => expect(onReassignSuggestion).toHaveBeenCalledWith("sug-1", "tech-1"));

    // Open confirm bar & submit
    fireEvent.click(screen.getByTestId("batch-confirm-open-btn"));
    fireEvent.click(screen.getByTestId("batch-confirm-submit-btn"));
    await waitFor(() => expect(onConfirmBatch).toHaveBeenCalledWith("batch-20261208"));
  });
});
