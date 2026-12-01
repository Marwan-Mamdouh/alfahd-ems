// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { InventoryItemsTable } from "../inventory-items-table";
import type { InventoryItemRow } from "../types";

afterEach(() => {
  cleanup();
});

describe("InventoryItemsTable Component (Low-Stock, Reactivation, Capabilities & Pagination)", () => {
  const activeNormalProduct: InventoryItemRow = {
    id: "prod-1",
    name: "Fiber Router AX1800",
    sku: "RTR-AX1800",
    model: "AX1800-V2",
    category: "راوترات",
    description: "Gigabit Wi-Fi 6 Router",
    lowStockThreshold: 10,
    totalStock: 50,
    isLowStock: false,
    isSerialized: true,
    isActive: true,
  };

  const activeLowStockProduct: InventoryItemRow = {
    id: "prod-3",
    name: "Patch Cord CAT6",
    sku: "CAB-CAT6",
    model: "C6-5M",
    category: "كابلات",
    description: null,
    lowStockThreshold: 15,
    totalStock: 4,
    isLowStock: true,
    isSerialized: false,
    isActive: true,
  };

  const unavailableProduct: InventoryItemRow = {
    id: "prod-4",
    name: "SFP Module 1G",
    sku: "SFP-1G",
    model: "SFP-LX",
    category: "محولات",
    description: null,
    lowStockThreshold: 20,
    // Low totalStock locally, but authoritative isLowStock is unavailable (undefined)
    totalStock: 3,
    isLowStock: undefined,
    isSerialized: false,
    isActive: true,
  };

  const inactiveProduct: InventoryItemRow = {
    id: "prod-2",
    name: "Drop Cable 50m",
    sku: "CAB-50M",
    model: "LC-50",
    category: "كابلات",
    description: "Fiber patch cord",
    lowStockThreshold: 5,
    totalStock: 0,
    isLowStock: true,
    isSerialized: false,
    isActive: false,
  };

  it("renders authoritative low-stock badge only when item.isLowStock === true", () => {
    render(
      <InventoryItemsTable
        items={[activeNormalProduct, activeLowStockProduct, unavailableProduct]}
      />
    );

    // Only activeLowStockProduct has isLowStock === true
    const lowStockBadges = screen.getAllByText("مخزون منخفض");
    expect(lowStockBadges).toHaveLength(1);

    // Responsive hideOnMobile classes applied on stock & description cells
    const stockHeader = screen.getByRole("columnheader", { name: "المخزون والحد الأدنى" });
    expect(stockHeader.className).toContain("hidden");
    expect(stockHeader.className).toContain("md:table-cell");
  });

  it("displays unavailable totalStock honestly when totalStock is undefined", () => {
    render(
      <InventoryItemsTable
        items={[{ ...unavailableProduct, totalStock: undefined }]}
      />
    );

    expect(screen.getByText("الإجمالي: غير متوفر")).toBeTruthy();
    expect(screen.queryByText("مخزون منخفض")).toBeNull();
  });

  it("gates Edit, Deactivate, and Reactivate buttons by capabilities and row state", async () => {
    const onItemClick = vi.fn();
    const onEdit = vi.fn();
    const onDeactivate = vi.fn();
    const onReactivate = vi.fn().mockResolvedValue(undefined);

    render(
      <InventoryItemsTable
        items={[activeNormalProduct, inactiveProduct]}
        capabilities={{ create: false, edit: true, deactivate: true, reactivate: true }}
        onItemClick={onItemClick}
        onEdit={onEdit}
        onDeactivate={onDeactivate}
        onReactivate={onReactivate}
      />
    );

    // Deactivate only for active item
    expect(screen.getByLabelText("تعطيل صنف Fiber Router AX1800")).toBeTruthy();
    expect(screen.queryByLabelText("تعطيل صنف Drop Cable 50m")).toBeNull();

    // Reactivate only for inactive item
    expect(screen.queryByLabelText("إعادة تفعيل صنف Fiber Router AX1800")).toBeNull();
    const reactivateBtn = screen.getByLabelText("إعادة تفعيل صنف Drop Cable 50m");
    fireEvent.click(reactivateBtn);

    await waitFor(() => {
      expect(onReactivate).toHaveBeenCalledWith(inactiveProduct);
    });
    // Row click must not fire when action button is clicked
    expect(onItemClick).not.toHaveBeenCalled();

    // Never renders hard delete text
    expect(screen.queryByText(/حذف/)).toBeNull();
  });

  it("prevents duplicate reactivation and displays error alert on failure", async () => {
    let rejectFn!: (err: Error) => void;
    const onReactivate = vi.fn(
      () =>
        new Promise<void>((_res, rej) => {
          rejectFn = rej;
        })
    );

    render(
      <InventoryItemsTable
        items={[inactiveProduct]}
        capabilities={{ create: false, edit: false, deactivate: false, reactivate: true }}
        onReactivate={onReactivate}
      />
    );

    const btn = screen.getByLabelText("إعادة تفعيل صنف Drop Cable 50m") as HTMLButtonElement;
    fireEvent.click(btn);
    fireEvent.click(btn);

    expect(onReactivate).toHaveBeenCalledTimes(1);
    expect(btn.disabled).toBe(true);

    rejectFn(new Error("فشل إعادة تفعيل الصنف"));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toBeTruthy();
    });
    expect(screen.getByText("فشل إعادة تفعيل الصنف")).toBeTruthy();
  });

  it("supports interactive pagination navigation and retry on error", () => {
    const onPageChange = vi.fn();
    const onRetry = vi.fn();

    const { rerender } = render(
      <InventoryItemsTable
        items={[activeNormalProduct]}
        page={2}
        pageSize={10}
        total={30}
        onPageChange={onPageChange}
      />
    );

    expect(screen.getByText("صفحة 2 من 3 (إجمالي 30 صنف)")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "السابق" }));
    fireEvent.click(screen.getByRole("button", { name: "التالي" }));
    expect(onPageChange).toHaveBeenNthCalledWith(1, 1);
    expect(onPageChange).toHaveBeenNthCalledWith(2, 3);

    rerender(
      <InventoryItemsTable
        items={[]}
        error="فشل استرجاع كتالوج الأصناف"
        onRetry={onRetry}
      />
    );

    expect(screen.getByText("فشل استرجاع كتالوج الأصناف")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "إعادة المحاولة" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
