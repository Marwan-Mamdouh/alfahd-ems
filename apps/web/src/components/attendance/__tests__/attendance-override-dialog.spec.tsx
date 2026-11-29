import { describe, it, expect, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  AttendanceOverrideDialog,
  isoToCairoDatetimeString,
  cairoToUtcIso,
} from "../attendance-override-dialog";
import type { AttendanceRow } from "../types";

describe("AttendanceOverrideDialog (Admin Override & Audit Reason)", () => {
  const mockRecord: AttendanceRow = {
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

  const mockRecord2: AttendanceRow = {
    id: "att-102",
    userId: "emp-2",
    employeeName: "منى خليل",
    department: "CUSTOMER_SERVICE",
    workDate: "2026-01-15",
    checkInAt: "2026-01-15T06:00:00.000Z", // 08:00 Cairo (UTC+2)
    checkOutAt: null,
    checkInDistanceM: 10,
    hoursWorked: null,
    status: "ON_TIME",
    overrideReason: "سجل سابق",
    overriddenBy: "Admin",
    overriddenAt: "2026-01-15T10:00:00Z",
  };

  it("renders nothing when isOpen is false or record is null", () => {
    const htmlClosed = renderToStaticMarkup(
      <AttendanceOverrideDialog
        record={mockRecord}
        isOpen={false}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />
    );
    expect(htmlClosed).toBe("");

    const htmlNull = renderToStaticMarkup(
      <AttendanceOverrideDialog
        record={null}
        isOpen={true}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />
    );
    expect(htmlNull).toBe("");
  });

  it("renders employee context, status selector, and mandatory reason field when open", () => {
    const html = renderToStaticMarkup(
      <AttendanceOverrideDialog
        record={mockRecord}
        isOpen={true}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />
    );

    expect(html).toContain("تعديل سجل الحضور (إشراف إداري)");
    expect(html).toContain("أحمد محمد");
    expect(html).toContain("TECHNICAL");
    expect(html).toContain("2026-10-15");
    expect(html).toContain("حالة الحضور المعدلة");
    expect(html).toContain("وقت الحضور المعدل");
    expect(html).toContain("وقت الانصراف المعدل");
    expect(html).toContain("سبب التعديل الإداري");
    expect(html).toContain("تأكيد التعديل");
    expect(html).toContain("إلغاء");
  });

  it("converts timestamps consistently with Africa/Cairo timezone in both summer DST and winter", () => {
    // Summer (UTC+3): 05:30 UTC -> 08:30 Cairo
    const summerCairo = isoToCairoDatetimeString("2026-10-15T05:30:00.000Z");
    expect(summerCairo).toBe("2026-10-15T08:30");

    // Winter (UTC+2): 06:00 UTC -> 08:00 Cairo
    const winterCairo = isoToCairoDatetimeString("2026-01-15T06:00:00.000Z");
    expect(winterCairo).toBe("2026-01-15T08:00");

    // Fallback date when no ISO timestamp
    const fallbackCairo = isoToCairoDatetimeString(null, "2026-05-01");
    expect(fallbackCairo).toBe("2026-05-01T08:00");
  });

  it("converts Cairo local datetime back to UTC ISO for API serialization", () => {
    // Summer (UTC+3)
    const summerUtc = cairoToUtcIso("2026-10-15T08:30");
    expect(summerUtc).toBe("2026-10-15T05:30:00.000Z");

    // Winter (UTC+2)
    const winterUtc = cairoToUtcIso("2026-01-15T08:00");
    expect(winterUtc).toBe("2026-01-15T06:00:00.000Z");

    // Invalid string returns undefined
    expect(cairoToUtcIso("")).toBeUndefined();
    expect(cairoToUtcIso(undefined)).toBeUndefined();
  });

  it("displays server error message while preserving dialog state", () => {
    const html = renderToStaticMarkup(
      <AttendanceOverrideDialog
        record={mockRecord}
        isOpen={true}
        errorMessage="خطأ في الصلاحيات: يتطلب تعديل السجل صلاحية مسؤول النظام."
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />
    );

    expect(html).toContain("خطأ في الصلاحيات: يتطلب تعديل السجل صلاحية مسؤول النظام.");
    expect(html).toContain('data-testid="override-error-alert"');
  });

  it("renders loading state with disabled inputs during submission to prevent duplicate submits", () => {
    const html = renderToStaticMarkup(
      <AttendanceOverrideDialog
        record={mockRecord}
        isOpen={true}
        isSubmitting={true}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />
    );

    expect(html).toContain("جارٍ الحفظ...");
    expect(html).toContain("disabled");
  });

  it("synchronizes form state when switching to another record", () => {
    const html1 = renderToStaticMarkup(
      <AttendanceOverrideDialog
        record={mockRecord}
        isOpen={true}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />
    );
    expect(html1).toContain("أحمد محمد");

    const html2 = renderToStaticMarkup(
      <AttendanceOverrideDialog
        record={mockRecord2}
        isOpen={true}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
      />
    );
    expect(html2).toContain("منى خليل");
    expect(html2).toContain("CUSTOMER_SERVICE");
    expect(html2).toContain("سجل سابق");
  });
});
