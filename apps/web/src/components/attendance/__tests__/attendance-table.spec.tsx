// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  AttendanceTable,
  formatDate,
  formatTime,
  formatWorkingHours,
  type AttendanceRow,
} from "../attendance-table";

describe("AttendanceTable", () => {
  afterEach(() => {
    cleanup();
  });

  const mockRecords: AttendanceRow[] = [
    {
      id: "att-1",
      userId: "emp-1",
      employeeId: "emp-1",
      employeeName: "سارة أحمد",
      department: "CUSTOMER_SERVICE",
      workDate: "2026-10-15",
      date: "2026-10-15",
      checkInAt: "2026-10-15T05:00:00.000Z", // 08:00 Cairo (UTC+3)
      checkIn: "2026-10-15T05:00:00.000Z",
      checkOutAt: "2026-10-15T13:00:00.000Z",
      checkOut: "2026-10-15T13:00:00.000Z",
      checkInDistanceM: 10,
      hoursWorked: 8.0,
      workingMinutes: 480,
      status: "ON_TIME",
      overrideReason: null,
      overriddenBy: null,
      overriddenAt: null,
    },
    {
      id: "att-2",
      userId: "emp-2",
      employeeId: "emp-2",
      employeeName: "محمود خالد",
      department: "TECHNICAL",
      workDate: "2026-10-15",
      date: "2026-10-15",
      checkInAt: "2026-10-15T05:45:00.000Z",
      checkIn: "2026-10-15T05:45:00.000Z",
      checkOutAt: "2026-10-15T13:00:00.000Z",
      checkOut: "2026-10-15T13:00:00.000Z",
      checkInDistanceM: 20,
      hoursWorked: 7.25,
      workingMinutes: 435,
      status: "LATE",
      overrideReason: "عطل في شبكة النقل",
      overriddenBy: "Admin",
      overriddenAt: "2026-10-15T18:00:00Z",
    },
  ];

  describe("Formatting helpers", () => {
    it("formatDate formats dates in Africa/Cairo timezone and handles invalid values", () => {
      expect(formatDate("2026-10-15")).not.toBe("—");
      expect(formatDate("")).toBe("—");
      expect(formatDate("invalid-date")).toBe("—");
    });

    it("formatTime formats ISO timestamps in Africa/Cairo timezone and handles invalid values", () => {
      expect(formatTime("2026-10-15T05:00:00.000Z")).not.toBe("—");
      expect(formatTime(null)).toBe("—");
      expect(formatTime("invalid-time")).toBe("—");
    });

    it("formatWorkingHours converts hoursWorked or workingMinutes to 'س د' format", () => {
      expect(formatWorkingHours(mockRecords[0])).toBe("8 س 0 د");
      expect(formatWorkingHours(mockRecords[1])).toBe("7 س 15 د");
      expect(
        formatWorkingHours({
          ...mockRecords[0],
          hoursWorked: null,
          workingMinutes: 450,
        })
      ).toBe("7 س 30 د");
      expect(
        formatWorkingHours({
          ...mockRecords[0],
          hoursWorked: null,
          workingMinutes: null,
        })
      ).toBe("—");
    });
  });

  describe("Table rendering, callbacks & states", () => {
    it("renders rows with translated department names, hours, status badges, and override reason", () => {
      render(<AttendanceTable records={mockRecords} />);

      expect(screen.getByText("سارة أحمد")).toBeTruthy();
      expect(screen.getByText("خدمة العملاء")).toBeTruthy();
      expect(screen.getByText("محمود خالد")).toBeTruthy();
      expect(screen.getByText("الفنيون")).toBeTruthy();
      expect(screen.getByText("8 س 0 د")).toBeTruthy();
      expect(screen.getByText("7 س 15 د")).toBeTruthy();
      expect(screen.getByText("في الموعد")).toBeTruthy();
      expect(screen.getByText("متأخر")).toBeTruthy();
      expect(screen.getByText(/تعديل إداري: عطل في شبكة النقل/)).toBeTruthy();
    });

    it("invokes row, history, and override callbacks without bubbling action clicks", () => {
      const onRecordClick = vi.fn();
      const onHistoryClick = vi.fn();
      const onOverrideClick = vi.fn();

      render(
        <AttendanceTable
          records={mockRecords}
          canOverride={true}
          onRecordClick={onRecordClick}
          onHistoryClick={onHistoryClick}
          onOverrideClick={onOverrideClick}
        />
      );

      fireEvent.click(screen.getByRole("button", { name: "تعديل سجل سارة أحمد" }));
      expect(onOverrideClick).toHaveBeenCalledWith(mockRecords[0]);
      expect(onRecordClick).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole("button", { name: "سجل سارة أحمد" }));
      expect(onHistoryClick).toHaveBeenCalledWith(mockRecords[0]);
      expect(onRecordClick).not.toHaveBeenCalled();

      fireEvent.click(screen.getByText("محمود خالد"));
      expect(onRecordClick).toHaveBeenCalledWith(mockRecords[1]);
    });

    it("hides override buttons when canOverride is false", () => {
      render(<AttendanceTable records={mockRecords} canOverride={false} onOverrideClick={vi.fn()} />);

      expect(screen.queryByRole("button", { name: /تعديل سجل/ })).toBeNull();
    });

    it("renders loading, error with retry, empty, and forbidden states", () => {
      const onRetry = vi.fn();
      const { rerender } = render(<AttendanceTable records={[]} isLoading={true} />);
      expect(screen.getByText("جارٍ التحميل...")).toBeTruthy();

      rerender(
        <AttendanceTable
          records={[]}
          error={new Error("فشل تحميل السجلات")}
          onRetry={onRetry}
        />
      );
      expect(screen.getByRole("alert").textContent).toContain("فشل تحميل السجلات");
      fireEvent.click(screen.getByRole("button", { name: /إعادة المحاولة/ }));
      expect(onRetry).toHaveBeenCalledTimes(1);

      rerender(<AttendanceTable records={[]} isLoading={false} />);
      expect(screen.getByText("لا توجد سجلات حضور")).toBeTruthy();

      rerender(
        <AttendanceTable
          records={[]}
          isForbidden={true}
          forbiddenMessage="غير مصرح بعرض السجلات"
        />
      );
      expect(screen.getByTestId("attendance-forbidden-state").textContent).toContain(
        "غير مصرح بعرض السجلات"
      );
    });
  });
});
