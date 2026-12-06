// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { AttendanceListItemDto, OverrideAttendanceDto } from "@alfahd/types";
import type { AttendanceLoadState, Mutation } from "@/phase2-handoff/interfaces";
import { EmployeeAttendanceHistory } from "../employee-attendance-history";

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

const mockEmployeeRecords: AttendanceListItemDto[] = [
  {
    id: "att-hist-1",
    userId: "emp-42",
    employeeName: "طارق زياد",
    department: "TECHNICAL",
    workDate: "2026-10-15",
    checkInAt: "2026-10-15T05:00:00.000Z",
    checkOutAt: "2026-10-15T13:00:00.000Z",
    checkInDistanceM: 10,
    hoursWorked: 8.0,
    status: "ON_TIME",
    overrideReason: null,
    overriddenBy: null,
    overriddenAt: null,
  },
  {
    id: "att-hist-2",
    userId: "emp-42",
    employeeName: "طارق زياد",
    department: "TECHNICAL",
    workDate: "2026-10-14",
    checkInAt: "2026-10-14T05:25:00.000Z",
    checkOutAt: "2026-10-14T13:00:00.000Z",
    checkInDistanceM: 15,
    hoursWorked: 7.6,
    status: "LATE",
    overrideReason: null,
    overriddenBy: null,
    overriddenAt: null,
  },
];

describe("EmployeeAttendanceHistory (Employee Drilldown & History)", () => {
  afterEach(() => {
    cleanup();
  });

  const multiPageState: AttendanceLoadState = {
    kind: "ready",
    value: {
      page: {
        items: mockEmployeeRecords, // 2 visible rows
        total: 150, // 150 matching records across all pages
        page: 1,
        pageSize: 20,
      },
      totals: {
        total: 150,
        onTime: 120,
        late: 30,
      },
    },
  };

  it("renders server-provided multi-page totals rather than counting visible rows", () => {
    render(
      <EmployeeAttendanceHistory
        data={multiPageState}
        filter={{}}
        capabilities={{ view: true, override: true }}
        override={idleMutation}
        onFilterChange={vi.fn()}
        onPageChange={vi.fn()}
        onOverride={vi.fn()}
        employeeName="طارق زياد"
        department="TECHNICAL"
        onBack={vi.fn()}
      />
    );

    expect(screen.getByText("سجل حضور طارق زياد")).toBeTruthy();
    expect(screen.getByText(/القسم: الفنيون/)).toBeTruthy();
    expect(screen.getByTestId("stat-total-records").textContent).toContain(
      (150).toLocaleString("ar-EG")
    );
    expect(screen.getByTestId("stat-on-time-records").textContent).toContain(
      (120).toLocaleString("ar-EG")
    );
    expect(screen.getByTestId("stat-late-records").textContent).toContain(
      (30).toLocaleString("ar-EG")
    );
    expect(screen.getByText(/إجمالي 150 سجل/)).toBeTruthy();
  });

  it("renders history filters (from, to, status) without department and emits filter/page/back callbacks", () => {
    const onFilterChange = vi.fn();
    const onPageChange = vi.fn();
    const onBack = vi.fn();

    render(
      <EmployeeAttendanceHistory
        data={multiPageState}
        filter={{ from: "2026-10-01" }}
        capabilities={{ view: true, override: true }}
        override={idleMutation}
        onFilterChange={onFilterChange}
        onPageChange={onPageChange}
        onOverride={vi.fn()}
        employeeName="طارق زياد"
        onBack={onBack}
      />
    );

    expect(screen.queryByLabelText("القسم")).toBeNull();

    fireEvent.change(screen.getByLabelText("حالة الحضور"), { target: { value: "LATE" } });
    expect(onFilterChange).toHaveBeenCalledWith({ from: "2026-10-01", status: "LATE" });

    fireEvent.click(screen.getByRole("button", { name: /التالي/ }));
    expect(onPageChange).toHaveBeenCalledWith(2);

    fireEvent.click(screen.getByRole("button", { name: /العودة لسجلات الحضور/ }));
    expect(onBack).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: /مسح الفلاتر/ }));
    expect(onFilterChange).toHaveBeenLastCalledWith({});
  });

  it("displays invalid date range alert when filter.from > filter.to", () => {
    render(
      <EmployeeAttendanceHistory
        data={multiPageState}
        filter={{ from: "2026-10-20", to: "2026-10-10" }}
        capabilities={{ view: true, override: false }}
        override={idleMutation}
        onFilterChange={vi.fn()}
        onPageChange={vi.fn()}
        onOverride={vi.fn()}
      />
    );

    expect(screen.getByRole("alert").textContent).toContain(
      "تاريخ البداية يجب أن يكون قبل تاريخ النهاية."
    );
  });

  it("renders forbidden state when capabilities.view is false", () => {
    render(
      <EmployeeAttendanceHistory
        data={multiPageState}
        filter={{}}
        capabilities={{ view: false, override: false }}
        override={idleMutation}
        onFilterChange={vi.fn()}
        onPageChange={vi.fn()}
        onOverride={vi.fn()}
      />
    );

    expect(screen.getByRole("alert").textContent).toContain("غير مصرح بعرض سجل حضور الموظف.");
  });

  it("renders loading and error+retry states", () => {
    const onRetry = vi.fn();
    const { rerender } = render(
      <EmployeeAttendanceHistory
        data={{ kind: "loading" }}
        filter={{}}
        capabilities={{ view: true, override: false }}
        override={idleMutation}
        onFilterChange={vi.fn()}
        onPageChange={vi.fn()}
        onOverride={vi.fn()}
      />
    );

    expect(screen.getByText("جارٍ التحميل...")).toBeTruthy();

    rerender(
      <EmployeeAttendanceHistory
        data={{ kind: "error", message: "فشل تحميل سجل الموظف", retry: onRetry }}
        filter={{}}
        capabilities={{ view: true, override: false }}
        override={idleMutation}
        onFilterChange={vi.fn()}
        onPageChange={vi.fn()}
        onOverride={vi.fn()}
      />
    );

    expect(screen.getByRole("alert").textContent).toContain("فشل تحميل سجل الموظف");
    fireEvent.click(screen.getByRole("button", { name: /إعادة المحاولة/ }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("opens override modal from history table and submits override DTO", async () => {
    const onOverride = vi.fn().mockResolvedValue(undefined);
    render(
      <EmployeeAttendanceHistory
        data={multiPageState}
        filter={{}}
        capabilities={{ view: true, override: true }}
        override={idleMutation}
        onFilterChange={vi.fn()}
        onPageChange={vi.fn()}
        onOverride={onOverride}
      />
    );

    const overrideButtons = screen.getAllByRole("button", { name: "تعديل سجل طارق زياد" });
    fireEvent.click(overrideButtons[0]);

    expect(document.querySelector('[data-slot="dialog"]')).not.toBeNull();
    fireEvent.change(screen.getByLabelText(/سبب التعديل الإداري/), {
      target: { value: "مراجعة المدير" },
    });
    fireEvent.click(screen.getByRole("button", { name: "حفظ التعديل" }));

    await waitFor(() =>
      expect(onOverride).toHaveBeenCalledWith("att-hist-1", {
        status: "ON_TIME",
        overrideReason: "مراجعة المدير",
      })
    );
  });
});
