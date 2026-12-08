// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PREVIEW_TECHNICIANS } from "@/phase3-proposal/fixtures";
import { TechnicianDetail } from "../technician-detail";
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
});
