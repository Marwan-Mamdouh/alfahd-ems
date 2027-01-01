// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, cleanup } from "@testing-library/react";
import { Role } from "@alfahd/types";
import EmployeesPage from "../page";
import { EmployeesPresenter } from "@/components/employees/employees-presenter";
import { NAV_SECTIONS } from "@/components/layout/nav-config";
import type { EmployeeProps } from "@/phase2-handoff/interfaces";

let currentRole: Role | undefined = Role.ADMIN;

vi.mock("@/core/auth/auth.store", () => ({
  useAuthStore: (selector: (state: { user?: { role: Role } }) => unknown) =>
    selector({ user: currentRole ? { role: currentRole } : undefined }),
}));

vi.mock("@/components/employees/employees-container", () => ({
  EmployeesContainer: () => <div data-testid="employees-container">Employees Container</div>,
}));

function buildPresenterProps(overrides?: Partial<EmployeeProps["capabilities"]>): EmployeeProps {
  const mutation = { pending: false, error: null, fieldErrors: {}, conflict: null };
  return {
    data: {
      kind: "ready",
      value: {
        items: [
          {
            id: "emp-1",
            name: "أحمد علي",
            email: "ahmed@alfahd.local",
            phone: "01000000000",
            department: "TECHNICAL",
            role: Role.TECHNICIAN,
            status: "ACTIVE",
            hireDate: "2026-01-01",
            assignedWarehouseId: null,
            warehouseName: null,
            photoUrl: null,
            createdAt: "2026-01-01T00:00:00Z",
          },
        ],
        total: 1,
        page: 1,
        pageSize: 20,
      },
    },
    filter: { page: 1, pageSize: 20 },
    capabilities: {
      create: false,
      edit: false,
      changeStatus: false,
      uploadPhoto: false,
      ...overrides,
    },
    actions: {
      create: mutation,
      update: mutation,
      status: mutation,
      photo: { pending: false, error: null, conflict: null },
    },
    createdPhotoRetry: null,
    onFilterChange: vi.fn(),
    onPageChange: vi.fn(),
    onCreate: vi.fn().mockResolvedValue(undefined),
    onUpdate: vi.fn().mockResolvedValue(undefined),
    onStatus: vi.fn().mockResolvedValue(undefined),
    onPhoto: vi.fn().mockResolvedValue(undefined),
  };
}

describe("Employees Route Guard & Navigation Alignment (Issue #88)", () => {
  beforeEach(() => {
    currentRole = Role.ADMIN;
  });

  afterEach(() => {
    cleanup();
  });

  it("matches /employees sidebar permission (employees.read) and allows ADMIN only", () => {
    const navItem = NAV_SECTIONS.flatMap((s) => s.items).find((i) => i.href === "/employees");
    expect(navItem?.permission).toBe("employees.read");

    currentRole = Role.ADMIN;
    render(<EmployeesPage />);
    expect(screen.getByTestId("employees-container")).toBeTruthy();
  });

  it("denies WAREHOUSE_STAFF, CS, TECHNICIAN, undefined, and unknown roles on /employees without widening access", () => {
    const deniedRoles: Array<Role | undefined> = [
      Role.WAREHOUSE_STAFF,
      Role.CS,
      Role.TECHNICIAN,
      undefined,
      "UNKNOWN" as Role,
    ];

    for (const deniedRole of deniedRoles) {
      currentRole = deniedRole;
      const { unmount } = render(<EmployeesPage />);
      expect(screen.queryByTestId("employees-container")).toBeNull();
      expect(screen.getByRole("heading", { name: "غير مصرح بالوصول" })).toBeTruthy();
      unmount();
    }
  });

  it("keeps administrative mutation buttons hidden when write capabilities are false", () => {
    render(<EmployeesPresenter {...buildPresenterProps()} />);
    expect(screen.getByText("أحمد علي")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /إضافة موظف/ })).toBeNull();

    cleanup();

    render(
      <EmployeesPresenter
        {...buildPresenterProps({
          create: true,
          edit: true,
          changeStatus: true,
          uploadPhoto: true,
        })}
      />
    );
    expect(screen.getByRole("button", { name: /إضافة موظف/ })).toBeTruthy();
  });
});
