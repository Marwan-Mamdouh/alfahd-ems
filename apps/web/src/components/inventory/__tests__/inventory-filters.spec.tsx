// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { StockMovementType } from "@alfahd/types";
import { InventoryFilters } from "../inventory-filters";
import type { MovementFilter, SelectOption } from "../types";

afterEach(() => {
  cleanup();
});

const SUPPORTED_QUERY_KEYS = new Set([
  "warehouseId",
  "productId",
  "movementType",
  "technicianId",
]);

describe("InventoryFilters Component (QueryStockMovementsDto Alignment)", () => {
  const mockWarehouses: SelectOption[] = [
    { id: "wh-1", name: "مخزن القاهرة" },
    { id: "wh-2", name: "مخزن الإسكندرية" },
  ];

  const mockProducts: SelectOption[] = [
    { id: "prod-1", name: "كابل فايبر" },
    { id: "prod-2", name: "محول SFP" },
  ];

  const mockTechnicians: SelectOption[] = [
    { id: "tech-1", name: "أحمد محمود" },
    { id: "tech-2", name: "سعيد علي" },
  ];

  it("renders only supported QueryStockMovementsDto filters and no invented search input", () => {
    const { container } = render(
      <InventoryFilters
        filter={{}}
        warehouses={mockWarehouses}
        products={mockProducts}
        technicians={mockTechnicians}
        onFilterChange={vi.fn()}
      />
    );

    expect((container.firstChild as HTMLElement).getAttribute("dir")).toBe("rtl");
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(screen.getByLabelText("تصفية حسب المخزن")).toBeTruthy();
    expect(screen.getByLabelText("تصفية حسب الصنف")).toBeTruthy();
    expect(screen.getByLabelText("تصفية حسب نوع الحركة")).toBeTruthy();
    expect(screen.getByLabelText("تصفية حسب الفني")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "إعادة التعيين" })).toBeNull();
  });

  it("emits only supported QueryStockMovementsDto keys and never emits 'all' or 'search'", () => {
    const emitted: MovementFilter[] = [];
    let currentFilter: MovementFilter = {};

    const { rerender } = render(
      <InventoryFilters
        filter={currentFilter}
        warehouses={mockWarehouses}
        products={mockProducts}
        technicians={mockTechnicians}
        onFilterChange={(next) => {
          emitted.push(next);
          currentFilter = next;
        }}
      />
    );

    // 1. Select warehouseId
    fireEvent.change(screen.getByLabelText("تصفية حسب المخزن"), {
      target: { value: "wh-1" },
    });
    expect(emitted[0]).toEqual({ warehouseId: "wh-1" });

    rerender(
      <InventoryFilters
        filter={currentFilter}
        warehouses={mockWarehouses}
        products={mockProducts}
        technicians={mockTechnicians}
        onFilterChange={(next) => {
          emitted.push(next);
          currentFilter = next;
        }}
      />
    );

    // 2. Select productId
    fireEvent.change(screen.getByLabelText("تصفية حسب الصنف"), {
      target: { value: "prod-2" },
    });
    expect(emitted[1]).toEqual({ warehouseId: "wh-1", productId: "prod-2" });

    rerender(
      <InventoryFilters
        filter={currentFilter}
        warehouses={mockWarehouses}
        products={mockProducts}
        technicians={mockTechnicians}
        onFilterChange={(next) => {
          emitted.push(next);
          currentFilter = next;
        }}
      />
    );

    // 3. Select movementType
    fireEvent.change(screen.getByLabelText("تصفية حسب نوع الحركة"), {
      target: { value: StockMovementType.OUTBOUND_TECHNICIAN },
    });
    expect(emitted[2]).toEqual({
      warehouseId: "wh-1",
      productId: "prod-2",
      movementType: "OUTBOUND_TECHNICIAN",
    });

    rerender(
      <InventoryFilters
        filter={currentFilter}
        warehouses={mockWarehouses}
        products={mockProducts}
        technicians={mockTechnicians}
        onFilterChange={(next) => {
          emitted.push(next);
          currentFilter = next;
        }}
      />
    );

    // 4. Select technicianId
    fireEvent.change(screen.getByLabelText("تصفية حسب الفني"), {
      target: { value: "tech-1" },
    });
    expect(emitted[3]).toEqual({
      warehouseId: "wh-1",
      productId: "prod-2",
      movementType: "OUTBOUND_TECHNICIAN",
      technicianId: "tech-1",
    });

    rerender(
      <InventoryFilters
        filter={currentFilter}
        warehouses={mockWarehouses}
        products={mockProducts}
        technicians={mockTechnicians}
        onFilterChange={(next) => {
          emitted.push(next);
          currentFilter = next;
        }}
      />
    );

    // 5. Select ALL ("") for movementType — must omit movementType, never emit "all"
    fireEvent.change(screen.getByLabelText("تصفية حسب نوع الحركة"), {
      target: { value: "" },
    });
    expect(emitted[4]).toEqual({
      warehouseId: "wh-1",
      productId: "prod-2",
      technicianId: "tech-1",
    });
    expect("movementType" in emitted[4]).toBe(false);

    // Verify every emitted payload contains strictly supported keys and no invented values
    for (const payload of emitted) {
      for (const key of Object.keys(payload)) {
        expect(SUPPORTED_QUERY_KEYS.has(key)).toBe(true);
      }
      expect("search" in payload).toBe(false);
      expect(Object.values(payload)).not.toContain("all");
    }
  });

  it("resets all filters cleanly to {} or delegates to onReset", () => {
    const onFilterChange = vi.fn();
    const activeFilter: MovementFilter = {
      warehouseId: "wh-1",
      productId: "prod-1",
      movementType: "INBOUND_SUPPLIER",
      technicianId: "tech-1",
    };

    const { rerender } = render(
      <InventoryFilters
        filter={activeFilter}
        warehouses={mockWarehouses}
        products={mockProducts}
        technicians={mockTechnicians}
        onFilterChange={onFilterChange}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "إعادة التعيين" }));
    expect(onFilterChange).toHaveBeenCalledWith({});

    const onReset = vi.fn();
    rerender(
      <InventoryFilters
        filter={activeFilter}
        warehouses={mockWarehouses}
        products={mockProducts}
        technicians={mockTechnicians}
        onFilterChange={onFilterChange}
        onReset={onReset}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "إعادة التعيين" }));
    expect(onReset).toHaveBeenCalledTimes(1);
  });
});
