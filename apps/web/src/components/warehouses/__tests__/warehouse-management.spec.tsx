// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { WarehouseManagement } from "../warehouse-management";
import type { WarehouseRow, WarehouseRouterRow } from "../types";

afterEach(cleanup);

describe("WarehouseManagement Coordinator Component", () => {
  const mockWarehouses: WarehouseRow[] = [
    {
      id: "wh-1",
      name: "مخزن الإسماعيلية",
      address: "شارع السكة الحديد، الإسماعيلية",
      latitude: 30.5965,
      longitude: 32.2715,
      geofenceRadiusMeters: 150,
      managerId: "mgr-1",
      managerName: "خالد سعيد",
      isActive: true,
    },
    {
      id: "wh-2",
      name: "مخزن السويس الميداني",
      address: "شارع الجيش، السويس",
      latitude: 29.9668,
      longitude: 32.5498,
      geofenceRadiusMeters: 180,
      managerId: null,
      managerName: null,
      isActive: false,
    },
  ];

  const mockRouters: WarehouseRouterRow[] = [
    {
      id: "rtr-1",
      serialNumber: "SN-100",
      model: "Model-X",
      status: "IN_STOCK",
      physicalCondition: "NEW",
    },
  ];

  describe("Fail-closed write capabilities", () => {
    it("defaults to fail-closed when capabilities prop is omitted", () => {
      render(<WarehouseManagement warehouses={mockWarehouses} />);

      expect(screen.queryByRole("button", { name: /إضافة مخزن جديد/ })).toBeNull();
      expect(screen.queryByRole("button", { name: /تعديل بيانات/ })).toBeNull();
      expect(screen.queryByRole("button", { name: /^تعطيل / })).toBeNull();
      expect(screen.getAllByRole("button", { name: /عرض تفاصيل/ })).toHaveLength(2);
    });

    it("respects fine-grained capability flags", () => {
      render(
        <WarehouseManagement
          warehouses={mockWarehouses}
          capabilities={{ create: false, edit: true, deactivate: false }}
        />
      );

      expect(screen.queryByRole("button", { name: /إضافة مخزن جديد/ })).toBeNull();
      expect(screen.getAllByRole("button", { name: /تعديل بيانات/ })).toHaveLength(2);
      expect(screen.queryByRole("button", { name: /^تعطيل / })).toBeNull();
    });
  });

  describe("Removal of misleading stats & unsupported filters", () => {
    it("does not render page-scoped stat cards or unsupported isActive filter", () => {
      render(<WarehouseManagement warehouses={mockWarehouses} total={50} />);

      expect(screen.queryByText("إجمالي المخازن المسجلة")).toBeNull();
      expect(screen.queryByText("المخازن النشطة")).toBeNull();
      expect(screen.queryByText("المخازن المعطلة")).toBeNull();
      expect(screen.queryByText("كافة الحالات")).toBeNull();
      expect(screen.getByText(`${(50).toLocaleString("ar-EG")} مخزن`)).toBeTruthy();
      expect(screen.getByLabelText("البحث في المخازن")).toBeTruthy();
    });
  });

  describe("Interactive Navigation, Mutations & Filtering", () => {
    it("navigates List -> Create -> Cancel & List -> Create -> Submit", async () => {
      const onCreate = vi.fn().mockResolvedValue(undefined);
      const onSelectWarehouse = vi.fn();

      render(
        <WarehouseManagement
          warehouses={mockWarehouses}
          capabilities={{ create: true, edit: true, deactivate: true }}
          onCreate={onCreate}
          onSelectWarehouse={onSelectWarehouse}
        />
      );

      fireEvent.click(screen.getByRole("button", { name: /إضافة مخزن جديد/ }));
      expect(onSelectWarehouse).toHaveBeenCalledWith(null);
      expect(screen.getByRole("heading", { name: "إضافة مخزن جديد" })).toBeTruthy();

      // Cancel returns to list
      fireEvent.click(screen.getByRole("button", { name: /إلغاء/ }));
      expect(screen.getByText("مخزن الإسماعيلية")).toBeTruthy();

      // Re-open create and submit valid form
      fireEvent.click(screen.getByRole("button", { name: /إضافة مخزن جديد/ }));
      fireEvent.change(screen.getByLabelText(/اسم المخزن/), { target: { value: "مخزن بورسعيد" } });
      fireEvent.change(screen.getByLabelText(/عنوان المخزن/), {
        target: { value: "شارع 23 يوليو" },
      });
      fireEvent.change(screen.getByLabelText(/خط العرض/), { target: { value: "31.2653" } });
      fireEvent.change(screen.getByLabelText(/خط الطول/), { target: { value: "32.3019" } });
      fireEvent.click(screen.getByRole("button", { name: /إضافة المخزن/ }));

      await waitFor(() => {
        expect(onCreate).toHaveBeenCalledWith({
          name: "مخزن بورسعيد",
          address: "شارع 23 يوليو",
          latitude: "31.2653",
          longitude: "32.3019",
          geofenceRadiusMeters: "150",
          managerId: "",
        });
      });

      // Returns to list after create resolves
      await waitFor(() => {
        expect(screen.getByText("مخزن الإسماعيلية")).toBeTruthy();
      });
    });

    it("navigates List -> Detail -> Back with forwarded router blockers & List -> Edit -> Submit", async () => {
      const onUpdate = vi.fn().mockResolvedValue(undefined);
      const onSelectWarehouse = vi.fn();

      render(
        <WarehouseManagement
          warehouses={mockWarehouses}
          capabilities={{ create: true, edit: true, deactivate: true }}
          selectedWarehouseRouters={mockRouters}
          totalRouters={1}
          onUpdate={onUpdate}
          onSelectWarehouse={onSelectWarehouse}
        />
      );

      // Detail flow
      fireEvent.click(screen.getByRole("button", { name: "عرض تفاصيل مخزن الإسماعيلية" }));
      expect(onSelectWarehouse).toHaveBeenCalledWith(mockWarehouses[0]);
      fireEvent.click(screen.getByRole("tab", { name: /أجهزة الراوتر بالمخزن \(1\)/ }));
      expect(screen.getByText("SN-100")).toBeTruthy();

      fireEvent.click(screen.getByRole("button", { name: /العودة إلى قائمة المخازن/ }));
      expect(onSelectWarehouse).toHaveBeenCalledWith(null);

      // Edit flow
      fireEvent.click(screen.getByRole("button", { name: "تعديل بيانات مخزن الإسماعيلية" }));
      expect(onSelectWarehouse).toHaveBeenCalledWith(mockWarehouses[0]);
      const nameInput = screen.getByLabelText(/اسم المخزن/) as HTMLInputElement;
      expect(nameInput.value).toBe("مخزن الإسماعيلية");
      fireEvent.change(nameInput, { target: { value: "مخزن الإسماعيلية المطور" } });
      fireEvent.click(screen.getByRole("button", { name: /حفظ التعديلات/ }));

      await waitFor(() => {
        expect(onUpdate).toHaveBeenCalledWith("wh-1", {
          name: "مخزن الإسماعيلية المطور",
          address: mockWarehouses[0].address,
          latitude: String(mockWarehouses[0].latitude),
          longitude: String(mockWarehouses[0].longitude),
          geofenceRadiusMeters: String(mockWarehouses[0].geofenceRadiusMeters),
          managerId: "mgr-1",
        });
      });
    });

    it("handles Deactivate dialog 409 error vs success", async () => {
      const onDeactivate = vi
        .fn()
        .mockRejectedValueOnce(new Error("يوجد مخزون نشط يمنع التعطيل"))
        .mockResolvedValueOnce(undefined);

      render(
        <WarehouseManagement
          warehouses={mockWarehouses}
          capabilities={{ create: true, edit: true, deactivate: true }}
          onDeactivate={onDeactivate}
        />
      );

      fireEvent.click(screen.getByRole("button", { name: "تعطيل مخزن الإسماعيلية" }));
      const dialog = screen.getByRole("dialog");

      // First attempt rejects with 409 error; dialog stays open
      fireEvent.click(within(dialog).getByRole("button", { name: /تأكيد التعطيل/ }));
      await waitFor(() => {
        expect(screen.getByTestId("deactivate-conflict-alert").textContent).toContain(
          "يوجد مخزون نشط يمنع التعطيل"
        );
      });
      expect(screen.getByRole("dialog")).toBeTruthy();

      // Second attempt succeeds and closes dialog
      fireEvent.click(within(dialog).getByRole("button", { name: /تأكيد التعطيل/ }));
      await waitFor(() => {
        expect(screen.queryByRole("dialog")).toBeNull();
      });
      expect(onDeactivate).toHaveBeenCalledTimes(2);
      expect(onDeactivate).toHaveBeenCalledWith("wh-1");
    });

    it("filters client-side when uncontrolled, and skips double-filtering when controlled", () => {
      const onFilterChange = vi.fn();
      const { rerender } = render(<WarehouseManagement warehouses={mockWarehouses} />);

      const searchInput = screen.getByLabelText("البحث في المخازن");
      fireEvent.change(searchInput, { target: { value: "السويس" } });

      expect(screen.queryByText("مخزن الإسماعيلية")).toBeNull();
      expect(screen.getByText("مخزن السويس الميداني")).toBeTruthy();
      expect(screen.getByText(`${(1).toLocaleString("ar-EG")} مخزن`)).toBeTruthy();

      // When controlled (filter + onFilterChange provided), container owns server filtering:
      // all passed `warehouses` stay visible even if `filter.search` does not match name/address
      rerender(
        <WarehouseManagement
          warehouses={mockWarehouses}
          filter={{ search: "كلمة لا تطابق محليا" }}
          onFilterChange={onFilterChange}
        />
      );

      expect(screen.getByText("مخزن الإسماعيلية")).toBeTruthy();
      expect(screen.getByText("مخزن السويس الميداني")).toBeTruthy();
      fireEvent.change(screen.getByLabelText("البحث في المخازن"), {
        target: { value: "القاهرة" },
      });
      expect(onFilterChange).toHaveBeenCalledWith({ search: "القاهرة" });
    });
  });
});
