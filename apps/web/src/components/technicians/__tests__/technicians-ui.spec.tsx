// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { PREVIEW_REDISTRIBUTION_PREVIEW, PREVIEW_TECHNICIANS } from "@/phase3-proposal/fixtures";
import { TechnicianDetail } from "../technician-detail";
import { TechnicianRedistributionDialog } from "../technician-redistribution-dialog";
import { TechnicianTable } from "../technician-table";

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
});
