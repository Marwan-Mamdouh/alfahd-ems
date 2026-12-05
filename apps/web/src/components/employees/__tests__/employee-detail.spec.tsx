// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Role } from "@alfahd/types";
import { EmployeeDetail } from "../employee-detail";
import type { EmployeeAttendanceHistoryProps, EmployeeRow } from "../types";

const mockEmployee: EmployeeRow = {
  id: "emp-1",
  name: "يوسف طارق",
  email: "youssef@alfahd.local",
  role: Role.TECHNICIAN,
  department: "TECHNICAL",
  phone: "01055555555",
  nationalId: "29805051234567",
  hireDate: "2024-06-01",
  status: "ACTIVE",
  assignedWarehouseId: "wh-1",
  warehouseName: "مخزن المعادي",
  photoUrl: "https://cdn.example.com/youssef.jpg",
  createdAt: "2024-06-01T00:00:00Z",
};

const baseAttendance: EmployeeAttendanceHistoryProps = {
  data: {
    kind: "ready",
    value: {
      page: { items: [], total: 0, page: 1, pageSize: 20 },
      totals: { total: 0, onTime: 0, late: 0 },
    },
  },
  filter: {},
  capabilities: { view: true, override: false },
  override: { pending: false, error: null, fieldErrors: {}, conflict: null },
  onFilterChange: vi.fn(),
  onPageChange: vi.fn(),
  onOverride: vi.fn().mockResolvedValue(undefined),
};

describe("EmployeeDetail", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders loading, error with retry, and empty Remote states", () => {
    const retry = vi.fn();

    const { rerender } = render(
      <EmployeeDetail
        employee={{ kind: "loading" }}
        photo={{ photoUrl: null }}
        attendance={baseAttendance}
      />
    );
    expect(screen.getByText("جارٍ التحميل...")).toBeDefined();

    rerender(
      <EmployeeDetail
        employee={{ kind: "error", message: "تعذر تحميل ملف الموظف", retry }}
        photo={{ photoUrl: null }}
        attendance={baseAttendance}
      />
    );
    expect(screen.getByText("تعذر تحميل ملف الموظف")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: /إعادة المحاولة/ }));
    expect(retry).toHaveBeenCalledTimes(1);

    rerender(
      <EmployeeDetail
        employee={{ kind: "empty" }}
        photo={{ photoUrl: null }}
        attendance={baseAttendance}
      />
    );
    expect(screen.getByText("لم يتم العثور على الموظف")).toBeDefined();
  });

  it("renders photoUrl or placeholder, attendance history when permitted, and capability-gated actions", () => {
    const onBack = vi.fn();
    const onEdit = vi.fn();
    const onChangeStatus = vi.fn();
    const onUploadPhoto = vi.fn();

    const { rerender } = render(
      <EmployeeDetail
        employee={{ kind: "ready", value: mockEmployee }}
        photo={{ photoUrl: mockEmployee.photoUrl }}
        attendance={baseAttendance}
        capabilities={{ create: false, edit: true, changeStatus: false, uploadPhoto: true }}
        onBack={onBack}
        onEdit={onEdit}
        onChangeStatus={onChangeStatus}
        onUploadPhoto={onUploadPhoto}
      />
    );

    const img = screen.getByRole("img", { name: "يوسف طارق" }) as HTMLImageElement;
    expect(img.src).toBe("https://cdn.example.com/youssef.jpg");
    expect(screen.getByText("سجل الحضور والانصراف")).toBeDefined();
    expect(screen.getByText("مخزن المعادي")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: /العودة لقائمة الموظفين/ }));
    expect(onBack).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: /تعديل البيانات/ }));
    expect(onEdit).toHaveBeenCalledWith(mockEmployee);

    fireEvent.click(screen.getByRole("button", { name: /تحديث الصورة/ }));
    expect(onUploadPhoto).toHaveBeenCalledWith(mockEmployee);

    expect(screen.queryByRole("button", { name: /تغيير الحالة/ })).toBeNull();

    rerender(
      <EmployeeDetail
        employee={{ kind: "ready", value: { ...mockEmployee, photoUrl: null } }}
        photo={{ photoUrl: null }}
        attendance={{
          ...baseAttendance,
          capabilities: { view: false, override: false },
        }}
      />
    );

    expect(screen.getByTestId("employee-photo-fallback")).toBeDefined();
    expect(screen.queryByText("سجل الحضور والانصراف")).toBeNull();
  });
});
