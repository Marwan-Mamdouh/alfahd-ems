// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Role } from "@alfahd/types";
import { EmployeeEditForm } from "../employee-edit-form";
import type { EmployeeRow } from "../types";

function makeEmployee(overrides: Partial<EmployeeRow> = {}): EmployeeRow {
  return {
    id: "emp-1",
    name: "عمر علي",
    email: "omar@alfahd.local",
    role: Role.TECHNICIAN,
    department: "TECHNICAL",
    phone: "01012345678",
    nationalId: "29901011234567",
    hireDate: "2024-03-01",
    status: "ACTIVE",
    assignedWarehouseId: "wh-1",
    warehouseName: "المخزن الرئيسي",
    photoUrl: null,
    createdAt: "2024-03-01T00:00:00Z",
    ...overrides,
  };
}

describe("EmployeeEditForm", () => {
  const warehouses = [
    { id: "wh-1", name: "المخزن الرئيسي" },
    { id: "wh-2", name: "مخزن الجيزة" },
  ];

  afterEach(() => {
    cleanup();
  });

  it("renders read-only identity card and editable fields with accessible validation", () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);

    render(
      <EmployeeEditForm
        employee={makeEmployee()}
        warehouses={warehouses}
        onSubmit={onSubmit}
      />
    );

    expect(screen.getByText("omar@alfahd.local")).toBeDefined();
    expect(screen.getByText("فني")).toBeDefined();
    expect(screen.getByText("29901011234567")).toBeDefined();

    const nameInput = screen.getByLabelText(/اسم الموظف/);
    const phoneInput = screen.getByLabelText(/رقم الهاتف/);
    const whSelect = screen.getByLabelText(/المخزن التابع له/);

    fireEvent.change(nameInput, { target: { value: "   " } });
    fireEvent.change(phoneInput, {
      target: { value: "01234567890123456789012345678901" },
    });
    fireEvent.change(whSelect, { target: { value: "" } });

    fireEvent.click(screen.getByRole("button", { name: /حفظ التعديلات/ }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(nameInput.getAttribute("aria-invalid")).toBe("true");
    expect(nameInput.getAttribute("aria-describedby")).toBe("edit-emp-name-error");
    expect(phoneInput.getAttribute("aria-invalid")).toBe("true");
    expect(phoneInput.getAttribute("aria-describedby")).toBe("edit-emp-phone-error");
    expect(whSelect.getAttribute("aria-invalid")).toBe("true");
    expect(whSelect.getAttribute("aria-describedby")).toBe("edit-emp-wh-error");
  });

  it("resets form values and errors when employee prop changes", () => {
    const firstEmployee = makeEmployee();
    const secondEmployee = makeEmployee({
      id: "emp-2",
      name: "منى إبراهيم",
      email: "mona@alfahd.local",
      role: Role.CS,
      department: "CUSTOMER_SERVICE",
      phone: "01199887766",
      assignedWarehouseId: null,
    });

    const { rerender } = render(
      <EmployeeEditForm
        employee={firstEmployee}
        warehouses={warehouses}
        onSubmit={vi.fn()}
      />
    );

    const nameInput = screen.getByLabelText(/اسم الموظف/) as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: /حفظ التعديلات/ }));
    expect(screen.getByText("اسم الموظف مطلوب.")).toBeDefined();

    rerender(
      <EmployeeEditForm
        employee={secondEmployee}
        warehouses={warehouses}
        onSubmit={vi.fn()}
      />
    );

    expect((screen.getByLabelText(/اسم الموظف/) as HTMLInputElement).value).toBe("منى إبراهيم");
    expect((screen.getByLabelText(/رقم الهاتف/) as HTMLInputElement).value).toBe("01199887766");
    expect(screen.queryByText("اسم الموظف مطلوب.")).toBeNull();
  });

  it("prevents double submission and preserves edits when onSubmit rejects", async () => {
    let rejectUpdate!: (err: Error) => void;
    const onSubmit = vi.fn().mockImplementation(
      () =>
        new Promise<void>((_, reject) => {
          rejectUpdate = reject;
        })
    );

    render(
      <EmployeeEditForm
        employee={makeEmployee()}
        warehouses={warehouses}
        onSubmit={onSubmit}
      />
    );

    const nameInput = screen.getByLabelText(/اسم الموظف/) as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: "عمر علي المعدل" } });

    const submitBtn = screen.getByRole("button", { name: /حفظ التعديلات/ });
    fireEvent.click(submitBtn);
    fireEvent.click(submitBtn);

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith({
      name: "عمر علي المعدل",
      department: "TECHNICAL",
      phone: "01012345678",
      assignedWarehouseId: "wh-1",
    });

    rejectUpdate(new Error("تعذر تحديث البيانات"));

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain("تعذر تحديث البيانات");
    });
    expect(nameInput.value).toBe("عمر علي المعدل");
  });
});
