// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { RouterDetail } from "../router-detail";
import type { RouterRow } from "../types";

afterEach(() => {
  cleanup();
});

const FULL_TECH_ID = "tech-aaaa1111-bbbb-4ccc-8ddd-eeeeeeeeeeee";

describe("RouterDetail Component (Presentational Props, Capabilities & Dimensions)", () => {
  const baseRouter: RouterRow = {
    id: "router-1",
    serialNumber: "SN-EGY-2026-9999",
    productId: "p-1",
    productName: "Huawei EchoLife EG8145V5",
    productSku: "HUA-EG8145V5",
    productModel: "EG8145V5",
    status: "AVAILABLE",
    physicalCondition: "SERVICEABLE",
    warehouseId: "wh-1",
    warehouseName: "المخزن الرئيسي",
    externalLocation: null,
    currentHolderType: "WAREHOUSE",
    currentHolderId: "wh-1",
    currentHolderName: "المخزن الرئيسي",
    notes: "فحص أولي مكتمل",
    createdAt: "2026-02-01T12:00:00Z",
  };

  it("renders four independent dimensions and supplied triple-audit records with zero network hooks", () => {
    const onAssign = vi.fn();
    const onTransition = vi.fn();
    const onUpdateCondition = vi.fn();

    const { container } = render(
      <RouterDetail
        router={baseRouter}
        capabilities={{
          create: true,
          assign: true,
          transition: true,
          condition: true,
          export: false,
          history: true,
        }}
        assignments={{
          items: [
            {
              id: "asgn-1",
              routerId: "router-1",
              holderType: "WAREHOUSE",
              warehouseId: "wh-1",
              warehouseName: "المخزن الرئيسي",
              technicianId: null,
              assignedBy: "admin-full-identifier-001",
              assignedAt: "2026-02-01T12:00:00Z",
              releasedAt: null,
              notes: "توريد مبدئي",
            },
          ],
        }}
        conditionHistory={{ items: [] }}
        statusHistory={{ items: [] }}
        onBack={vi.fn()}
        onAssign={onAssign}
        onTransition={onTransition}
        onUpdateCondition={onUpdateCondition}
      />
    );

    expect((container.firstChild as HTMLElement).getAttribute("dir")).toBe("rtl");
    expect(screen.getByText("SN-EGY-2026-9999")).toBeTruthy();
    expect(screen.getByText("1. دورة الحياة (Lifecycle)")).toBeTruthy();
    expect(screen.getByText("2. الحالة الفيزيائية (Condition)")).toBeTruthy();
    expect(screen.getByText("3. الموقع الفيزيائي (Location)")).toBeTruthy();
    expect(screen.getByText("4. العهدة الحالية (Custody)")).toBeTruthy();

    // Supplied audit row renders inside RouterTripleAudit
    expect(screen.getByText("توريد مبدئي")).toBeTruthy();
    expect(screen.getByText("admin-full-identifier-001")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "صرف وتخصيص للفني" }));
    fireEvent.click(screen.getByRole("button", { name: "تغيير حالة الدورة" }));
    fireEvent.click(screen.getByRole("button", { name: "تعديل الحالة والموقع" }));
    expect(onAssign).toHaveBeenCalledTimes(1);
    expect(onTransition).toHaveBeenCalledTimes(1);
    expect(onUpdateCondition).toHaveBeenCalledTimes(1);
  });

  it("denies write actions and audit history by default when capabilities prop is omitted", () => {
    render(
      <RouterDetail
        router={baseRouter}
        onAssign={vi.fn()}
        onTransition={vi.fn()}
        onUpdateCondition={vi.fn()}
      />
    );

    expect(screen.queryByRole("button", { name: "صرف وتخصيص للفني" })).toBeNull();
    expect(screen.queryByRole("button", { name: "تغيير حالة الدورة" })).toBeNull();
    expect(screen.queryByRole("button", { name: "تعديل الحالة والموقع" })).toBeNull();
    expect(screen.queryByRole("tab")).toBeNull();
    expect(screen.getByText("صلاحية محدودة")).toBeTruthy();
  });

  it("resets active audit tab when switching between routers (no stale audit tab state)", () => {
    const { rerender } = render(
      <RouterDetail
        router={baseRouter}
        capabilities={{ history: true }}
        statusHistory={{
          items: [
            {
              id: "sh-1",
              routerId: "router-1",
              fromStatus: "AVAILABLE",
              toStatus: "DAMAGED",
              reason: "عطل سابق",
              changedBy: "admin-1",
              createdAt: "2026-02-02T10:00:00Z",
            },
          ],
        }}
      />
    );

    fireEvent.click(screen.getByRole("tab", { name: /سجل دورة الحياة/ }));
    expect(screen.getByText("عطل سابق")).toBeTruthy();

    rerender(
      <RouterDetail
        router={{ ...baseRouter, id: "router-2", serialNumber: "SN-NEW-2" }}
        capabilities={{ history: true }}
        assignments={{ items: [] }}
        statusHistory={{ items: [] }}
      />
    );

    const assignmentsTab = screen.getByRole("tab", { name: /سجل العهدة والتخصيصات/ });
    expect(assignmentsTab.getAttribute("aria-selected")).toBe("true");
    expect(screen.queryByText("عطل سابق")).toBeNull();
  });

  it("hides assignment on AVAILABLE+DAMAGED and non-warehouse routers with explicit reasons", () => {
    const { rerender } = render(
      <RouterDetail
        router={{ ...baseRouter, status: "AVAILABLE", physicalCondition: "DAMAGED" }}
        capabilities={{ assign: true, transition: true, condition: true }}
        onAssign={vi.fn()}
      />
    );

    expect(screen.getByText("الجهاز غير مؤهل للصرف الميداني")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "صرف وتخصيص للفني" })).toBeNull();

    rerender(
      <RouterDetail
        router={{
          ...baseRouter,
          status: "AVAILABLE",
          warehouseId: null,
          warehouseName: null,
          externalLocation: "مقر الإصلاح",
        }}
        capabilities={{ assign: true, transition: true, condition: true }}
        onAssign={vi.fn()}
      />
    );

    expect(
      screen.getByText("الجهاز غير مرتبط بمخزن معتمد حالياً. يلزم تحديد موقع مخزني صالح قبل الصرف.")
    ).toBeTruthy();
    expect(screen.getByText("موقع خارجي: مقر الإصلاح")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "صرف وتخصيص للفني" })).toBeNull();
  });

  it("blocks all lifecycle/condition/assignment actions on terminal states (LOST / DECOMMISSIONED)", () => {
    const { rerender } = render(
      <RouterDetail
        router={{ ...baseRouter, status: "LOST", currentHolderType: null, currentHolderId: null }}
        capabilities={{ assign: true, transition: true, condition: true }}
        onAssign={vi.fn()}
        onTransition={vi.fn()}
        onUpdateCondition={vi.fn()}
      />
    );

    expect(screen.getByText("حالة نهائية غير قابلة للتغيير")).toBeTruthy();
    expect(screen.getByText("بدون عهدة")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "صرف وتخصيص للفني" })).toBeNull();
    expect(screen.queryByRole("button", { name: "تغيير حالة الدورة" })).toBeNull();
    expect(screen.queryByRole("button", { name: "تعديل الحالة والموقع" })).toBeNull();

    rerender(
      <RouterDetail
        router={{ ...baseRouter, status: "DECOMMISSIONED" }}
        capabilities={{ assign: true, transition: true, condition: true }}
        onTransition={vi.fn()}
      />
    );
    expect(screen.getByText("حالة نهائية غير قابلة للتغيير")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "تغيير حالة الدورة" })).toBeNull();
  });

  it("displays full technician ID when currentHolderName is absent without truncation", () => {
    render(
      <RouterDetail
        router={{
          ...baseRouter,
          status: "ASSIGNED_TO_TECHNICIAN",
          warehouseId: null,
          warehouseName: null,
          currentHolderType: "TECHNICIAN",
          currentHolderId: FULL_TECH_ID,
          currentHolderName: null,
        }}
      />
    );

    expect(screen.getByText(`فني (${FULL_TECH_ID})`)).toBeTruthy();
  });
});
