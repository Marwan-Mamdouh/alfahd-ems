import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Role } from "@alfahd/types";
import type { EmployeeDto, UserDto } from "@/core/api/types";
import type { EmployeeProps } from "@/phase2-handoff/interfaces";
import { EmployeesContainer } from "../employees-container";
import {
  buildQueryParams,
  mapEmployeeToRow,
  sanitizeUpdateEmployeeDto,
  toMutationState,
} from "../use-employees-controller";

const mockAuthState: { user: UserDto | null } = {
  user: {
    id: "admin-1",
    email: "admin@alfahd.local",
    role: Role.ADMIN,
    isActive: true,
    createdAt: "2026-01-01T00:00:00Z",
  },
};

vi.mock("@/core/auth/auth.store", () => ({
  useAuthStore: (selector: (s: { user: UserDto | null }) => unknown) => selector(mockAuthState),
}));

describe("EmployeesContainer & Controller (#70)", () => {
  let queryClient: QueryClient;

  const mockEmployee: EmployeeDto = {
    id: "emp-1",
    name: "Omar Ali",
    email: "omar@alfahd.local",
    role: Role.TECHNICIAN,
    department: "TECHNICAL",
    status: "ON_LEAVE",
    assignedWarehouseId: "wh-1",
    profilePhotoKey: "employees/emp-1.jpg",
    createdAt: "2026-01-01T00:00:00Z",
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });
    mockAuthState.user = {
      id: "admin-1",
      email: "admin@alfahd.local",
      role: Role.ADMIN,
      isActive: true,
      createdAt: "2026-01-01T00:00:00Z",
    };
  });

  it("maps EmployeeDto to EmployeeRow with resolved warehouseName and null photoUrl", () => {
    const warehouses = new Map([["wh-1", "Main Depot"]]);
    const row = mapEmployeeToRow(mockEmployee, warehouses);

    expect(row.warehouseName).toBe("Main Depot");
    expect(row.photoUrl).toBeNull();
    expect("profilePhotoKey" in row).toBe(false);
  });

  it("returns null warehouseName when assignedWarehouseId is absent or unresolved", () => {
    const warehouses = new Map<string, string>();
    expect(mapEmployeeToRow(mockEmployee, warehouses).warehouseName).toBeNull();
    expect(
      mapEmployeeToRow({ ...mockEmployee, assignedWarehouseId: null }, warehouses).warehouseName
    ).toBeNull();
  });

  it("strips creation-only and status fields in sanitizeUpdateEmployeeDto", () => {
    const sanitized = sanitizeUpdateEmployeeDto({
      name: "Updated",
      department: "WAREHOUSE",
      phone: "01000000000",
      hireDate: "2026-05-01",
      assignedWarehouseId: "wh-2",
      email: "should-not-send@alfahd.local",
      role: Role.ADMIN,
      nationalId: "1234567890",
      status: "INACTIVE",
    });

    expect(sanitized).toEqual({
      name: "Updated",
      department: "WAREHOUSE",
      phone: "01000000000",
      hireDate: "2026-05-01",
      assignedWarehouseId: "wh-2",
    });
  });

  it("builds query params omitting blank search/filter values", () => {
    expect(
      buildQueryParams({
        q: "  ",
        role: undefined,
        department: "TECHNICAL",
        status: "ON_LEAVE",
        warehouse_id: "wh-1",
        page: 2,
        pageSize: 10,
      })
    ).toEqual({
      department: "TECHNICAL",
      status: "ON_LEAVE",
      warehouse_id: "wh-1",
      page: 2,
      pageSize: 10,
    });
  });

  it("maps Axios 409 conflict and generic errors to Mutation state without faking success", () => {
    const conflictErr = {
      isAxiosError: true,
      response: {
        status: 409,
        data: { statusCode: 409, message: "Duplicate email" },
      },
    };

    expect(toMutationState(false, true, conflictErr, "Fallback")).toEqual({
      pending: false,
      error: "Duplicate email",
      fieldErrors: {},
      conflict: "Duplicate email",
    });

    expect(toMutationState(false, false, null, "Fallback")).toEqual({
      pending: false,
      error: null,
      fieldErrors: {},
      conflict: null,
    });
  });

  it("passes EmployeeProps contract to a supplied F1 Presenter", () => {
    let capturedProps: EmployeeProps | null = null;
    function MockPresenter(props: EmployeeProps) {
      capturedProps = props;
      return <div data-testid="f1-presenter">employees</div>;
    }

    const html = renderToStaticMarkup(
      <QueryClientProvider client={queryClient}>
        <EmployeesContainer Presenter={MockPresenter} />
      </QueryClientProvider>
    );

    expect(html).toContain("employees");
    expect(capturedProps).not.toBeNull();
    expect(capturedProps!.capabilities).toEqual({
      create: true,
      edit: true,
      changeStatus: true,
      uploadPhoto: false,
    });
    expect(capturedProps!.data.kind).toBe("loading");
    expect(capturedProps!.filter).toEqual({ page: 1, pageSize: 20 });
  });

  it("renders default production EmployeesContainer view for ADMIN", () => {
    const html = renderToStaticMarkup(
      <QueryClientProvider client={queryClient}>
        <EmployeesContainer />
      </QueryClientProvider>
    );

    expect(html).toContain("الموظفون");
    expect(html).toContain("إضافة موظف");
  });
});
