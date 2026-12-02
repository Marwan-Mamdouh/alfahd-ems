// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { RouterTripleAudit } from "../router-triple-audit";
import { formatRouterDate } from "../router-display";
import type {
  RouterAssignmentItem,
  RouterConditionHistoryItem,
  RouterStatusHistoryItem,
} from "../types";

afterEach(() => {
  cleanup();
});

const FULL_USER_UUID = "11111111-2222-4333-8444-555555555555";
const FULL_TECH_UUID = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const FULL_FROM_WH_UUID = "99999999-8888-4777-8666-555555555555";
const FULL_TO_WH_UUID = "77777777-6666-4555-8444-333333333333";

describe("RouterTripleAudit Component (Presentational Triple Audit & Full Identifiers)", () => {
  const assignments: RouterAssignmentItem[] = [
    {
      id: "asgn-1",
      routerId: "router-1",
      holderType: "TECHNICIAN",
      previousHolderType: "WAREHOUSE",
      previousHolderId: FULL_FROM_WH_UUID,
      previousHolderName: "المخزن الرئيسي",
      warehouseId: null,
      technicianId: FULL_TECH_UUID,
      technicianName: null,
      assignedBy: FULL_USER_UUID,
      assignedByName: null,
      assignedAt: "2026-03-01T10:00:00Z",
      releasedAt: null,
      notes: "صرف ميداني للتركيب",
    },
  ];

  const conditionHistory: RouterConditionHistoryItem[] = [
    {
      id: "ch-1",
      routerId: "router-1",
      fromCondition: "SERVICEABLE",
      toCondition: "UNDER_REPAIR",
      fromWarehouseId: FULL_FROM_WH_UUID,
      toWarehouseId: FULL_TO_WH_UUID,
      externalLocation: null,
      reason: "ضعف إشارة المنفذ الأول",
      changedBy: FULL_USER_UUID,
      changedByName: null,
      createdAt: "2026-03-02T12:30:00Z",
    },
    {
      id: "ch-2",
      routerId: "router-1",
      fromCondition: "UNDER_REPAIR",
      toCondition: "DAMAGED",
      fromWarehouseId: FULL_TO_WH_UUID,
      toWarehouseId: null,
      externalLocation: "ورشة الصيانة المركزية",
      reason: "تلف اللوحة الرئيسية",
      changedBy: "user-admin-2",
      changedByName: "مهندس الصيانة",
      createdAt: "2026-03-03T15:00:00Z",
    },
  ];

  const statusHistory: RouterStatusHistoryItem[] = [
    {
      id: "sh-1",
      routerId: "router-1",
      fromStatus: "AVAILABLE",
      toStatus: "ASSIGNED_TO_TECHNICIAN",
      reason: "تخصيص أمر شغل رقم 77",
      changedBy: FULL_USER_UUID,
      changedByName: null,
      createdAt: "2026-03-04T09:15:00Z",
    },
  ];

  it("renders three independent audit tabs without network hooks, showing full identifiers and before/after values", () => {
    const { container } = render(
      <RouterTripleAudit
        assignments={{ items: assignments }}
        conditionHistory={{ items: conditionHistory }}
        statusHistory={{ items: statusHistory }}
      />
    );

    expect((container.firstChild as HTMLElement).getAttribute("dir")).toBe("rtl");

    const assignmentsTab = screen.getByRole("tab", { name: /سجل العهدة والتخصيصات/ });
    const conditionTab = screen.getByRole("tab", { name: /سجل الحالة الفيزيائية والموقع/ });
    const statusTab = screen.getByRole("tab", { name: /سجل دورة الحياة/ });

    expect(assignmentsTab.getAttribute("aria-selected")).toBe("true");
    // Tab 1: previous custody -> new custody, full tech ID, full actor ID, Cairo timestamp
    expect(screen.getByText("عهدة المخزن (المخزن الرئيسي)")).toBeTruthy();
    expect(screen.getAllByText(`فني (${FULL_TECH_UUID})`).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(FULL_TECH_UUID)).toBeTruthy();
    expect(screen.getAllByText("الاسم غير متاح").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(FULL_USER_UUID)).toBeTruthy();
    expect(screen.getByText("صرف ميداني للتركيب")).toBeTruthy();
    expect(
      screen.getByText(formatRouterDate("2026-03-01T10:00:00Z", { includeTime: true }))
    ).toBeTruthy();

    // Switch to Tab 2: Condition & Location (before -> after condition + fromWarehouseId -> toWarehouseId/externalLocation + full actor ID)
    fireEvent.click(conditionTab);
    expect(conditionTab.getAttribute("aria-selected")).toBe("true");
    expect(screen.getByText(`مخزن (${FULL_FROM_WH_UUID})`)).toBeTruthy();
    expect(screen.getAllByText(`مخزن (${FULL_TO_WH_UUID})`)).toHaveLength(2);
    expect(screen.getByText("موقع خارجي: ورشة الصيانة المركزية")).toBeTruthy();
    expect(screen.getByText("ضعف إشارة المنفذ الأول")).toBeTruthy();
    expect(screen.getByText("مهندس الصيانة")).toBeTruthy();
    expect(screen.getByText(FULL_USER_UUID)).toBeTruthy();

    // Switch to Tab 3: Status History (before -> after status + reason + full actor ID)
    fireEvent.click(statusTab);
    expect(statusTab.getAttribute("aria-selected")).toBe("true");
    expect(screen.getByText("متاح بالمخزن")).toBeTruthy();
    expect(screen.getByText("بعهدة الفني")).toBeTruthy();
    expect(screen.getByText("تخصيص أمر شغل رقم 77")).toBeTruthy();
    expect(screen.getByText(FULL_USER_UUID)).toBeTruthy();
  });

  it("handles independent loading, empty, error with retry, and forbidden states per audit tab", () => {
    const retryCondition = vi.fn();

    render(
      <RouterTripleAudit
        assignments={{ items: [], isLoading: true }}
        conditionHistory={{
          items: [],
          error: "فشل تحميل سجل الحالة والموقع",
          onRetry: retryCondition,
        }}
        statusHistory={{ items: [], isForbidden: true }}
      />
    );

    // Tab 1: Loading
    expect(screen.getByText("جاري تحميل سجل العهدة والتخصيصات...")).toBeTruthy();

    // Tab 2: Error + Retry
    fireEvent.click(screen.getByRole("tab", { name: /سجل الحالة الفيزيائية والموقع/ }));
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.getByText("فشل تحميل سجل الحالة والموقع")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "إعادة المحاولة" }));
    expect(retryCondition).toHaveBeenCalledTimes(1);

    // Tab 3: Forbidden
    fireEvent.click(screen.getByRole("tab", { name: /سجل دورة الحياة/ }));
    expect(screen.getByText("صلاحية محدودة")).toBeTruthy();
    expect(screen.getByText("ليس لديك صلاحية عرض هذا السجل الرقابي.")).toBeTruthy();
  });

  it("renders empty state when feed has zero records and access-denied when canView=false", () => {
    const { rerender } = render(
      <RouterTripleAudit
        assignments={{ items: [] }}
        conditionHistory={{ items: [] }}
        statusHistory={{ items: [] }}
      />
    );

    expect(screen.getByText("لا توجد سجلات عهدة سابقة لهذا الجهاز.")).toBeTruthy();

    rerender(
      <RouterTripleAudit
        canView={false}
        assignments={{ items: assignments }}
        conditionHistory={{ items: conditionHistory }}
        statusHistory={{ items: statusHistory }}
      />
    );

    expect(screen.getByText("صلاحية محدودة")).toBeTruthy();
    expect(screen.queryByRole("tab")).toBeNull();
  });

  it("supports RTL keyboard navigation (ArrowLeft, ArrowRight, Home, End) across tabs", () => {
    render(
      <RouterTripleAudit
        assignments={{ items: assignments }}
        conditionHistory={{ items: conditionHistory }}
        statusHistory={{ items: statusHistory }}
      />
    );

    const assignmentsTab = screen.getByRole("tab", { name: /سجل العهدة والتخصيصات/ });
    const conditionTab = screen.getByRole("tab", { name: /سجل الحالة الفيزيائية والموقع/ });
    const statusTab = screen.getByRole("tab", { name: /سجل دورة الحياة/ });

    assignmentsTab.focus();
    fireEvent.keyDown(assignmentsTab, { key: "ArrowLeft" });
    expect(conditionTab.getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(conditionTab);

    fireEvent.keyDown(conditionTab, { key: "ArrowLeft" });
    expect(statusTab.getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(statusTab);

    fireEvent.keyDown(statusTab, { key: "ArrowRight" });
    expect(conditionTab.getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(conditionTab);

    fireEvent.keyDown(conditionTab, { key: "End" });
    expect(statusTab.getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(statusTab);

    fireEvent.keyDown(statusTab, { key: "Home" });
    expect(assignmentsTab.getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(assignmentsTab);
  });
});
