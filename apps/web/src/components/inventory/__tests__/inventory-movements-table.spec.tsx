// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { InventoryMovementsTable } from "../inventory-movements-table";
import type { InventoryMovementRow } from "../types";

afterEach(() => {
  cleanup();
});

describe("InventoryMovementsTable Component (Movement Ledger, Labels & Pagination)", () => {
  const mockMovements: InventoryMovementRow[] = [
    {
      id: "mov-1",
      itemId: "prod-1",
      itemName: "راوتر TP-Link C6",
      warehouseId: "wh-1",
      warehouseName: "مخزن القاهرة",
      type: "INBOUND_SUPPLIER",
      quantity: 50,
      supplierName: "مؤسسة التوريد الحديثة",
      performedBy: "أمين المخزن",
      createdAt: "2026-03-01T10:00:00Z",
      notes: "فاتورة توريد رقم 4410",
    },
    {
      id: "mov-2",
      itemId: "prod-2",
      itemName: "كابل إيثرنت 20 متر",
      warehouseId: "wh-1",
      warehouseName: "مخزن القاهرة",
      type: "OUTBOUND_TECHNICIAN",
      quantity: 5,
      technicianName: "أحمد علي",
      performedBy: "أمين المخزن",
      createdAt: "2026-03-02T11:30:00Z",
      notes: null,
    },
    {
      id: "mov-3",
      itemId: "prod-2",
      itemName: "كابل إيثرنت 20 متر",
      warehouseId: "wh-1",
      warehouseName: "مخزن القاهرة",
      type: "RETURN_TECHNICIAN",
      quantity: 1,
      performedBy: "أمين المخزن",
      createdAt: "2026-03-02T16:00:00Z",
      notes: "مرتجع فائض من أمر شغل",
    },
    {
      id: "mov-4",
      itemId: "prod-3",
      itemName: "محول SFP 1G",
      warehouseId: "wh-1",
      warehouseName: "مخزن القاهرة",
      type: "TRANSFER_WAREHOUSE",
      quantity: 10,
      performedBy: "مدير العمليات",
      createdAt: "2026-03-03T09:15:00Z",
      notes: "تحويل إلى مخزن الإسكندرية",
    },
    {
      id: "mov-5",
      itemId: "prod-3",
      itemName: "محول SFP 1G",
      warehouseId: "wh-1",
      warehouseName: "مخزن القاهرة",
      type: "ADJUSTMENT",
      quantity: 2,
      performedBy: "مدير النظام",
      createdAt: "2026-03-03T14:45:00Z",
      notes: "تسوية جردية بعد الجرد السنوي",
    },
  ];

  it("renders all five movement types with Arabic labels and responsive columns", () => {
    render(<InventoryMovementsTable movements={mockMovements} />);

    expect(screen.getByText("وارد مورد")).toBeTruthy();
    expect(screen.getByText("صرف لفني")).toBeTruthy();
    expect(screen.getByText("مرتجع فني")).toBeTruthy();
    expect(screen.getByText("تحويل مخزني")).toBeTruthy();
    expect(screen.getByText("تسوية جردية")).toBeTruthy();

    expect(screen.getByText("راوتر TP-Link C6")).toBeTruthy();
    expect(screen.getByText("مورد: مؤسسة التوريد الحديثة")).toBeTruthy();
    expect(screen.getByText("فني: أحمد علي")).toBeTruthy();
    expect(screen.getByText("فاتورة توريد رقم 4410")).toBeTruthy();

    const counterpartyHeader = screen.getByRole("columnheader", { name: "الجهة" });
    expect(counterpartyHeader.className).toContain("hidden");
    expect(counterpartyHeader.className).toContain("md:table-cell");

    const notesHeader = screen.getByRole("columnheader", { name: "ملاحظات" });
    expect(notesHeader.className).toContain("hidden");
    expect(notesHeader.className).toContain("md:table-cell");
  });

  it("renders empty, loading, and error/retry states interactively", () => {
    const onRetry = vi.fn();
    const { rerender } = render(<InventoryMovementsTable movements={[]} />);
    expect(screen.getByText("لا توجد حركات مخزون")).toBeTruthy();

    rerender(<InventoryMovementsTable movements={[]} isLoading={true} />);
    expect(screen.getByText("جارٍ التحميل...")).toBeTruthy();

    rerender(
      <InventoryMovementsTable
        movements={[]}
        error="تعذر تحميل سجل الحركات المخزنية"
        onRetry={onRetry}
      />
    );
    expect(screen.getByText("تعذر تحميل سجل الحركات المخزنية")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "إعادة المحاولة" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("uses shared pagination component and triggers page change callbacks", () => {
    const onPageChange = vi.fn();
    render(
      <InventoryMovementsTable
        movements={mockMovements}
        page={1}
        pageSize={10}
        total={45}
        onPageChange={onPageChange}
      />
    );

    expect(screen.getByText("صفحة 1 من 5 (إجمالي 45 حركة)")).toBeTruthy();
    const prevBtn = screen.getByRole("button", { name: "السابق" }) as HTMLButtonElement;
    const nextBtn = screen.getByRole("button", { name: "التالي" }) as HTMLButtonElement;

    expect(prevBtn.disabled).toBe(true);
    expect(nextBtn.disabled).toBe(false);

    fireEvent.click(nextBtn);
    expect(onPageChange).toHaveBeenCalledTimes(1);
    expect(onPageChange).toHaveBeenCalledWith(2);
  });
});
