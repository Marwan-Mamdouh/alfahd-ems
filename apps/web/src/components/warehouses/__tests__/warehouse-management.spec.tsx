import { describe, it, expect, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { WarehouseManagement } from "../warehouse-management";
import type { WarehouseRow, WarehouseRouterRow } from "../types";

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

  it("renders list view with top banner, search filter, and data table", () => {
    const html = renderToStaticMarkup(
      <WarehouseManagement
        warehouses={mockWarehouses}
        capabilities={{ create: true, edit: true, deactivate: true }}
        total={2}
        onCreate={vi.fn()}
        onUpdate={vi.fn()}
        onDeactivate={vi.fn()}
      />
    );

    expect(html).toContain("إدارة المستودعات ونقاط الإمداد");
    expect(html).toContain("البحث في المخازن");
    expect(html).toContain("إضافة مخزن جديد");
    expect(html).toContain("مخزن الإسماعيلية");
    expect(html).toContain("مخزن السويس الميداني");
    expect(html).toContain(`${(2).toLocaleString("ar-EG")} مخزن`);
  });

  describe("Fail-closed write capabilities (Review Finding B)", () => {
    it("defaults to fail-closed when capabilities prop is omitted (default-deny)", () => {
      const html = renderToStaticMarkup(
        <WarehouseManagement
          warehouses={mockWarehouses}
        />
      );

      // Add Warehouse button must not be rendered when capabilities are omitted
      expect(html).not.toContain("إضافة مخزن جديد");
      // Edit and deactivate buttons must not be rendered in the table
      expect(html).not.toContain("تعديل");
      expect(html).not.toContain("تعطيل");
      // Read-only view action remains accessible
      expect(html).toContain("عرض");
    });

    it("enables write actions only when explicit authorized capabilities are granted", () => {
      const html = renderToStaticMarkup(
        <WarehouseManagement
          warehouses={mockWarehouses}
          capabilities={{
            create: true,
            edit: true,
            deactivate: true,
          }}
        />
      );

      expect(html).toContain("إضافة مخزن جديد");
      expect(html).toContain("تعديل");
      expect(html).toContain("تعطيل");
    });

    it("respects fine-grained capability flags (e.g. edit=true, create=false, deactivate=false)", () => {
      const html = renderToStaticMarkup(
        <WarehouseManagement
          warehouses={mockWarehouses}
          capabilities={{
            create: false,
            edit: true,
            deactivate: false,
          }}
        />
      );

      expect(html).not.toContain("إضافة مخزن جديد");
      expect(html).toContain("تعديل");
      expect(html).not.toContain("تعطيل");
    });
  });

  describe("Removal of misleading statistics & unsupported filters (Review Findings C & D)", () => {
    it("does not render misleading unrequested page-scoped active/inactive stat cards", () => {
      const html = renderToStaticMarkup(
        <WarehouseManagement
          warehouses={mockWarehouses}
          total={50}
        />
      );

      // Review Finding C: Remove unrequested stat cards derived from page rows
      expect(html).not.toContain("إجمالي المخازن المسجلة");
      expect(html).not.toContain("المخازن النشطة");
      expect(html).not.toContain("المخازن المعطلة");
      // Authoritative total count from container is preserved in banner
      expect(html).toContain(`${(50).toLocaleString("ar-EG")} مخزن`);
    });

    it("does not render unsupported isActive status filter dropdown", () => {
      const html = renderToStaticMarkup(
        <WarehouseManagement
          warehouses={mockWarehouses}
        />
      );

      // Review Finding D: Only search is supported in wire contract; no isActive select
      expect(html).not.toContain("كافة الحالات");
      expect(html).not.toContain("تصفية حسب حالة المخزن");
      expect(html).toContain("البحث في المخازن");
    });
  });

  describe("Router support (Review Finding A)", () => {
    it("accepts and forwards router props to warehouse detail without errors", () => {
      const html = renderToStaticMarkup(
        <WarehouseManagement
          warehouses={mockWarehouses}
          selectedWarehouseRouters={mockRouters}
          totalRouters={1}
        />
      );

      expect(html).toContain("إدارة المستودعات ونقاط الإمداد");
    });
  });

  it("renders loading state cleanly when isLoading is true", () => {
    const html = renderToStaticMarkup(
      <WarehouseManagement
        warehouses={[]}
        isLoading={true}
      />
    );

    expect(html).toContain("animate-spin");
  });
});
