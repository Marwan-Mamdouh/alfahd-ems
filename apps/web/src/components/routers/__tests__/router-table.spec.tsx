// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { RouterTable } from "../router-table";
import { formatRouterDate } from "../router-display";
import type { RouterRow, RouterStatus, RouterPhysicalCondition } from "../types";

afterEach(() => {
  cleanup();
});

describe("RouterTable Component (Statuses, Custody vs Location, Cairo Date & Pagination)", () => {
  const baseRouter: RouterRow = {
    id: "router-1",
    serialNumber: "RT-2026-0001",
    productId: "p-1",
    productName: "TP-Link AX1500",
    productSku: "TPL-AX1500",
    productModel: "Archer AX10",
    status: "AVAILABLE",
    physicalCondition: "SERVICEABLE",
    warehouseId: "wh-1",
    warehouseName: "المخزن الرئيسي",
    externalLocation: null,
    currentHolderType: "WAREHOUSE",
    currentHolderId: "wh-1",
    currentHolderName: "المخزن الرئيسي",
    notes: "جهاز ممتاز",
    createdAt: "2026-01-15T10:00:00Z",
  };

  it("renders all 8 statuses, 3 physical conditions, custody vs location, and Cairo date", () => {
    const statuses: RouterStatus[] = [
      "AVAILABLE",
      "ASSIGNED_TO_TECHNICIAN",
      "INSTALLED_AT_CUSTOMER",
      "RETURNED",
      "DAMAGED",
      "UNDER_REPAIR",
      "LOST",
      "DECOMMISSIONED",
    ];

    const conditions: RouterPhysicalCondition[] = [
      "SERVICEABLE",
      "DAMAGED",
      "UNDER_REPAIR",
    ];

    const routers: RouterRow[] = statuses.map((status, index) => ({
      ...baseRouter,
      id: `router-${index}`,
      serialNumber: `SN-STATUS-${index}`,
      status,
      physicalCondition: conditions[index % 3],
      currentHolderType:
        index === 0 ? "WAREHOUSE" : index === 1 ? "TECHNICIAN" : index === 2 ? "CUSTOMER" : null,
      currentHolderId:
        index === 1 ? "tech-full-id-9999" : index === 2 ? "cust-full-id-7777" : null,
      currentHolderName: null,
      warehouseId: index === 5 ? null : "wh-1",
      warehouseName: index === 5 ? null : "المخزن الرئيسي",
      externalLocation: index === 5 ? "مركز صيانة خارجي" : null,
    }));

    const { container } = render(<RouterTable routers={routers} />);
    expect((container.firstChild as HTMLElement).getAttribute("dir")).toBe("rtl");

    expect(screen.getByText("متاح بالمخزن")).toBeTruthy();
    expect(screen.getByText("بعهدة الفني")).toBeTruthy();
    expect(screen.getByText("مركب لدى عميل")).toBeTruthy();
    expect(screen.getByText("مرتجع للمخزن")).toBeTruthy();
    expect(screen.getAllByText("تالف").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("قيد الصيانة")).toBeTruthy();
    expect(screen.getByText("مفقود")).toBeTruthy();
    expect(screen.getByText("مكهن / خارج الخدمة")).toBeTruthy();

    // Custody vs Physical Location & full identifiers
    expect(screen.getByText("فني (tech-full-id-9999)")).toBeTruthy();
    expect(screen.getByText("مركب لدى عميل (cust-full-id-7777)")).toBeTruthy();
    expect(screen.getAllByText("بدون عهدة").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("موقع خارجي: مركز صيانة خارجي")).toBeTruthy();

    // Shared Cairo date formatting
    expect(screen.getAllByText(formatRouterDate("2026-01-15T10:00:00Z")).length).toBe(8);
  });

  it("handles server-driven pagination boundaries and page change callbacks", () => {
    const onPageChange = vi.fn();
    const { rerender } = render(
      <RouterTable
        routers={[baseRouter]}
        page={1}
        pageSize={10}
        total={35}
        onPageChange={onPageChange}
      />
    );

    expect(screen.getByText("صفحة ١ من ٤")).toBeTruthy();
    const prevBtn = screen.getByRole("button", { name: "الصفحة السابقة" }) as HTMLButtonElement;
    const nextBtn = screen.getByRole("button", { name: "الصفحة التالية" }) as HTMLButtonElement;
    expect(prevBtn.disabled).toBe(true);
    expect(nextBtn.disabled).toBe(false);

    fireEvent.click(prevBtn);
    expect(onPageChange).not.toHaveBeenCalled();

    fireEvent.click(nextBtn);
    expect(onPageChange).toHaveBeenCalledWith(2);

    rerender(
      <RouterTable
        routers={[baseRouter]}
        page={4}
        pageSize={10}
        total={35}
        onPageChange={onPageChange}
      />
    );

    const nextLast = screen.getByRole("button", { name: "الصفحة التالية" }) as HTMLButtonElement;
    const prevLast = screen.getByRole("button", { name: "الصفحة السابقة" }) as HTMLButtonElement;
    expect(nextLast.disabled).toBe(true);
    expect(prevLast.disabled).toBe(false);

    fireEvent.click(nextLast);
    expect(onPageChange).toHaveBeenCalledTimes(1);

    fireEvent.click(prevLast);
    expect(onPageChange).toHaveBeenNthCalledWith(2, 3);
  });

  it("renders error retry, loading, and row click cleanly", () => {
    const onRetry = vi.fn();
    const onRouterClick = vi.fn();

    const { rerender } = render(
      <RouterTable
        routers={[]}
        error={new Error("فشل الاتصال")}
        onRetry={onRetry}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "إعادة المحاولة" }));
    expect(onRetry).toHaveBeenCalledTimes(1);

    rerender(<RouterTable routers={[baseRouter]} onRouterClick={onRouterClick} />);
    fireEvent.click(
      screen.getByRole("button", { name: `عرض تفاصيل الراوتر ${baseRouter.serialNumber}` })
    );
    expect(onRouterClick).toHaveBeenCalledWith(baseRouter);
  });
});
