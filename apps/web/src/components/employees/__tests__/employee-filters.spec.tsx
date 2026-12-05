// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Role } from "@alfahd/types";
import { EmployeeFilters } from "../employee-filters";
import type { EmployeeFilter } from "../types";

describe("EmployeeFilters", () => {
  afterEach(() => {
    cleanup();
  });

  const warehouses = [
    { id: "wh-1", name: "المخزن الرئيسي" },
    { id: "wh-2", name: "مخزن الإسكندرية" },
  ];

  it("renders all dropdowns including ON_LEAVE and warehouses in contract mode", () => {
    render(
      <EmployeeFilters
        filter={{ page: 1, pageSize: 20 }}
        onFilterChange={vi.fn()}
        warehouses={warehouses}
      />
    );

    expect(screen.getByLabelText("البحث عن موظف")).toBeDefined();
    expect(screen.getByLabelText("تصفية حسب القسم")).toBeDefined();
    expect(screen.getByLabelText("تصفية حسب الدور")).toBeDefined();
    expect(screen.getByLabelText("تصفية حسب الحالة")).toBeDefined();
    expect(screen.getByLabelText("تصفية حسب المخزن")).toBeDefined();
    expect(screen.getByRole("option", { name: "في إجازة" })).toBeDefined();
    expect(screen.getByRole("option", { name: "المخزن الرئيسي" })).toBeDefined();
  });

  it("updates EmployeeFilter via onFilterChange and resets page to 1", () => {
    const onFilterChange = vi.fn();
    const initial: EmployeeFilter = { page: 3, pageSize: 20 };

    render(
      <EmployeeFilters
        filter={initial}
        onFilterChange={onFilterChange}
        warehouses={warehouses}
      />
    );

    fireEvent.change(screen.getByLabelText("البحث عن موظف"), {
      target: { value: "أحمد" },
    });
    expect(onFilterChange).toHaveBeenLastCalledWith({
      page: 1,
      pageSize: 20,
      q: "أحمد",
    });

    fireEvent.change(screen.getByLabelText("تصفية حسب القسم"), {
      target: { value: "TECHNICAL" },
    });
    expect(onFilterChange).toHaveBeenLastCalledWith({
      page: 1,
      pageSize: 20,
      department: "TECHNICAL",
    });

    fireEvent.change(screen.getByLabelText("تصفية حسب الدور"), {
      target: { value: Role.TECHNICIAN },
    });
    expect(onFilterChange).toHaveBeenLastCalledWith({
      page: 1,
      pageSize: 20,
      role: Role.TECHNICIAN,
    });

    fireEvent.change(screen.getByLabelText("تصفية حسب الحالة"), {
      target: { value: "ON_LEAVE" },
    });
    expect(onFilterChange).toHaveBeenLastCalledWith({
      page: 1,
      pageSize: 20,
      status: "ON_LEAVE",
    });

    fireEvent.change(screen.getByLabelText("تصفية حسب المخزن"), {
      target: { value: "wh-2" },
    });
    expect(onFilterChange).toHaveBeenLastCalledWith({
      page: 1,
      pageSize: 20,
      warehouse_id: "wh-2",
    });
  });

  it("resets filters when clear button is clicked", () => {
    const onFilterChange = vi.fn();

    render(
      <EmployeeFilters
        filter={{ q: "عمر", status: "INACTIVE", page: 2, pageSize: 25 }}
        onFilterChange={onFilterChange}
        warehouses={warehouses}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /مسح الفلاتر/ }));
    expect(onFilterChange).toHaveBeenCalledWith({ page: 1, pageSize: 25 });
  });
});
