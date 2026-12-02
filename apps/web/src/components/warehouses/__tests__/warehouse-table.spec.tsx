// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { WarehouseTable } from "../warehouse-table";
import type { WarehouseRow } from "../types";

afterEach(cleanup);

describe("WarehouseTable Component", () => {
  const mockWarehouses: WarehouseRow[] = [
    {
      id: "wh-1",
      name: "مخزن الجيزة الرئيسي",
      address: "شارع الهرم، الجيزة",
      latitude: 29.987,
      longitude: 31.189,
      geofenceRadiusMeters: 150,
      managerId: "mgr-1",
      managerName: "يوسف الشريف",
      isActive: true,
    },
    {
      id: "wh-2",
      name: "مخزن طنطا الفرعي",
      address: "شارع الجيش، طنطا",
      latitude: 30.7865,
      longitude: 31.0004,
      geofenceRadiusMeters: 200,
      managerId: null,
      managerName: null,
      isActive: false,
    },
  ];

  it("renders warehouse rows with badges, coordinates, geofence, and manager fallbacks", () => {
    render(<WarehouseTable warehouses={mockWarehouses} />);

    expect(screen.getByText("مخزن الجيزة الرئيسي")).toBeTruthy();
    expect(screen.getByText("شارع الهرم، الجيزة")).toBeTruthy();
    expect(screen.getByText("نشط")).toBeTruthy();
    expect(screen.getByText("150 متر")).toBeTruthy();
    expect(screen.getByText("29.9870, 31.1890")).toBeTruthy();
    expect(screen.getByText("يوسف الشريف")).toBeTruthy();

    expect(screen.getByText("مخزن طنطا الفرعي")).toBeTruthy();
    expect(screen.getByText("شارع الجيش، طنطا")).toBeTruthy();
    expect(screen.getByText("معطل")).toBeTruthy();
    expect(screen.getByText("200 متر")).toBeTruthy();
    expect(screen.getByText("بدون مدير معين")).toBeTruthy();
  });

  it("renders View action for all users and gates Edit/Deactivate by capabilities & active state", () => {
    const onView = vi.fn();
    const onEdit = vi.fn();
    const onDeactivate = vi.fn();

    const { rerender } = render(
      <WarehouseTable
        warehouses={mockWarehouses}
        onWarehouseClick={onView}
        onEditClick={onEdit}
        onDeactivateClick={onDeactivate}
      />
    );

    expect(screen.getAllByRole("button", { name: /عرض تفاصيل/ })).toHaveLength(2);
    expect(screen.queryByRole("button", { name: /تعديل بيانات/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^تعطيل / })).toBeNull();

    rerender(
      <WarehouseTable
        warehouses={mockWarehouses}
        capabilities={{ create: true, edit: true, deactivate: true }}
        onWarehouseClick={onView}
        onEditClick={onEdit}
        onDeactivateClick={onDeactivate}
      />
    );

    expect(screen.getAllByRole("button", { name: /تعديل بيانات/ })).toHaveLength(2);
    // Deactivate is shown only for active warehouse (wh-1), not inactive (wh-2)
    expect(screen.getByRole("button", { name: "تعطيل مخزن الجيزة الرئيسي" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "تعطيل مخزن طنطا الفرعي" })).toBeNull();
    expect(screen.queryByText(/حذف/)).toBeNull();
  });

  it("invokes View/Edit/Deactivate callbacks without triggering row click (stopPropagation)", () => {
    const onRowClick = vi.fn();
    const onEdit = vi.fn();
    const onDeactivate = vi.fn();

    render(
      <WarehouseTable
        warehouses={mockWarehouses}
        capabilities={{ create: true, edit: true, deactivate: true }}
        onWarehouseClick={onRowClick}
        onEditClick={onEdit}
        onDeactivateClick={onDeactivate}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "تعديل بيانات مخزن الجيزة الرئيسي" }));
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(onEdit).toHaveBeenCalledWith(mockWarehouses[0]);
    expect(onRowClick).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "تعطيل مخزن الجيزة الرئيسي" }));
    expect(onDeactivate).toHaveBeenCalledTimes(1);
    expect(onDeactivate).toHaveBeenCalledWith(mockWarehouses[0]);
    expect(onRowClick).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "عرض تفاصيل مخزن طنطا الفرعي" }));
    expect(onRowClick).toHaveBeenCalledTimes(1);
    expect(onRowClick).toHaveBeenCalledWith(mockWarehouses[1]);
  });

  it("renders empty, loading, and error states", () => {
    const onRetry = vi.fn();
    const { rerender, container } = render(<WarehouseTable warehouses={[]} />);
    expect(screen.getByText("لا توجد مخازن")).toBeTruthy();

    rerender(<WarehouseTable warehouses={[]} isLoading={true} />);
    expect(container.querySelector(".animate-spin")).toBeTruthy();

    rerender(
      <WarehouseTable
        warehouses={[]}
        error={new Error("تعذر الاتصال بقاعدة بيانات المخازن")}
        onRetry={onRetry}
      />
    );
    expect(screen.getByText("تعذر الاتصال بقاعدة بيانات المخازن")).toBeTruthy();
  });

  it("handles pagination Prev/Next clicks and boundary disabled states", () => {
    const onPageChange = vi.fn();
    const { rerender } = render(
      <WarehouseTable
        warehouses={mockWarehouses}
        page={1}
        pageSize={10}
        total={25}
        onPageChange={onPageChange}
      />
    );

    expect(screen.getByText("صفحة 1 من 3 (إجمالي 25 مخزن)")).toBeTruthy();

    const prevBtn = screen.getByRole("button", { name: /السابق/ }) as HTMLButtonElement;
    const nextBtn = screen.getByRole("button", { name: /التالي/ }) as HTMLButtonElement;

    expect(prevBtn.disabled).toBe(true);
    expect(nextBtn.disabled).toBe(false);

    fireEvent.click(nextBtn);
    expect(onPageChange).toHaveBeenCalledWith(2);

    rerender(
      <WarehouseTable
        warehouses={mockWarehouses}
        page={3}
        pageSize={10}
        total={25}
        onPageChange={onPageChange}
      />
    );

    const prevOnLast = screen.getByRole("button", { name: /السابق/ }) as HTMLButtonElement;
    const nextOnLast = screen.getByRole("button", { name: /التالي/ }) as HTMLButtonElement;

    expect(prevOnLast.disabled).toBe(false);
    expect(nextOnLast.disabled).toBe(true);

    fireEvent.click(prevOnLast);
    expect(onPageChange).toHaveBeenCalledWith(2);
  });
});
