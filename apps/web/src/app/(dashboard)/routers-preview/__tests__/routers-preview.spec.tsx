// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { Role, type RouterDto, type UserDto } from "@alfahd/types";
import * as useRoutersModule from "@/core/query/use-routers";
import * as useProductsModule from "@/core/query/use-products";
import * as useWarehousesModule from "@/core/query/use-warehouses";
import * as useLookupModule from "@/core/query/use-employee-lookup";
import RoutersPreviewPage from "../page";

const authState: { user: UserDto | null } = { user: null };

vi.mock("@/core/auth/auth.store", () => ({
  useAuthStore: <T,>(selector: (state: { user: UserDto | null }) => T) =>
    selector(authState),
}));

vi.mock("@/core/query/use-routers", async (importOriginal) => {
  const actual = await importOriginal<typeof useRoutersModule>();
  return {
    ...actual,
    useRouters: vi.fn(),
    useCreateRouter: vi.fn(),
    useAssignRouter: vi.fn(),
    useTransitionRouter: vi.fn(),
    useUpdateRouterCondition: vi.fn(),
  };
});

vi.mock("@/core/query/use-products", async (importOriginal) => {
  const actual = await importOriginal<typeof useProductsModule>();
  return {
    ...actual,
    useProducts: vi.fn(),
  };
});

vi.mock("@/core/query/use-warehouses", async (importOriginal) => {
  const actual = await importOriginal<typeof useWarehousesModule>();
  return {
    ...actual,
    useWarehouses: vi.fn(),
  };
});

vi.mock("@/core/query/use-employee-lookup", async (importOriginal) => {
  const actual = await importOriginal<typeof useLookupModule>();
  return {
    ...actual,
    useTechniciansLookup: vi.fn(),
  };
});

afterEach(() => {
  cleanup();
});

describe("RoutersPreviewPage Integration Boundary (Issue #86)", () => {
  const mockRouters: RouterDto[] = [
    {
      id: "router-1",
      serialNumber: "SN-PREV-001",
      productId: "prod-1",
      status: "AVAILABLE",
      physicalCondition: "SERVICEABLE",
      warehouseId: "wh-1",
      externalLocation: null,
      currentHolderType: "WAREHOUSE",
      currentHolderId: "wh-1",
      notes: null,
      createdAt: "2026-03-01T10:00:00Z",
      updatedAt: "2026-03-01T10:00:00Z",
      product: { id: "prod-1", name: "TP-Link AX10", sku: "TPL-AX10", model: "AX10" },
      warehouse: { id: "wh-1", name: "المخزن الرئيسي" },
    },
  ];

  const idleMutation = () =>
    ({
      mutateAsync: vi.fn(),
      isPending: false,
    }) as unknown as ReturnType<typeof useRoutersModule.useCreateRouter>;

  beforeEach(() => {
    vi.restoreAllMocks();
    authState.user = null;

    vi.mocked(useRoutersModule.useRouters).mockReturnValue({
      data: { items: mockRouters, total: 45, page: 1, pageSize: 20, totalPages: 3 },
      routers: mockRouters,
      total: 45,
      page: 1,
      pageSize: 20,
      totalPages: 3,
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });
    vi.mocked(useRoutersModule.useCreateRouter).mockReturnValue(idleMutation());
    vi.mocked(useRoutersModule.useAssignRouter).mockReturnValue(
      idleMutation() as unknown as ReturnType<typeof useRoutersModule.useAssignRouter>
    );
    vi.mocked(useRoutersModule.useTransitionRouter).mockReturnValue(
      idleMutation() as unknown as ReturnType<typeof useRoutersModule.useTransitionRouter>
    );
    vi.mocked(useRoutersModule.useUpdateRouterCondition).mockReturnValue(
      idleMutation() as unknown as ReturnType<typeof useRoutersModule.useUpdateRouterCondition>
    );

    vi.mocked(useProductsModule.useProducts).mockReturnValue({
      data: undefined,
      products: [],
      total: 0,
      page: 1,
      pageSize: 20,
      totalPages: 0,
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });

    vi.mocked(useWarehousesModule.useWarehouses).mockReturnValue({
      data: undefined,
      warehouses: [],
      total: 0,
      page: 1,
      pageSize: 20,
      totalPages: 0,
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });

    vi.mocked(useLookupModule.useTechniciansLookup).mockReturnValue({
      technicians: [],
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });
  });

  it("allows export control only for ADMIN (disabled without real job hook) and renders single pagination", () => {
    authState.user = {
      id: "admin-1",
      email: "admin@example.invalid",
      role: Role.ADMIN,
      isActive: true,
      createdAt: "2026-01-01T00:00:00Z",
    };

    render(<RoutersPreviewPage />);

    const exportBtn = screen.getByRole("button", {
      name: "تصدير تقرير الراوترات",
    }) as HTMLButtonElement;
    expect(exportBtn.disabled).toBe(true);
    expect(
      screen.getByText(/تصدير التقارير غير مفعّل في هذا العرض حتى يتم ربط واجهة الوظائف الخلفية/)
    ).toBeTruthy();

    // Only one pagination footer exists (inside RouterTable, not duplicated)
    expect(screen.getAllByRole("button", { name: "الصفحة السابقة" })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "الصفحة التالية" })).toHaveLength(1);
  });

  it("denies report export to WAREHOUSE_STAFF while keeping router management accessible", () => {
    authState.user = {
      id: "wh-staff-1",
      email: "wh@example.invalid",
      role: Role.WAREHOUSE_STAFF,
      isActive: true,
      createdAt: "2026-01-01T00:00:00Z",
    };

    render(<RoutersPreviewPage />);

    expect(screen.getByText("SN-PREV-001")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "تصدير تقرير الراوترات" })).toBeNull();
    expect(
      screen.getByText("تصدير تقارير أجهزة الراوتر مقصور على مدير النظام (ADMIN) فقط.")
    ).toBeTruthy();
  });
});
