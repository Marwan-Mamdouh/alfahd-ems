// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Role } from "@alfahd/types";
import { EmployeeAvatar, EmployeeTable } from "../employee-table";
import type { EmployeeRow } from "../types";

function makeRow(overrides: Partial<EmployeeRow> = {}): EmployeeRow {
  return {
    id: "emp-1",
    name: "سارة محمود",
    email: "sara@alfahd.local",
    role: Role.TECHNICIAN,
    department: "TECHNICAL",
    phone: "01012345678",
    nationalId: "29901011234567",
    hireDate: "2024-01-15",
    status: "ACTIVE",
    assignedWarehouseId: "wh-1",
    warehouseName: "مخزن القاهرة",
    photoUrl: "https://cdn.example.com/sara.jpg",
    createdAt: "2024-01-15T00:00:00Z",
    ...overrides,
  };
}

describe("EmployeeTable", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders loading, error with retry, and empty Remote states", () => {
    const retry = vi.fn();
    const { rerender } = render(<EmployeeTable data={{ kind: "loading" }} />);
    expect(screen.getByText("جارٍ التحميل...")).toBeDefined();

    rerender(
      <EmployeeTable data={{ kind: "error", message: "فشل تحميل الموظفين", retry }} />
    );
    expect(screen.getByText("فشل تحميل الموظفين")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: /إعادة المحاولة/ }));
    expect(retry).toHaveBeenCalledTimes(1);

    rerender(<EmployeeTable data={{ kind: "empty" }} />);
    expect(screen.getByText("لا يوجد موظفون")).toBeDefined();
  });

  it("renders Arabic department/role labels, photoUrl vs placeholder, capability-gated actions, and pagination", () => {
    const onPageChange = vi.fn();
    const onViewDetail = vi.fn();
    const onEdit = vi.fn();
    const onChangeStatus = vi.fn();
    const onUploadPhoto = vi.fn();

    const rowWithPhoto = makeRow();
    const rowWithoutPhoto = makeRow({
      id: "emp-2",
      name: "خالد حسن",
      email: "khaled@alfahd.local",
      photoUrl: null,
      status: "ON_LEAVE",
      role: Role.CS,
      department: "CUSTOMER_SERVICE",
    });

    render(
      <EmployeeTable
        data={{
          kind: "ready",
          value: {
            items: [rowWithPhoto, rowWithoutPhoto],
            total: 40,
            page: 1,
            pageSize: 20,
          },
        }}
        capabilities={{
          create: false,
          edit: true,
          changeStatus: false,
          uploadPhoto: true,
        }}
        onPageChange={onPageChange}
        onViewDetail={onViewDetail}
        onEdit={onEdit}
        onChangeStatus={onChangeStatus}
        onUploadPhoto={onUploadPhoto}
      />
    );

    expect(screen.getByText("الفنيون")).toBeDefined();
    expect(screen.getByText("فني")).toBeDefined();
    expect(screen.getAllByText("خدمة العملاء")).toHaveLength(2);
    expect(screen.getByText("في إجازة")).toBeDefined();

    const img = screen.getByRole("img", { name: "سارة محمود" }) as HTMLImageElement;
    expect(img.src).toBe("https://cdn.example.com/sara.jpg");
    expect(screen.getAllByTestId("employee-photo-fallback").length).toBe(1);

    fireEvent.click(screen.getByRole("button", { name: "تعديل سارة محمود" }));
    expect(onEdit).toHaveBeenCalledWith(rowWithPhoto);

    fireEvent.click(screen.getByRole("button", { name: "تحديث صورة سارة محمود" }));
    expect(onUploadPhoto).toHaveBeenCalledWith(rowWithPhoto);

    expect(screen.queryByRole("button", { name: "تغيير حالة سارة محمود" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "عرض تفاصيل خالد حسن" }));
    expect(onViewDetail).toHaveBeenCalledWith(rowWithoutPhoto);

    fireEvent.click(screen.getByRole("button", { name: /التالي/ }));
    expect(onPageChange).toHaveBeenCalledWith(2);
  });
});

describe("EmployeeAvatar", () => {
  afterEach(() => {
    cleanup();
  });

  it.each([
    "javascript:alert(1)",
    "data:text/html,<svg onload=alert(1)>",
    "//evil.example/x.png",
  ])("renders fallback instead of img for unsafe photoUrl: %s", (unsafeUrl) => {
    render(<EmployeeAvatar photoUrl={unsafeUrl} name="موظف" />);
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByTestId("employee-photo-fallback")).toBeDefined();
  });

  it.each([
    "https://cdn.example.com/sara.jpg",
    "blob:https://app.example.com/550e8400-e29b-41d4-a716-446655440000",
  ])("renders img for valid photoUrl: %s", (validUrl) => {
    render(<EmployeeAvatar photoUrl={validUrl} name="سارة" />);
    const img = screen.getByRole("img", { name: "سارة" }) as HTMLImageElement;
    expect(img.getAttribute("src")).toBe(validUrl);
  });
});
