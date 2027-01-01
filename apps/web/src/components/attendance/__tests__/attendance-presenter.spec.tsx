// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { AttendanceListItemDto, OverrideAttendanceDto } from "@alfahd/types";
import type { AttendanceLoadState, Mutation } from "@/phase2-handoff/interfaces";
import { AttendancePresenter, type AttendancePresenterProps } from "../attendance-presenter";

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
  id: "att-ready-1",
  userId: "emp-99",
  employeeName: "كريم يوسف",
  department: "MANAGEMENT",
  workDate: "2026-10-15",
  checkInAt: "2026-10-15T05:00:00.000Z",
  checkOutAt: "2026-10-15T13:00:00.000Z",
  checkInDistanceM: 5,
  hoursWorked: 8.0,
  status: "ON_TIME",
  overrideReason: null,
  overriddenBy: null,
  overriddenAt: null,
};

const readyState: AttendanceLoadState = {
  kind: "ready",
  value: {
    page: {
      items: [mockRecord],
      total: 42,
      page: 1,
      pageSize: 20,
    },
    totals: {
      total: 42,
      onTime: 30,
      late: 12,
    },
  },
};

function makeProps(overrides: Partial<AttendancePresenterProps> = {}): AttendancePresenterProps {
  return {
    data: readyState,
    filter: {},
    capabilities: { view: true, override: true, export: true },
    onFilterChange: vi.fn(),
    onPageChange: vi.fn(),
    job: { kind: "idle" },
    override: idleMutation,
    exportAction: { pending: false, error: null, conflict: null },
    onOverride: vi.fn().mockResolvedValue(undefined),
    onExport: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

describe("AttendancePresenter (A2 Contract Presentation)", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders header, cross-page totals cards, filters, and table in ready state", () => {
    render(<AttendancePresenter {...makeProps()} />);

    expect(screen.getByText("إدارة الحضور والانصراف")).toBeTruthy();
    expect(screen.getByRole("button", { name: /تصدير تقرير الحضور/ })).toBeTruthy();
    expect(screen.getByTestId("stat-total-records").textContent).toContain(
      (42).toLocaleString("ar-EG")
    );
    expect(screen.getByTestId("stat-on-time-records").textContent).toContain(
      (30).toLocaleString("ar-EG")
    );
    expect(screen.getByTestId("stat-late-records").textContent).toContain(
      (12).toLocaleString("ar-EG")
    );
    expect(screen.getByText("كريم يوسف")).toBeTruthy();
    expect(screen.getAllByText("الإدارة").length).toBeGreaterThanOrEqual(2);
  });

  it("renders forbidden alert when capabilities.view is false", () => {
    render(
      <AttendancePresenter
        {...makeProps({ capabilities: { view: false, override: false, export: false } })}
      />
    );

    expect(screen.getByRole("alert").textContent).toContain(
      "غير مصرح بعرض سجلات الحضور والانصراف."
    );
    expect(screen.queryByTestId("attendance-totals-cards")).toBeNull();
  });

  it("hides export button when capabilities.export is false", () => {
    render(
      <AttendancePresenter
        {...makeProps({ capabilities: { view: true, override: true, export: false } })}
      />
    );

    expect(screen.queryByRole("button", { name: /تصدير تقرير الحضور/ })).toBeNull();
  });

  it("renders single accessible error alert with retry when data.kind is error (no duplicate banners)", () => {
    const retry = vi.fn();
    render(
      <AttendancePresenter
        {...makeProps({
          data: {
            kind: "error",
            message: "فشل تحميل البيانات من الخادم",
            retry,
          },
        })}
      />
    );

    const alerts = screen.getAllByRole("alert");
    expect(alerts).toHaveLength(1);
    expect(alerts[0].textContent).toContain("فشل تحميل البيانات من الخادم");
    expect(screen.getByTestId("stat-total-records").textContent).toContain("—");

    fireEvent.click(screen.getByRole("button", { name: /إعادة المحاولة/ }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("triggers filter, pagination, employee drilldown, export reset, and override modal callbacks", () => {
    const onFilterChange = vi.fn();
    const onPageChange = vi.fn();
    const onSelectEmployee = vi.fn();
    const onResetExport = vi.fn();

    render(
      <AttendancePresenter
        {...makeProps({
          onFilterChange,
          onPageChange,
          onSelectEmployee,
          onResetExport,
        })}
      />
    );

    fireEvent.change(screen.getByLabelText("القسم"), { target: { value: "TECHNICAL" } });
    expect(onFilterChange).toHaveBeenCalledWith({ department: "TECHNICAL" });

    fireEvent.click(screen.getByRole("button", { name: /التالي/ }));
    expect(onPageChange).toHaveBeenCalledWith(2);

    fireEvent.click(screen.getByRole("button", { name: "سجل كريم يوسف" }));
    expect(onSelectEmployee).toHaveBeenCalledWith({
      id: "emp-99",
      name: "كريم يوسف",
      department: "MANAGEMENT",
    });

    fireEvent.click(screen.getByRole("button", { name: /تصدير تقرير الحضور/ }));
    expect(onResetExport).toHaveBeenCalledTimes(1);
    expect(document.querySelector('[data-slot="dialog"]')).not.toBeNull();
  });

  it("renders EmployeeAttendanceHistory with server-provided totals when selectedEmployee is active", () => {
    const onSelectEmployee = vi.fn();
    const historyState: AttendanceLoadState = {
      kind: "ready",
      value: {
        page: {
          items: [mockRecord],
          total: 85,
          page: 1,
          pageSize: 20,
        },
        totals: {
          total: 85,
          onTime: 70,
          late: 15,
        },
      },
    };

    render(
      <AttendancePresenter
        {...makeProps({
          onSelectEmployee,
          selectedEmployee: { id: "emp-99", name: "كريم يوسف", department: "MANAGEMENT" },
          employeeHistory: {
            employeeId: "emp-99",
            data: historyState,
            filter: {},
            capabilities: { view: true, override: true },
            override: idleMutation,
            onFilterChange: vi.fn(),
            onPageChange: vi.fn(),
            onOverride: vi.fn().mockResolvedValue(undefined),
            isFetching: false,
            onClearOverrideError: vi.fn(),
          },
        })}
      />
    );

    expect(screen.getByText("سجل حضور كريم يوسف")).toBeTruthy();
    expect(screen.getByTestId("stat-total-records").textContent).toContain(
      (85).toLocaleString("ar-EG")
    );
    expect(screen.getByTestId("stat-on-time-records").textContent).toContain(
      (70).toLocaleString("ar-EG")
    );

    fireEvent.click(screen.getByRole("button", { name: /العودة لسجلات الحضور/ }));
    expect(onSelectEmployee).toHaveBeenCalledWith(null);
  });
});
