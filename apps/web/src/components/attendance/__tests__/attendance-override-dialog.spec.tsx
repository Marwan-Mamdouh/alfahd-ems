// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { AttendanceListItemDto, OverrideAttendanceDto } from "@alfahd/types";
import type { Mutation } from "@/phase2-handoff/interfaces";
import { cairoDatetimeLocalToIso, isoToCairoDatetimeLocal } from "../attendance-adapters";
import { AttendanceOverrideDialog } from "../attendance-override-dialog";

vi.mock("@/components/ui/dialog", () => ({
  Dialog: ({ children, open }: { children: React.ReactNode; open: boolean }) =>
    open ? <div data-slot="dialog">{children}</div> : null,
  DialogContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogHeader: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogTitle: ({ children }: { children: React.ReactNode }) => <h2>{children}</h2>,
  DialogFooter: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

const idleMutation: Mutation<OverrideAttendanceDto> = {
  pending: false,
  error: null,
  fieldErrors: {},
  conflict: null,
};

const mockRecord: AttendanceListItemDto = {
  id: "att-101",
  userId: "emp-1",
  employeeName: "أحمد محمد",
  department: "TECHNICAL",
  workDate: "2026-10-15",
  checkInAt: "2026-10-15T05:30:00.000Z", // 08:30 Cairo (UTC+3)
  checkOutAt: "2026-10-15T13:30:00.000Z", // 16:30 Cairo (UTC+3)
  checkInDistanceM: 20,
  hoursWorked: 8.0,
  status: "LATE",
  overrideReason: null,
  overriddenBy: null,
  overriddenAt: null,
};

describe("AttendanceOverrideDialog (Admin Override & Audit Reason)", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders nothing when open is false or record is null", () => {
    const { rerender } = render(
      <AttendanceOverrideDialog
        open={false}
        record={mockRecord}
        mutation={idleMutation}
        onSubmit={vi.fn()}
        onClose={vi.fn()}
      />
    );
    expect(document.querySelector('[data-slot="dialog"]')).toBeNull();

    rerender(
      <AttendanceOverrideDialog
        open={true}
        record={null}
        mutation={idleMutation}
        onSubmit={vi.fn()}
        onClose={vi.fn()}
      />
    );
    expect(document.querySelector('[data-slot="dialog"]')).toBeNull();
  });

  it("rejects blank or whitespace-only overrideReason before calling onSubmit", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(
      <AttendanceOverrideDialog
        open={true}
        record={mockRecord}
        mutation={idleMutation}
        onSubmit={onSubmit}
        onClose={vi.fn()}
      />
    );

    fireEvent.change(screen.getByLabelText(/سبب التعديل الإداري/), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByRole("button", { name: "حفظ التعديل" }));

    expect(screen.getByRole("alert").textContent).toContain("سبب التعديل الإداري مطلوب");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("rejects checkOut before checkIn and shows Arabic validation alert", () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(
      <AttendanceOverrideDialog
        open={true}
        record={mockRecord}
        mutation={idleMutation}
        onSubmit={onSubmit}
        onClose={vi.fn()}
      />
    );

    fireEvent.change(screen.getByLabelText(/وقت الحضور/), {
      target: { value: "2026-10-15T14:00" },
    });
    fireEvent.change(screen.getByLabelText(/وقت الانصراف/), {
      target: { value: "2026-10-15T09:00" },
    });
    fireEvent.change(screen.getByLabelText(/سبب التعديل الإداري/), {
      target: { value: "تصحيح يدوي" },
    });
    fireEvent.click(screen.getByRole("button", { name: "حفظ التعديل" }));

    expect(screen.getByRole("alert").textContent).toContain(
      "وقت الانصراف يجب أن يكون بعد وقت الحضور"
    );
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("converts timestamps consistently in Africa/Cairo across summer DST and winter", () => {
    expect(isoToCairoDatetimeLocal("2026-10-15T05:30:00.000Z")).toBe("2026-10-15T08:30");
    expect(isoToCairoDatetimeLocal("2026-01-15T06:00:00.000Z")).toBe("2026-01-15T08:00");
    expect(cairoDatetimeLocalToIso("2026-10-15T08:30")).toBe("2026-10-15T05:30:00.000Z");
    expect(cairoDatetimeLocalToIso("2026-01-15T08:00")).toBe("2026-01-15T06:00:00.000Z");
  });

  it("preserves user input when onSubmit rejects and displays mutation error/fieldErrors", async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error("Request failed"));
    const onClose = vi.fn();

    const { rerender } = render(
      <AttendanceOverrideDialog
        open={true}
        record={mockRecord}
        mutation={idleMutation}
        onSubmit={onSubmit}
        onClose={onClose}
      />
    );

    fireEvent.change(screen.getByLabelText("حالة الحضور"), { target: { value: "ON_TIME" } });
    fireEvent.change(screen.getByLabelText(/سبب التعديل الإداري/), {
      target: { value: "عطل تقني في البصمة" },
    });
    fireEvent.click(screen.getByRole("button", { name: "حفظ التعديل" }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onClose).not.toHaveBeenCalled();

    rerender(
      <AttendanceOverrideDialog
        open={true}
        record={mockRecord}
        mutation={{
          pending: false,
          error: "تعذر حفظ التعديل الإداري",
          fieldErrors: { overrideReason: "السبب قصير جداً" },
          conflict: null,
        }}
        onSubmit={onSubmit}
        onClose={onClose}
      />
    );

    expect(screen.getByRole("alert").textContent).toContain("تعذر حفظ التعديل الإداري");
    expect(screen.getByText("السبب قصير جداً")).toBeTruthy();
    expect((screen.getByLabelText(/سبب التعديل الإداري/) as HTMLTextAreaElement).value).toBe(
      "عطل تقني في البصمة"
    );
    expect((screen.getByLabelText("حالة الحضور") as HTMLSelectElement).value).toBe("ON_TIME");
  });

  it("resets stale edits when closed and reopened on the same record", () => {
    const { rerender } = render(
      <AttendanceOverrideDialog
        open={true}
        record={mockRecord}
        mutation={idleMutation}
        onSubmit={vi.fn()}
        onClose={vi.fn()}
      />
    );

    fireEvent.change(screen.getByLabelText(/سبب التعديل الإداري/), {
      target: { value: "تعديل غير محفوظ" },
    });
    expect((screen.getByLabelText(/سبب التعديل الإداري/) as HTMLTextAreaElement).value).toBe(
      "تعديل غير محفوظ"
    );

    rerender(
      <AttendanceOverrideDialog
        open={false}
        record={mockRecord}
        mutation={idleMutation}
        onSubmit={vi.fn()}
        onClose={vi.fn()}
      />
    );

    rerender(
      <AttendanceOverrideDialog
        open={true}
        record={mockRecord}
        mutation={idleMutation}
        onSubmit={vi.fn()}
        onClose={vi.fn()}
      />
    );

    expect((screen.getByLabelText(/سبب التعديل الإداري/) as HTMLTextAreaElement).value).toBe("");
    expect((screen.getByLabelText("حالة الحضور") as HTMLSelectElement).value).toBe("LATE");
  });

  it("disables all inputs and actions while mutation.pending is true", () => {
    render(
      <AttendanceOverrideDialog
        open={true}
        record={mockRecord}
        mutation={{ ...idleMutation, pending: true }}
        onSubmit={vi.fn()}
        onClose={vi.fn()}
      />
    );

    expect((screen.getByLabelText("حالة الحضور") as HTMLSelectElement).disabled).toBe(true);
    expect((screen.getByLabelText(/وقت الحضور/) as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByLabelText(/وقت الانصراف/) as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByLabelText(/سبب التعديل الإداري/) as HTMLTextAreaElement).disabled).toBe(
      true
    );
    expect(
      (screen.getByRole("button", { name: "جارٍ الحفظ..." }) as HTMLButtonElement).disabled
    ).toBe(true);
  });

  it("submits trimmed overrideReason and closes dialog on success", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();

    render(
      <AttendanceOverrideDialog
        open={true}
        record={mockRecord}
        mutation={idleMutation}
        onSubmit={onSubmit}
        onClose={onClose}
      />
    );

    fireEvent.change(screen.getByLabelText("حالة الحضور"), { target: { value: "ON_TIME" } });
    fireEvent.change(screen.getByLabelText(/سبب التعديل الإداري/), {
      target: { value: "  تأخير بسبب المرور  " },
    });
    fireEvent.click(screen.getByRole("button", { name: "حفظ التعديل" }));

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith("att-101", {
        status: "ON_TIME",
        overrideReason: "تأخير بسبب المرور",
      })
    );
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });
});
