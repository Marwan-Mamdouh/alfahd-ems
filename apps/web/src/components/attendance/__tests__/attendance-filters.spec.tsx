// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { DEPARTMENTS } from "@alfahd/types";
import { DEPARTMENT_LABELS } from "@/core/auth/employee-labels";
import { AttendanceFilters } from "../attendance-filters";

describe("AttendanceFilters", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders supported A2 filter controls and omits unsupported search input", () => {
    render(
      <AttendanceFilters
        value={{}}
        employees={[
          { id: "emp-1", name: "عمر علي" },
          { id: "emp-2", name: "سارة أحمد" },
        ]}
        onChange={vi.fn()}
      />
    );

    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(screen.queryByLabelText("البحث عن موظف")).toBeNull();

    expect(screen.getByLabelText("الموظف")).toBeTruthy();
    expect(screen.getByLabelText("من تاريخ")).toBeTruthy();
    expect(screen.getByLabelText("إلى تاريخ")).toBeTruthy();
    expect(screen.getByLabelText("القسم")).toBeTruthy();
    expect(screen.getByLabelText("حالة الحضور")).toBeTruthy();

    for (const dept of DEPARTMENTS) {
      expect(screen.getByRole("option", { name: DEPARTMENT_LABELS[dept] })).toBeTruthy();
    }
    expect(screen.getByRole("option", { name: "في الموعد" })).toBeTruthy();
    expect(screen.getByRole("option", { name: "متأخر" })).toBeTruthy();
  });

  it("emits controlled AttendanceFilter callbacks for employee, dates, department, and status", () => {
    const onChange = vi.fn();
    render(
      <AttendanceFilters
        value={{ from: "2026-11-01" }}
        employees={[{ id: "emp-1", name: "عمر علي" }]}
        onChange={onChange}
      />
    );

    fireEvent.change(screen.getByLabelText("الموظف"), { target: { value: "emp-1" } });
    expect(onChange).toHaveBeenLastCalledWith({ from: "2026-11-01", employeeId: "emp-1" });

    fireEvent.change(screen.getByLabelText("إلى تاريخ"), { target: { value: "2026-11-30" } });
    expect(onChange).toHaveBeenLastCalledWith({ from: "2026-11-01", to: "2026-11-30" });

    fireEvent.change(screen.getByLabelText("القسم"), { target: { value: "TECHNICAL" } });
    expect(onChange).toHaveBeenLastCalledWith({ from: "2026-11-01", department: "TECHNICAL" });

    fireEvent.change(screen.getByLabelText("حالة الحضور"), { target: { value: "LATE" } });
    expect(onChange).toHaveBeenLastCalledWith({ from: "2026-11-01", status: "LATE" });
  });

  it("shows accessible invalid date range alert when from is after to", () => {
    render(
      <AttendanceFilters
        value={{ from: "2026-10-20", to: "2026-10-10" }}
        onChange={vi.fn()}
      />
    );

    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain("تاريخ البداية يجب أن يكون قبل تاريخ النهاية.");
  });

  it("renders clear filters button only when active filters exist and invokes onReset", () => {
    const onReset = vi.fn();
    const { rerender } = render(
      <AttendanceFilters value={{}} onChange={vi.fn()} onReset={onReset} />
    );

    expect(screen.queryByRole("button", { name: /مسح الفلاتر/ })).toBeNull();

    rerender(
      <AttendanceFilters
        value={{ department: "TECHNICAL" }}
        onChange={vi.fn()}
        onReset={onReset}
      />
    );

    const clearBtn = screen.getByRole("button", { name: /مسح الفلاتر/ });
    fireEvent.click(clearBtn);
    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it("disables all filter controls and clear button when disabled is true", () => {
    render(
      <AttendanceFilters
        value={{ department: "TECHNICAL" }}
        employees={[{ id: "emp-1", name: "عمر علي" }]}
        disabled={true}
        onChange={vi.fn()}
      />
    );

    expect((screen.getByLabelText("الموظف") as HTMLSelectElement).disabled).toBe(true);
    expect((screen.getByLabelText("من تاريخ") as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByLabelText("إلى تاريخ") as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByLabelText("القسم") as HTMLSelectElement).disabled).toBe(true);
    expect((screen.getByLabelText("حالة الحضور") as HTMLSelectElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: /مسح الفلاتر/ }) as HTMLButtonElement).disabled).toBe(
      true
    );
  });
});
