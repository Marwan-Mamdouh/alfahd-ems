// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ProductDetail } from "../product-detail";
import type { ProductRow, InventoryStockRow, InventoryMovementRow } from "../types";

afterEach(() => {
  cleanup();
});

describe("ProductDetail Component (Authoritative Totals, Capabilities, Navigation & Reactivation)", () => {
  const baseNonSerialized: ProductRow = {
    id: "prod-2",
    name: "Patch Cord Fiber 3m",
    sku: "CAB-FC-3M",
    model: "FC-3M",
    category: "كابلات",
    description: "Fiber patch cord 3 meters",
    lowStockThreshold: 20,
    isSerialized: false,
    isActive: true,
    totalStock: 150,
    isLowStock: false,
  };

  const mockSerializedProduct: ProductRow = {
    id: "prod-1",
    name: "Huawei HG8245H5 Optical Terminal",
    sku: "HUA-HG8245H5",
    model: "HG8245H5",
    category: "أجهزة راوتر",
    description: "GPON Terminal",
    lowStockThreshold: 10,
    isSerialized: true,
    isActive: true,
    totalStock: 12,
    isLowStock: false,
  };

  // Partial-page stock sum is 5 (below threshold 20), differing from global totalStock=150
  const lowPageStocks: InventoryStockRow[] = [
    {
      id: "stock-1",
      itemId: "prod-2",
      itemName: "Patch Cord Fiber 3m",
      model: "FC-3M",
      category: "كابلات",
      warehouseId: "wh-1",
      warehouseName: "المخزن الرئيسي",
      quantity: 5,
      lowStockThreshold: 20,
    },
  ];

  // Partial-page stock sum is 50 (above threshold 20), differing from global totalStock=8 & isLowStock=true
  const highPageStocks: InventoryStockRow[] = [
    {
      id: "stock-2",
      itemId: "prod-2",
      itemName: "Patch Cord Fiber 3m",
      model: "FC-3M",
      category: "كابلات",
      warehouseId: "wh-2",
      warehouseName: "مخزن الجيزة",
      quantity: 50,
      lowStockThreshold: 20,
    },
  ];

  const mockMovements: InventoryMovementRow[] = [
    {
      id: "mov-1",
      itemId: "prod-2",
      itemName: "Patch Cord Fiber 3m",
      warehouseId: "wh-1",
      warehouseName: "المخزن الرئيسي",
      type: "INBOUND_SUPPLIER",
      quantity: 100,
      performedBy: "أمين المخزن",
      createdAt: "2026-03-01T10:00:00Z",
      notes: "توريد شحنة جديدة",
    },
  ];

  it("uses authoritative product.totalStock and product.isLowStock even when page stock sum is low", () => {
    const { container } = render(
      <ProductDetail
        product={baseNonSerialized}
        stocks={lowPageStocks}
        movements={mockMovements}
        onBack={vi.fn()}
      />
    );

    expect((container.firstChild as HTMLElement).getAttribute("dir")).toBe("rtl");
    expect(screen.getByText(`${(150).toLocaleString("ar-EG")} وحدة`)).toBeTruthy();
    expect(screen.getByText("متوفر بكمية كافية")).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
    // Preserves per-warehouse row as supplied
    expect(screen.getByText("المخزن الرئيسي")).toBeTruthy();
  });

  it("renders authoritative low-stock alert when product.isLowStock=true even if page stock sum is high", () => {
    render(
      <ProductDetail
        product={{ ...baseNonSerialized, totalStock: 8, isLowStock: true }}
        stocks={highPageStocks}
        onBack={vi.fn()}
      />
    );

    expect(screen.getByText(`${(8).toLocaleString("ar-EG")} وحدة`)).toBeTruthy();
    expect(screen.getByText("مخزون منخفض")).toBeTruthy();
    expect(screen.getByRole("status")).toBeTruthy();
    expect(screen.getByText("تنبيه انخفاض المخزون:")).toBeTruthy();
  });

  it("handles unavailable authoritative values honestly without inferring from partial stocks", () => {
    const { container } = render(
      <ProductDetail
        product={{
          ...baseNonSerialized,
          totalStock: undefined,
          isLowStock: undefined,
        }}
        stocks={lowPageStocks}
        onBack={vi.fn()}
      />
    );

    const summaryCard = container.querySelector("section")!;
    expect(screen.getAllByText("غير متوفر")).toHaveLength(2);
    expect(screen.queryByRole("status")).toBeNull();
    expect(summaryCard.textContent).not.toContain("مخزون منخفض");
    // Per-warehouse stock row is preserved as supplied
    expect(screen.getByText("المخزن الرئيسي")).toBeTruthy();
  });

  it("renders authoritative low-stock alert honestly even when totalStock is unavailable", () => {
    render(
      <ProductDetail
        product={{
          ...baseNonSerialized,
          totalStock: undefined,
          isLowStock: true,
        }}
        onBack={vi.fn()}
      />
    );

    expect(screen.getByText("غير متوفر")).toBeTruthy();
    expect(screen.getByText("مخزون منخفض")).toBeTruthy();
    expect(screen.getByText("تنبيه انخفاض المخزون:").closest('[role="status"]')).toBeTruthy();
  });

  it("renders status alert banner when product.isLowStock=true and product.totalStock=0", () => {
    render(
      <ProductDetail
        product={{
          ...baseNonSerialized,
          totalStock: 0,
          isLowStock: true,
        }}
        onBack={vi.fn()}
      />
    );

    expect(screen.getByText("نفد المخزون بالكامل")).toBeTruthy();
    expect(screen.getByText("تنبيه نفاد المخزون:").closest('[role="status"]')).toBeTruthy();
  });

  it("handles optional router navigation cleanly without hardcoded /routers-preview", () => {
    const { rerender } = render(
      <ProductDetail product={mockSerializedProduct} onBack={vi.fn()} />
    );

    expect(
      screen.getByText("صنف خاضع للتتبع الفردي برقم السيريال (Serial Number)")
    ).toBeTruthy();
    expect(screen.queryByRole("link", { name: /الانتقال إلى شاشة إدارة الراوترات/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /الانتقال إلى شاشة إدارة الراوترات/ })).toBeNull();

    // With routersHref prop
    rerender(
      <ProductDetail
        product={mockSerializedProduct}
        routersHref="/routers"
        onBack={vi.fn()}
      />
    );
    const link = screen.getByRole("link", { name: /الانتقال إلى شاشة إدارة الراوترات/ });
    expect(link.getAttribute("href")).toBe("/routers");

    // With callback-only navigation
    const onNavigateToRouters = vi.fn();
    rerender(
      <ProductDetail
        product={mockSerializedProduct}
        onNavigateToRouters={onNavigateToRouters}
        onBack={vi.fn()}
      />
    );
    const navBtn = screen.getByRole("button", { name: /الانتقال إلى شاشة إدارة الراوترات/ });
    fireEvent.click(navBtn);
    expect(onNavigateToRouters).toHaveBeenCalledTimes(1);
  });

  it("denies all write actions by default when capabilities are absent", () => {
    render(
      <ProductDetail
        product={baseNonSerialized}
        onBack={vi.fn()}
        onEdit={vi.fn()}
        onDeactivate={vi.fn()}
        onReactivate={vi.fn()}
      />
    );

    expect(screen.queryByRole("button", { name: /تعديل/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /تعطيل/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /إعادة تفعيل/ })).toBeNull();
  });

  it("gates edit, deactivate, and reactivate strictly by capabilities and active status", async () => {
    const onEdit = vi.fn();
    const onDeactivate = vi.fn();
    const onReactivate = vi.fn().mockResolvedValue(undefined);

    const { rerender } = render(
      <ProductDetail
        product={baseNonSerialized}
        capabilities={{ create: false, edit: true, deactivate: true, reactivate: true }}
        onBack={vi.fn()}
        onEdit={onEdit}
        onDeactivate={onDeactivate}
        onReactivate={onReactivate}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /تعديل بيانات/ }));
    expect(onEdit).toHaveBeenCalledWith(baseNonSerialized);

    fireEvent.click(screen.getByRole("button", { name: /تعطيل/ }));
    expect(onDeactivate).toHaveBeenCalledWith(baseNonSerialized);

    // Active product must NOT show reactivate
    expect(screen.queryByRole("button", { name: /إعادة تفعيل/ })).toBeNull();

    // Inactive product with reactivate=true shows Reactivate and hides Deactivate
    const inactiveProduct = { ...baseNonSerialized, isActive: false };
    rerender(
      <ProductDetail
        product={inactiveProduct}
        capabilities={{ create: false, edit: true, deactivate: true, reactivate: true }}
        onBack={vi.fn()}
        onEdit={onEdit}
        onDeactivate={onDeactivate}
        onReactivate={onReactivate}
      />
    );

    expect(screen.queryByRole("button", { name: /^تعطيل/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /إعادة تفعيل/ }));
    await waitFor(() => {
      expect(onReactivate).toHaveBeenCalledWith(inactiveProduct);
    });
  });

  it("prevents duplicate reactivation clicks and surfaces reactivation errors", async () => {
    let rejectReactivate!: (err: Error) => void;
    const onReactivate = vi.fn(
      () =>
        new Promise<void>((_res, rej) => {
          rejectReactivate = rej;
        })
    );
    const inactiveProduct = { ...baseNonSerialized, isActive: false };

    render(
      <ProductDetail
        product={inactiveProduct}
        capabilities={{ create: false, edit: false, deactivate: false, reactivate: true }}
        onBack={vi.fn()}
        onReactivate={onReactivate}
      />
    );

    const reactivateBtn = screen.getByRole("button", { name: /إعادة تفعيل/ });
    fireEvent.click(reactivateBtn);
    fireEvent.click(reactivateBtn);

    expect(onReactivate).toHaveBeenCalledTimes(1);
    expect(
      screen.getByRole("button", { name: /إعادة تفعيل/ }).hasAttribute("disabled")
    ).toBe(true);

    rejectReactivate(new Error("غير مصرح للمستخدم بإعادة التفعيل (403)"));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toBeTruthy();
    });
    expect(screen.getByText("غير مصرح للمستخدم بإعادة التفعيل (403)")).toBeTruthy();
  });

  it("switches between stock distribution and movement history tabs interactively", () => {
    render(
      <ProductDetail
        product={baseNonSerialized}
        stocks={lowPageStocks}
        movements={mockMovements}
        onBack={vi.fn()}
      />
    );

    const stocksTab = screen.getByRole("tab", { name: /توزيع الرصيد عبر المخازن \(1\)/ });
    const movementsTab = screen.getByRole("tab", { name: /سجل الحركات الخاصة بالصنف \(1\)/ });

    expect(stocksTab.getAttribute("aria-selected")).toBe("true");
    expect(movementsTab.getAttribute("aria-selected")).toBe("false");
    expect(screen.getByText("الأرصدة المتوفرة في المخازن")).toBeTruthy();

    fireEvent.click(movementsTab);
    expect(movementsTab.getAttribute("aria-selected")).toBe("true");
    expect(screen.getByText("سجل الوارد والصرف والتحويل لهذا الصنف")).toBeTruthy();
    expect(screen.getByText("توريد شحنة جديدة")).toBeTruthy();
  });

  it("forwards movement pagination props to InventoryMovementsTable and uses movementsTotal on tab badge", () => {
    const onMovementsPageChange = vi.fn();
    render(
      <ProductDetail
        product={baseNonSerialized}
        stocks={lowPageStocks}
        movements={mockMovements}
        movementsPage={1}
        movementsPageSize={10}
        movementsTotal={25}
        onMovementsPageChange={onMovementsPageChange}
        onBack={vi.fn()}
      />
    );

    const movementsTab = screen.getByRole("tab", { name: /سجل الحركات الخاصة بالصنف \(25\)/ });
    fireEvent.click(movementsTab);

    expect(screen.getByText("صفحة 1 من 3 (إجمالي 25 حركة)")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "التالي" }));
    expect(onMovementsPageChange).toHaveBeenCalledWith(2);
  });
});
