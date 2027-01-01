// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { WarehouseDetail } from "../warehouse-detail";
import type {
  WarehouseRow,
  WarehouseStockRow,
  WarehouseStaffRow,
  WarehouseMovementRow,
  WarehouseRouterRow,
} from "../types";

afterEach(cleanup);

describe("WarehouseDetail Component (Routers, Permissions, Tabs & Display)", () => {
  const mockWarehouse: WarehouseRow = {
    id: "wh-mansoura-1",
    name: "مخزن المنصورة المركزي",
    address: "شارع المشاية، المنصورة، الدقهلية",
    latitude: 31.0409,
    longitude: 31.3785,
    geofenceRadiusMeters: 175,
    managerId: "mgr-mansoura",
    managerName: "طارق سليم",
    isActive: true,
  };

  const mockStock: WarehouseStockRow[] = [
    {
      id: "stock-1",
      itemName: "راوتر فايبر HG8245H5",
      model: "HG8245H5",
      category: "راوترات",
      quantity: 42,
      lowStockThreshold: 10,
    },
    {
      id: "stock-2",
      itemName: "سلك فايبر 50 متر",
      model: "FBR-50M",
      category: "مستلزمات",
      quantity: 2,
      lowStockThreshold: 5,
    },
  ];

  const mockStaff: WarehouseStaffRow[] = [
    {
      id: "emp-1",
      name: "أحمد عبد الله",
      role: "ADMIN",
      status: "نشط",
      isEligible: true,
    },
    {
      id: "emp-2",
      name: "حسام حسن",
      role: "TECHNICIAN",
      status: "نشط",
      isEligible: true,
    },
  ];

  const mockMovements: WarehouseMovementRow[] = [
    {
      id: "mov-1",
      itemName: "راوتر فايبر HG8245H5",
      type: "INBOUND_SUPPLIER",
      quantity: 50,
      createdAt: "2026-03-01T10:00:00.000Z",
      performedBy: "أمين المخزن",
    },
  ];

  const mockRouters: WarehouseRouterRow[] = [
    {
      id: "rtr-1",
      serialNumber: "SN-HW-998811",
      model: "Huawei EchoLife EG8145V5",
      status: "IN_STOCK",
      physicalCondition: "NEW",
      blockerReason: "راوتر بعهدة المخزن (مانع تشغيلي لتعطيل المخزن)",
    },
    {
      id: "rtr-2",
      serialNumber: "SN-ZT-554422",
      model: "ZTE F670L",
      status: "RETURNED",
      physicalCondition: "SERVICEABLE",
      blockerReason: null,
    },
  ];

  it("renders real warehouse coordinates, geofence, manager, low-stock banner, and back navigation", () => {
    const onBack = vi.fn();
    render(<WarehouseDetail warehouse={mockWarehouse} stock={mockStock} onBack={onBack} />);

    expect(screen.getByText("مخزن المنصورة المركزي")).toBeTruthy();
    expect(screen.getByText("شارع المشاية، المنصورة، الدقهلية")).toBeTruthy();
    expect(screen.getByText("31.040900")).toBeTruthy();
    expect(screen.getByText("31.378500")).toBeTruthy();
    expect(screen.getByText("175 متر")).toBeTruthy();
    expect(screen.getByText("طارق سليم")).toBeTruthy();
    expect(screen.getByText("تنبيه انخفاض المخزون")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /العودة إلى قائمة المخازن/ }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it("handles unassigned manager truthfully without inventing data", () => {
    render(
      <WarehouseDetail
        warehouse={{ ...mockWarehouse, managerId: null, managerName: null }}
        onBack={vi.fn()}
      />
    );

    expect(screen.getByText("بدون مدير مخزن حاليًا")).toBeTruthy();
  });

  it("switches tabs on click and via RTL keyboard navigation (ArrowLeft/ArrowRight/Home/End)", () => {
    render(
      <WarehouseDetail
        warehouse={mockWarehouse}
        stock={mockStock}
        staff={mockStaff}
        movements={mockMovements}
        routers={mockRouters}
        onBack={vi.fn()}
      />
    );

    const stockTab = screen.getByRole("tab", { name: /الأصناف والمخزون/ });
    const staffTab = screen.getByRole("tab", { name: /الموظفون التابعون/ });
    const movementsTab = screen.getByRole("tab", { name: /حركات المخزون/ });
    const routersTab = screen.getByRole("tab", { name: /أجهزة الراوتر بالمخزن/ });

    // Initial state: stock tab selected and visible
    expect(stockTab.getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("tabpanel").id).toBe("warehouse-panel-stock");

    // RTL ArrowLeft moves forward: stock -> staff -> movements -> routers -> wraps to stock
    stockTab.focus();
    fireEvent.keyDown(stockTab, { key: "ArrowLeft" });
    expect(staffTab.getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(staffTab);
    expect(screen.getByRole("tabpanel").id).toBe("warehouse-panel-staff");
    expect(screen.getByText("أحمد عبد الله")).toBeTruthy();

    fireEvent.keyDown(staffTab, { key: "ArrowLeft" });
    expect(movementsTab.getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(movementsTab);
    expect(screen.getByRole("tabpanel").id).toBe("warehouse-panel-movements");

    fireEvent.keyDown(movementsTab, { key: "End" });
    expect(routersTab.getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(routersTab);
    expect(screen.getByRole("tabpanel").id).toBe("warehouse-panel-routers");

    // ArrowRight moves backward: routers -> movements
    fireEvent.keyDown(routersTab, { key: "ArrowRight" });
    expect(movementsTab.getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(movementsTab);

    // Home jumps to first tab (stock)
    fireEvent.keyDown(movementsTab, { key: "Home" });
    expect(stockTab.getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(stockTab);

    // Clicking tab also switches
    fireEvent.click(routersTab);
    expect(routersTab.getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("tabpanel").id).toBe("warehouse-panel-routers");
  });

  it("does not fabricate (0) counts on tabs when forbidden, loading, or errored", () => {
    render(
      <WarehouseDetail
        warehouse={mockWarehouse}
        isLoadingStock={true}
        isStaffForbidden={true}
        movementsError={new Error("فشل تحميل الحركات")}
        isRoutersForbidden={true}
        totalRouters={0}
        onBack={vi.fn()}
      />
    );

    const tablist = screen.getByRole("tablist");
    expect(tablist.textContent).not.toContain("(0)");
    expect(screen.getByRole("tab", { name: "الأصناف والمخزون" }).textContent).toBe(
      "الأصناف والمخزون"
    );
    expect(screen.getByRole("tab", { name: "الموظفون التابعون" }).textContent).toBe(
      "الموظفون التابعون"
    );
    expect(screen.getByRole("tab", { name: "حركات المخزون" }).textContent).toBe("حركات المخزون");
    expect(screen.getByRole("tab", { name: "أجهزة الراوتر بالمخزن" }).textContent).toBe(
      "أجهزة الراوتر بالمخزن"
    );
  });

  describe("Warehouse Routers & Blockers Section", () => {
    it("renders loading, forbidden, error+retry, unavailable, empty, and populated blocker states", () => {
      const onRetryRouters = vi.fn();
      const { rerender } = render(
        <WarehouseDetail warehouse={mockWarehouse} isLoadingRouters={true} onBack={vi.fn()} />
      );

      fireEvent.click(screen.getByRole("tab", { name: /أجهزة الراوتر بالمخزن/ }));
      expect(screen.getByText("جاري تحميل بيانات أجهزة الراوتر بالمخزن...")).toBeTruthy();

      // Forbidden state
      rerender(
        <WarehouseDetail warehouse={mockWarehouse} isRoutersForbidden={true} onBack={vi.fn()} />
      );
      expect(
        screen.getByText("عرض أجهزة الراوتر بالمخزن مخصص للمستخدمين المصرح لهم فقط.")
      ).toBeTruthy();

      // Error + Retry click
      rerender(
        <WarehouseDetail
          warehouse={mockWarehouse}
          routersError="تعذر جلب الراوترات"
          onRetryRouters={onRetryRouters}
          onBack={vi.fn()}
        />
      );
      const alert = screen.getByRole("alert");
      expect(alert.textContent).toContain("تعذر جلب الراوترات");
      fireEvent.click(within(alert).getByRole("button", { name: "إعادة المحاولة" }));
      expect(onRetryRouters).toHaveBeenCalledTimes(1);

      // Unavailable state when routers omitted
      rerender(<WarehouseDetail warehouse={mockWarehouse} onBack={vi.fn()} />);
      expect(screen.getByText("بيانات أجهزة الراوتر غير متاحة حاليًا لهذا المخزن.")).toBeTruthy();
      expect(screen.getByRole("tab", { name: "أجهزة الراوتر بالمخزن" }).textContent).not.toContain(
        "(0)"
      );

      // Empty array state
      rerender(<WarehouseDetail warehouse={mockWarehouse} routers={[]} onBack={vi.fn()} />);
      expect(screen.getByText("لا توجد أجهزة راوتر مسجلة في هذا المخزن حاليًا.")).toBeTruthy();
      expect(screen.getByRole("tab", { name: /أجهزة الراوتر بالمخزن \(0\)/ })).toBeTruthy();

      // Populated blocker table with authoritative totalRouters count
      rerender(
        <WarehouseDetail
          warehouse={mockWarehouse}
          routers={mockRouters}
          totalRouters={14}
          onBack={vi.fn()}
        />
      );
      expect(screen.getByRole("tab", { name: /أجهزة الراوتر بالمخزن \(14\)/ })).toBeTruthy();
      expect(screen.getByRole("status").textContent).toContain("يوجد 14 جهاز راوتر");
      expect(screen.getByText("SN-HW-998811")).toBeTruthy();
      expect(screen.getByText("Huawei EchoLife EG8145V5")).toBeTruthy();
      expect(screen.getByText("SN-ZT-554422")).toBeTruthy();
    });
  });

  describe("Fail-closed write capabilities", () => {
    it("hides Edit/Deactivate by default, shows when granted, and hides Deactivate when inactive", () => {
      const onEdit = vi.fn();
      const onDeactivate = vi.fn();

      const { rerender } = render(
        <WarehouseDetail
          warehouse={mockWarehouse}
          onBack={vi.fn()}
          onEdit={onEdit}
          onDeactivate={onDeactivate}
        />
      );

      expect(screen.queryByRole("button", { name: /تعديل/ })).toBeNull();
      expect(screen.queryByRole("button", { name: /تعطيل/ })).toBeNull();

      rerender(
        <WarehouseDetail
          warehouse={mockWarehouse}
          capabilities={{ create: false, edit: true, deactivate: true }}
          onBack={vi.fn()}
          onEdit={onEdit}
          onDeactivate={onDeactivate}
        />
      );

      fireEvent.click(screen.getByRole("button", { name: /تعديل/ }));
      fireEvent.click(screen.getByRole("button", { name: /تعطيل/ }));
      expect(onEdit).toHaveBeenCalledWith(mockWarehouse);
      expect(onDeactivate).toHaveBeenCalledWith(mockWarehouse);

      // Inactive warehouse hides Deactivate button even when capability is true
      rerender(
        <WarehouseDetail
          warehouse={{ ...mockWarehouse, isActive: false }}
          capabilities={{ create: false, edit: true, deactivate: true }}
          onBack={vi.fn()}
          onEdit={onEdit}
          onDeactivate={onDeactivate}
        />
      );
      expect(screen.getByRole("button", { name: /تعديل/ })).toBeTruthy();
      expect(screen.queryByRole("button", { name: /تعطيل/ })).toBeNull();
    });
  });

  describe("Truthful tab counts & null/unknown lookup rendering", () => {
    it("omits counts when stock/staff/movements are omitted, and uses authoritative total props when supplied", () => {
      const { rerender } = render(<WarehouseDetail warehouse={mockWarehouse} onBack={vi.fn()} />);

      const tablist = screen.getByRole("tablist");
      expect(tablist.textContent).not.toContain("(0)");
      expect(screen.getByRole("tab", { name: "الأصناف والمخزون" }).textContent).toBe(
        "الأصناف والمخزون"
      );
      expect(screen.getByRole("tab", { name: "الموظفون التابعون" }).textContent).toBe(
        "الموظفون التابعون"
      );
      expect(screen.getByRole("tab", { name: "حركات المخزون" }).textContent).toBe("حركات المخزون");

      rerender(
        <WarehouseDetail
          warehouse={mockWarehouse}
          stock={mockStock}
          staff={mockStaff}
          movements={mockMovements}
          totalStock={25}
          totalStaff={8}
          totalMovements={120}
          onBack={vi.fn()}
        />
      );

      expect(screen.getByRole("tab", { name: /الأصناف والمخزون \(25\)/ })).toBeTruthy();
      expect(screen.getByRole("tab", { name: /الموظفون التابعون \(8\)/ })).toBeTruthy();
      expect(screen.getByRole("tab", { name: /حركات المخزون \(120\)/ })).toBeTruthy();
    });

    it("renders unknown staff eligibility as غير محدد and unresolved movement actors as الاسم غير متاح", () => {
      render(
        <WarehouseDetail
          warehouse={mockWarehouse}
          staff={[
            {
              id: "emp-unknown",
              name: "موظف بدون حالة",
              role: "WAREHOUSE_STAFF",
            },
          ]}
          movements={[
            {
              id: "mov-null-actor",
              itemName: "راوتر فايبر HG8245H5",
              type: "INBOUND",
              quantity: 5,
              createdAt: "2026-03-01T10:00:00.000Z",
              performedBy: null,
            },
          ]}
          onBack={vi.fn()}
        />
      );

      fireEvent.click(screen.getByRole("tab", { name: /الموظفون التابعون/ }));
      expect(screen.getByText("غير محدد")).toBeTruthy();
      expect(screen.queryByText("مؤهل")).toBeNull();

      fireEvent.click(screen.getByRole("tab", { name: /حركات المخزون/ }));
      expect(screen.getByText("الاسم غير متاح")).toBeTruthy();
    });
  });
});
