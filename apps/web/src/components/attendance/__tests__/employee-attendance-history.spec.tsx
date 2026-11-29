import { describe, it, expect, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { EmployeeAttendanceHistory } from "../employee-attendance-history";
import type { AttendanceRow, AttendanceTotals } from "../types";

describe("EmployeeAttendanceHistory (Employee Drilldown & History)", () => {
  const mockEmployeeRecords: AttendanceRow[] = [
    {
      id: "att-hist-1",
      userId: "emp-42",
      employeeName: "طارق زياد",
      department: "TECHNICAL",
      workDate: "2026-10-15",
      checkInAt: "2026-10-15T08:00:00+03:00",
      checkOutAt: "2026-10-15T16:00:00+03:00",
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
      checkInAt: "2026-10-14T08:25:00+03:00",
      checkOutAt: "2026-10-14T16:00:00+03:00",
      checkInDistanceM: 15,
      hoursWorked: 7.6,
      status: "LATE",
      overrideReason: null,
      overriddenBy: null,
      overriddenAt: null,
    },
  ];

  const mockEmployeeTotals: AttendanceTotals = {
    total: 2,
    onTime: 1,
    late: 1,
  };

  it("renders employee name, department, employee ID, and back navigation button", () => {
    const html = renderToStaticMarkup(
      <EmployeeAttendanceHistory
        employeeId="emp-42"
        employeeName="طارق زياد"
        departmentName="القسم الفني"
        records={mockEmployeeRecords}
        totals={mockEmployeeTotals}
        filter={{ dateFrom: "", dateTo: "", status: "" }}
        onFilterChange={vi.fn()}
        onBack={vi.fn()}
      />
    );

    expect(html).toContain("سجل حضور طارق زياد");
    expect(html).toContain("القسم الفني");
    expect(html).toContain("emp-42");
    expect(html).toContain("العودة لسجلات الحضور العامة");
    expect(html).toContain('data-testid="history-back-btn"');
  });

  it("renders server-provided totals for the employee", () => {
    const html = renderToStaticMarkup(
      <EmployeeAttendanceHistory
        employeeId="emp-42"
        employeeName="طارق زياد"
        records={mockEmployeeRecords}
        totals={mockEmployeeTotals}
        filter={{ dateFrom: "", dateTo: "", status: "" }}
        onFilterChange={vi.fn()}
        onBack={vi.fn()}
      />
    );

    expect(html).toContain("إجمالي السجلات المطابقة");
    expect(html).toContain((2).toLocaleString("ar-EG"));
    expect(html).toContain("في الموعد");
    expect(html).toContain((1).toLocaleString("ar-EG"));
    expect(html).toContain("المتأخرون");
  });

  it("renders history-specific filter controls (date and status only, no department)", () => {
    const html = renderToStaticMarkup(
      <EmployeeAttendanceHistory
        employeeId="emp-42"
        employeeName="طارق زياد"
        records={mockEmployeeRecords}
        totals={mockEmployeeTotals}
        filter={{ dateFrom: "", dateTo: "", status: "" }}
        onFilterChange={vi.fn()}
        onBack={vi.fn()}
      />
    );

    expect(html).toContain('data-testid="history-date-from"');
    expect(html).toContain('data-testid="history-date-to"');
    expect(html).toContain('data-testid="history-status-select"');
    // Department selector is intentionally not present in employee-specific history
    expect(html).not.toContain('data-testid="attendance-department-select"');
  });

  it("renders server-provided AttendanceLoadState with multi-page totals accurately", () => {
    const multiPageState = {
      kind: "ready" as const,
      value: {
        page: {
          items: mockEmployeeRecords, // 2 items on current page
          total: 150, // 150 total records across pages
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

    const html = renderToStaticMarkup(
      <EmployeeAttendanceHistory
        employeeId="emp-42"
        employeeName="طارق زياد"
        departmentName="القسم الفني"
        data={multiPageState}
        filter={{ from: "", to: "", status: "" }}
        onFilterChange={vi.fn()}
        onPageChange={vi.fn()}
        onBack={vi.fn()}
      />
    );

    // Totals card must display server totals across all pages (150), NOT current page count (2)
    expect(html).toContain((150).toLocaleString("ar-EG"));
    expect(html).toContain((120).toLocaleString("ar-EG"));
    expect(html).toContain((30).toLocaleString("ar-EG"));

    // Table pagination should reflect multi-page total
    expect(html).toContain("150");
  });

  it("renders loading state when data is loading", () => {
    const html = renderToStaticMarkup(
      <EmployeeAttendanceHistory
        employeeId="emp-42"
        data={{ kind: "loading" }}
        filter={{ from: "", to: "", status: "" }}
        onFilterChange={vi.fn()}
        onPageChange={vi.fn()}
      />
    );

    expect(html).toContain("جارٍ التحميل...");
    expect(html).toContain("animate-pulse");
  });

  it("renders error state with retry when data load fails", () => {
    const onRetry = vi.fn();
    const html = renderToStaticMarkup(
      <EmployeeAttendanceHistory
        employeeId="emp-42"
        data={{ kind: "error", message: "فشل تحميل سجل الموظف", retry: onRetry }}
        filter={{ from: "", to: "", status: "" }}
        onFilterChange={vi.fn()}
        onPageChange={vi.fn()}
      />
    );

    expect(html).toContain("فشل تحميل سجل الموظف");
    expect(html).toContain("إعادة المحاولة");
  });
});
