// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Role, type RouterDto, type UserDto } from "@alfahd/types";
import * as useRoutersModule from "@/core/query/use-routers";
import * as useProductsModule from "@/core/query/use-products";
import * as useWarehousesModule from "@/core/query/use-warehouses";
import * as useLookupModule from "@/core/query/use-employee-lookup";
import * as useReportJobsModule from "@/core/query/use-report-jobs";
import RoutersPreviewPage from "../page";

const authState: { user: UserDto | null } = { user: null };

vi.mock("@/core/auth/auth.store", () => ({
  useAuthStore: <T,>(selector: (state: { user: UserDto | null }) => T) => selector(authState),
}));

vi.mock("@/core/query/use-routers", async (importOriginal) => {
  const actual = await importOriginal<typeof useRoutersModule>();
  return {
    ...actual,
    useRouters: vi.fn(),
    useRouter: vi.fn(),
    useCreateRouter: vi.fn(),
    useAssignRouter: vi.fn(),
    useTransitionRouter: vi.fn(),
    useUpdateRouterCondition: vi.fn(),
    useRouterAssignments: vi.fn(),
    useRouterConditionHistory: vi.fn(),
    useRouterStatusHistory: vi.fn(),
  };
});

vi.mock("@/core/query/use-products", async (importOriginal) => {
  const actual = await importOriginal<typeof useProductsModule>();
  return {
    ...actual,
    useAllProducts: vi.fn(),
  };
});

vi.mock("@/core/query/use-warehouses", async (importOriginal) => {
  const actual = await importOriginal<typeof useWarehousesModule>();
  return {
    ...actual,
    useAllWarehouses: vi.fn(),
  };
});

vi.mock("@/core/query/use-employee-lookup", async (importOriginal) => {
  const actual = await importOriginal<typeof useLookupModule>();
  return {
    ...actual,
    useTechniciansLookup: vi.fn(),
  };
});

vi.mock("@/core/query/use-report-jobs", async (importOriginal) => {
  const actual = await importOriginal<typeof useReportJobsModule>();
  return {
    ...actual,
    useRouterExport: vi.fn(),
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
      isFetching: false,
      isPlaceholderData: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });
    vi.mocked(useRoutersModule.useRouter).mockReturnValue({
      router: null,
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
    vi.mocked(useRoutersModule.useRouterAssignments).mockReturnValue({
      assignments: [],
      isLoading: false,
      isForbidden: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });
    vi.mocked(useRoutersModule.useRouterConditionHistory).mockReturnValue({
      conditionHistory: [],
      isLoading: false,
      isForbidden: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });
    vi.mocked(useRoutersModule.useRouterStatusHistory).mockReturnValue({
      statusHistory: [],
      isLoading: false,
      isForbidden: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });

    vi.mocked(useProductsModule.useAllProducts).mockReturnValue({
      products: [],
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });

    vi.mocked(useWarehousesModule.useAllWarehouses).mockReturnValue({
      warehouses: [],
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

    vi.mocked(useReportJobsModule.useRouterExport).mockReturnValue({
      jobId: null,
      job: null,
      status: null,
      isAdmin: true,
      isExporting: false,
      isDownloading: false,
      downloadError: null,
      isCompleted: false,
      isFailed: false,
      isTimedOut: false,
      error: null,
      exportRouters: vi.fn().mockResolvedValue("job-rtr-1"),
      download: vi.fn().mockResolvedValue(undefined),
      retryPolling: vi.fn(),
      reset: vi.fn(),
    });
  });

  it("allows export control only for ADMIN, wires warehouseFilter/download, and renders single pagination", async () => {
    authState.user = {
      id: "admin-1",
      email: "admin@example.invalid",
      role: Role.ADMIN,
      isActive: true,
      createdAt: "2026-01-01T00:00:00Z",
    };

    const exportRouters = vi.fn().mockResolvedValue("job-rtr-1");
    const download = vi.fn().mockResolvedValue(undefined);

    vi.mocked(useWarehousesModule.useAllWarehouses).mockReturnValue({
      warehouses: [
        {
          id: "wh-1",
          name: "المخزن الرئيسي",
          address: "Cairo",
          latitude: 30,
          longitude: 31,
          geofenceRadiusMeters: 100,
          managerId: null,
          isActive: true,
          createdAt: "2026-01-01T00:00:00Z",
          updatedAt: "2026-01-01T00:00:00Z",
        },
      ],
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });

    vi.mocked(useReportJobsModule.useRouterExport).mockReturnValue({
      jobId: "job-rtr-1",
      job: {
        id: "job-rtr-1",
        status: "COMPLETED",
        downloadUrl: "/jobs/job-rtr-1/download",
        error: null,
      },
      status: "COMPLETED",
      isAdmin: true,
      isExporting: false,
      isDownloading: false,
      downloadError: null,
      isCompleted: true,
      isFailed: false,
      isTimedOut: false,
      error: null,
      exportRouters,
      download,
      retryPolling: vi.fn(),
      reset: vi.fn(),
    });

    render(<RoutersPreviewPage />);

    const warehouseSelect = screen.getByLabelText("تصفية حسب المخزن");
    fireEvent.change(warehouseSelect, { target: { value: "wh-1" } });

    const exportBtn = screen.getByRole("button", {
      name: "تصدير تقرير الراوترات",
    }) as HTMLButtonElement;
    expect(exportBtn.disabled).toBe(false);
    await act(async () => {
      fireEvent.click(exportBtn);
    });
    expect(exportRouters).toHaveBeenCalledWith({ warehouseId: "wh-1" });

    const downloadBtn = screen.getByRole("button", { name: "تحميل التقرير" });
    await act(async () => {
      fireEvent.click(downloadBtn);
    });
    expect(download).toHaveBeenCalledWith("router-inventory-wh-1.xlsx");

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

  it("allows CS/TECHNICIAN read-only access without write controls or audit history queries", () => {
    authState.user = {
      id: "cs-1",
      email: "cs@example.invalid",
      role: Role.CS,
      isActive: true,
      createdAt: "2026-01-01T00:00:00Z",
    };

    render(<RoutersPreviewPage />);

    expect(screen.getByText("SN-PREV-001")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /تسجيل راوتر جديد/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /صرف وتخصيص لفني/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "تصدير تقرير الراوترات" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /عرض تفاصيل الراوتر SN-PREV-001/ }));

    expect(screen.getByText("صلاحية محدودة")).toBeTruthy();
    expect(useRoutersModule.useRouterAssignments).toHaveBeenLastCalledWith("router-1", {
      enabled: false,
    });
  });

  it("loads and supplies triple-audit histories from container hooks into RouterDetail for ADMIN", () => {
    authState.user = {
      id: "admin-1",
      email: "admin@example.invalid",
      role: Role.ADMIN,
      isActive: true,
      createdAt: "2026-01-01T00:00:00Z",
    };

    vi.mocked(useRoutersModule.useRouterAssignments).mockReturnValue({
      assignments: [
        {
          id: "asgn-1",
          routerId: "router-1",
          holderType: "WAREHOUSE",
          warehouseId: "wh-1",
          technicianId: null,
          assignedAt: "2026-03-01T10:00:00Z",
          releasedAt: null,
          assignedBy: "admin-1",
          notes: "سجل عهدة حقيقي من الحاوية",
        },
      ],
      isLoading: false,
      isForbidden: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });

    render(<RoutersPreviewPage />);

    fireEvent.click(screen.getByRole("button", { name: /عرض تفاصيل الراوتر SN-PREV-001/ }));

    expect(useRoutersModule.useRouterAssignments).toHaveBeenLastCalledWith("router-1", {
      enabled: true,
    });
    expect(useRoutersModule.useRouterConditionHistory).toHaveBeenLastCalledWith("router-1", {
      enabled: true,
    });
    expect(useRoutersModule.useRouterStatusHistory).toHaveBeenLastCalledWith("router-1", {
      enabled: true,
    });
    expect(screen.getByText("سجل عهدة حقيقي من الحاوية")).toBeTruthy();
  });

  it("surfaces mid-job polling error instead of spinning and retries polling without re-enqueuing", async () => {
    authState.user = {
      id: "admin-1",
      email: "admin@example.invalid",
      role: Role.ADMIN,
      isActive: true,
      createdAt: "2026-01-01T00:00:00Z",
    };

    const exportRouters = vi.fn().mockResolvedValue("job-rtr-err");
    const retryPolling = vi.fn();

    vi.mocked(useReportJobsModule.useRouterExport).mockReturnValue({
      jobId: "job-rtr-err",
      job: {
        id: "job-rtr-err",
        status: "RUNNING",
        downloadUrl: null,
        error: null,
      },
      status: "RUNNING",
      isAdmin: true,
      isExporting: false,
      isDownloading: false,
      downloadError: null,
      isCompleted: false,
      isFailed: false,
      isTimedOut: false,
      error: "Job not found or has expired.",
      exportRouters,
      download: vi.fn(),
      retryPolling,
      reset: vi.fn(),
    });

    render(<RoutersPreviewPage />);

    expect(screen.getByText("فشل تجهيز التقرير (FAILED)")).toBeTruthy();
    expect(screen.getByText("Job not found or has expired.")).toBeTruthy();

    const retryBtn = screen.getByRole("button", { name: /إعادة المحاولة/ });
    await act(async () => {
      fireEvent.click(retryBtn);
    });

    expect(retryPolling).toHaveBeenCalledTimes(1);
    expect(exportRouters).not.toHaveBeenCalled();
  });

  it("filters inactive serialized SKUs from onboarding selector while keeping historical labels visible", () => {
    authState.user = {
      id: "wh-staff-1",
      email: "wh@example.invalid",
      role: Role.WAREHOUSE_STAFF,
      isActive: true,
      createdAt: "2026-01-01T00:00:00Z",
    };

    vi.mocked(useProductsModule.useAllProducts).mockReturnValue({
      products: [
        {
          id: "prod-active",
          name: "Active Router AX3000",
          sku: "RTR-ACT-1",
          model: "AX3000",
          category: "ROUTERS",
          description: null,
          lowStockThreshold: 5,
          isSerialized: true,
          isActive: true,
          createdAt: "2026-01-01T00:00:00Z",
          updatedAt: "2026-01-01T00:00:00Z",
        },
        {
          id: "prod-inactive",
          name: "Legacy Discontinued Router",
          sku: "RTR-LEG-0",
          model: "LEG-1",
          category: "ROUTERS",
          description: null,
          lowStockThreshold: 5,
          isSerialized: true,
          isActive: false,
          createdAt: "2026-01-01T00:00:00Z",
          updatedAt: "2026-01-01T00:00:00Z",
        },
      ],
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });

    vi.mocked(useWarehousesModule.useAllWarehouses).mockReturnValue({
      warehouses: [
        {
          id: "wh-inactive",
          name: "المخزن القديم المؤرشف",
          address: "Giza",
          latitude: 30,
          longitude: 31,
          geofenceRadiusMeters: 100,
          managerId: null,
          isActive: false,
          createdAt: "2026-01-01T00:00:00Z",
          updatedAt: "2026-01-01T00:00:00Z",
        },
      ],
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });

    const historicalRouters: RouterDto[] = [
      {
        id: "router-hist-1",
        serialNumber: "SN-HIST-999",
        productId: "prod-inactive",
        status: "DECOMMISSIONED",
        physicalCondition: "DAMAGED",
        warehouseId: "wh-inactive",
        externalLocation: null,
        currentHolderType: null,
        currentHolderId: null,
        notes: null,
        createdAt: "2026-01-01T00:00:00Z",
        updatedAt: "2026-01-01T00:00:00Z",
      },
    ];

    vi.mocked(useRoutersModule.useRouters).mockReturnValue({
      data: { items: historicalRouters, total: 1, page: 1, pageSize: 20, totalPages: 1 },
      routers: historicalRouters,
      total: 1,
      page: 1,
      pageSize: 20,
      totalPages: 1,
      isLoading: false,
      isFetching: false,
      isPlaceholderData: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });

    render(<RoutersPreviewPage />);

    // Historical row resolves labels for inactive product and inactive warehouse
    const table = screen.getByRole("table");
    expect(table.textContent).toContain("Legacy Discontinued Router");
    expect(table.textContent).toContain("المخزن القديم المؤرشف");

    // Open onboarding form and verify inactive product & warehouse are excluded
    fireEvent.click(screen.getByRole("button", { name: /تسجيل راوتر جديد/ }));
    const productSelect = screen.getByLabelText("نوع وموديل الراوتر (كتالوج المنتجات) *");
    expect(productSelect.textContent).toContain("Active Router AX3000");
    expect(productSelect.textContent).not.toContain("Legacy Discontinued Router");

    const warehouseSelect = screen.getByLabelText("المخزن المستلم *");
    expect(warehouseSelect.textContent).not.toContain("المخزن القديم المؤرشف");
  });

  it("passes physicalCondition and productId filters to useRouters and resets page to 1", () => {
    authState.user = {
      id: "admin-1",
      email: "admin@example.invalid",
      role: Role.ADMIN,
      isActive: true,
      createdAt: "2026-01-01T00:00:00Z",
    };

    vi.mocked(useProductsModule.useAllProducts).mockReturnValue({
      products: [
        {
          id: "prod-filter-1",
          name: "Router Model X",
          sku: "RTR-MOD-X",
          model: "X",
          category: "ROUTERS",
          description: null,
          lowStockThreshold: 5,
          isSerialized: true,
          isActive: true,
          createdAt: "2026-01-01T00:00:00Z",
          updatedAt: "2026-01-01T00:00:00Z",
        },
      ],
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });

    render(<RoutersPreviewPage />);

    fireEvent.click(screen.getByRole("button", { name: "الصفحة التالية" }));
    expect(useRoutersModule.useRouters).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 2, limit: 20 })
    );

    const conditionSelect = screen.getByLabelText("تصفية حسب الحالة الفيزيائية");
    fireEvent.change(conditionSelect, { target: { value: "DAMAGED" } });

    expect(useRoutersModule.useRouters).toHaveBeenLastCalledWith(
      expect.objectContaining({ physicalCondition: "DAMAGED", page: 1, limit: 20 })
    );

    fireEvent.click(screen.getByRole("button", { name: "الصفحة التالية" }));
    const productSelect = screen.getByLabelText("تصفية حسب الموديل");
    fireEvent.change(productSelect, { target: { value: "prod-filter-1" } });

    expect(useRoutersModule.useRouters).toHaveBeenLastCalledWith(
      expect.objectContaining({
        physicalCondition: "DAMAGED",
        productId: "prod-filter-1",
        page: 1,
        limit: 20,
      })
    );
  });

  it("surfaces product/warehouse lookup errors with retry instead of silent empty selectors", () => {
    authState.user = {
      id: "admin-1",
      email: "admin@example.invalid",
      role: Role.ADMIN,
      isActive: true,
      createdAt: "2026-01-01T00:00:00Z",
    };

    const refetchProducts = vi.fn();
    const refetchWarehouses = vi.fn();

    vi.mocked(useProductsModule.useAllProducts).mockReturnValue({
      products: [],
      isLoading: false,
      isError: true,
      error: "فشل تحميل كتالوج المنتجات",
      refetch: refetchProducts,
    });
    vi.mocked(useWarehousesModule.useAllWarehouses).mockReturnValue({
      warehouses: [],
      isLoading: false,
      isError: true,
      error: "فشل تحميل المخازن",
      refetch: refetchWarehouses,
    });

    render(<RoutersPreviewPage />);

    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain("فشل تحميل كتالوج المنتجات");

    fireEvent.click(screen.getByRole("button", { name: "إعادة المحاولة" }));
    expect(refetchProducts).toHaveBeenCalledTimes(1);
    expect(refetchWarehouses).toHaveBeenCalledTimes(1);
  });

  it("submits explicit isNewReceipt=true and isNewReceipt=false onboarding payloads", async () => {
    authState.user = {
      id: "wh-staff-1",
      email: "wh@example.invalid",
      role: Role.WAREHOUSE_STAFF,
      isActive: true,
      createdAt: "2026-01-01T00:00:00Z",
    };

    const mutateAsync = vi.fn().mockResolvedValue(mockRouters[0]);
    vi.mocked(useRoutersModule.useCreateRouter).mockReturnValue({
      mutateAsync,
      isPending: false,
    } as unknown as ReturnType<typeof useRoutersModule.useCreateRouter>);

    vi.mocked(useProductsModule.useAllProducts).mockReturnValue({
      products: [
        {
          id: "prod-1",
          name: "TP-Link AX10",
          sku: "TPL-AX10",
          model: "AX10",
          category: "ROUTERS",
          description: null,
          lowStockThreshold: 5,
          isSerialized: true,
          isActive: true,
          createdAt: "2026-01-01T00:00:00Z",
          updatedAt: "2026-01-01T00:00:00Z",
        },
      ],
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });

    vi.mocked(useWarehousesModule.useAllWarehouses).mockReturnValue({
      warehouses: [
        {
          id: "wh-1",
          name: "المخزن الرئيسي",
          address: "Cairo",
          latitude: 30,
          longitude: 31,
          geofenceRadiusMeters: 100,
          managerId: null,
          isActive: true,
          createdAt: "2026-01-01T00:00:00Z",
          updatedAt: "2026-01-01T00:00:00Z",
        },
      ],
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });

    render(<RoutersPreviewPage />);

    // 1. New receipt (isNewReceipt: true)
    fireEvent.click(screen.getByRole("button", { name: /تسجيل راوتر جديد/ }));
    fireEvent.change(screen.getByLabelText("الرقم التسلسلي (Serial Number) *"), {
      target: { value: "SN-NEW-001" },
    });
    fireEvent.change(screen.getByLabelText("نوع وموديل الراوتر (كتالوج المنتجات) *"), {
      target: { value: "prod-1" },
    });
    fireEvent.change(screen.getByLabelText("المخزن المستلم *"), {
      target: { value: "wh-1" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "تسجيل الراوتر" }));
    });
    expect(mutateAsync).toHaveBeenLastCalledWith(
      expect.objectContaining({
        serialNumber: "SN-NEW-001",
        isNewReceipt: true,
      })
    );

    // 2. Existing stock registration (isNewReceipt: false)
    fireEvent.click(screen.getByRole("button", { name: /تسجيل راوتر جديد/ }));
    fireEvent.click(screen.getByRole("button", { name: /تسجيل من رصيد المخزن الحالي/ }));
    fireEvent.change(screen.getByLabelText("الرقم التسلسلي (Serial Number) *"), {
      target: { value: "SN-EXIST-002" },
    });
    fireEvent.change(screen.getByLabelText("نوع وموديل الراوتر (كتالوج المنتجات) *"), {
      target: { value: "prod-1" },
    });
    fireEvent.change(screen.getByLabelText("المخزن المستلم *"), {
      target: { value: "wh-1" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "تسجيل الراوتر" }));
    });
    expect(mutateAsync).toHaveBeenLastCalledWith(
      expect.objectContaining({
        serialNumber: "SN-EXIST-002",
        isNewReceipt: false,
      })
    );
  });

  it("displays resolved currentHolderName and historical audit names for inactive people, falling back only when unresolved", () => {
    authState.user = {
      id: "admin-1",
      email: "admin@example.invalid",
      role: Role.ADMIN,
      isActive: true,
      createdAt: "2026-01-01T00:00:00Z",
    };

    const assignedRouter: RouterDto = {
      id: "router-hist-tech",
      serialNumber: "SN-TECH-HIST-001",
      productId: "prod-1",
      status: "ASSIGNED_TO_TECHNICIAN",
      physicalCondition: "SERVICEABLE",
      warehouseId: null,
      externalLocation: null,
      currentHolderType: "TECHNICIAN",
      currentHolderId: "inactive-tech-1",
      currentHolderName: "فني سابق متقاعد",
      notes: null,
      createdAt: "2026-02-01T10:00:00Z",
      updatedAt: "2026-02-02T10:00:00Z",
      product: { id: "prod-1", name: "TP-Link AX10", sku: "TPL-AX10", model: "AX10" },
      warehouse: null,
    };

    vi.mocked(useRoutersModule.useRouters).mockReturnValue({
      data: { items: [assignedRouter], total: 1, page: 1, pageSize: 20, totalPages: 1 },
      routers: [assignedRouter],
      total: 1,
      page: 1,
      pageSize: 20,
      totalPages: 1,
      isLoading: false,
      isFetching: false,
      isPlaceholderData: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });

    vi.mocked(useRoutersModule.useRouter).mockReturnValue({
      router: assignedRouter,
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });

    vi.mocked(useRoutersModule.useRouterAssignments).mockReturnValue({
      assignments: [
        {
          id: "asgn-hist-1",
          routerId: assignedRouter.id,
          holderType: "TECHNICIAN",
          warehouseId: null,
          technicianId: "inactive-tech-1",
          technicianName: "فني سابق متقاعد",
          assignedBy: "inactive-admin-1",
          assignedByName: "مدير مخزن سابق",
          assignedAt: "2026-02-01T10:00:00Z",
          releasedAt: null,
          notes: "عهدة تاريخية",
        },
      ],
      isLoading: false,
      isForbidden: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });

    vi.mocked(useRoutersModule.useRouterConditionHistory).mockReturnValue({
      conditionHistory: [
        {
          id: "cond-hist-1",
          routerId: assignedRouter.id,
          fromCondition: "SERVICEABLE",
          toCondition: "UNDER_REPAIR",
          fromWarehouseId: "wh-old",
          fromWarehouseName: "المخزن القديم",
          toWarehouseId: null,
          toWarehouseName: null,
          externalLocation: "مركز الصيانة الخارجي",
          reason: "عطل في الباور",
          changedBy: "inactive-staff-1",
          changedByName: "أمين مخزن سابق",
          createdAt: "2026-02-02T10:00:00Z",
        },
      ],
      isLoading: false,
      isForbidden: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });

    vi.mocked(useRoutersModule.useRouterStatusHistory).mockReturnValue({
      statusHistory: [
        {
          id: "status-hist-1",
          routerId: assignedRouter.id,
          fromStatus: "AVAILABLE",
          toStatus: "ASSIGNED_TO_TECHNICIAN",
          reason: "صرف ميداني",
          changedBy: "missing-user-1",
          changedByName: null,
          createdAt: "2026-02-01T10:00:00Z",
        },
      ],
      isLoading: false,
      isForbidden: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });

    render(<RoutersPreviewPage />);

    // List row shows resolved technician name even without active lookup entry
    expect(screen.getByText("فني سابق متقاعد")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /عرض تفاصيل الراوتر SN-TECH-HIST-001/ }));

    // Detail + Assignment tab show resolved historical technician & actor names
    expect(screen.getAllByText("فني سابق متقاعد").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("مدير مخزن سابق")).toBeTruthy();

    // Condition tab shows inactive warehouse & actor names
    fireEvent.click(screen.getByRole("tab", { name: /سجل الحالة الفيزيائية والموقع/ }));
    expect(screen.getByText("المخزن القديم")).toBeTruthy();
    expect(screen.getByText("أمين مخزن سابق")).toBeTruthy();

    // Status tab shows fallback only when changedByName is null
    fireEvent.click(screen.getByRole("tab", { name: /سجل دورة الحياة/ }));
    expect(screen.getByText("صرف ميداني")).toBeTruthy();
    expect(screen.getByText("الاسم غير متاح")).toBeTruthy();
  });

  it("gates technician lookup and warehouse lookup by role so CS and TECHNICIAN avoid unauthorized queries", () => {
    authState.user = {
      id: "tech-1",
      email: "tech@example.invalid",
      role: Role.TECHNICIAN,
      isActive: true,
      createdAt: "2026-01-01T00:00:00Z",
    };

    render(<RoutersPreviewPage />);

    expect(useWarehousesModule.useAllWarehouses).toHaveBeenLastCalledWith({ enabled: false });
    expect(useLookupModule.useTechniciansLookup).toHaveBeenLastCalledWith(undefined, {
      enabled: false,
    });
  });

  it("wires 409 assign conflict, lifecycle transition, and external repair condition payloads cleanly", async () => {
    authState.user = {
      id: "wh-staff-1",
      email: "wh@example.invalid",
      role: Role.WAREHOUSE_STAFF,
      isActive: true,
      createdAt: "2026-01-01T00:00:00Z",
    };

    const assignMutateAsync = vi.fn().mockRejectedValue({
      isAxiosError: true,
      response: { status: 409, data: { message: "Router is already assigned to another technician" } },
    });
    const transitionMutateAsync = vi.fn().mockResolvedValue(mockRouters[0]);
    const conditionMutateAsync = vi.fn().mockResolvedValue(mockRouters[0]);

    vi.mocked(useRoutersModule.useAssignRouter).mockReturnValue({
      mutateAsync: assignMutateAsync,
      isPending: false,
    } as unknown as ReturnType<typeof useRoutersModule.useAssignRouter>);
    vi.mocked(useRoutersModule.useTransitionRouter).mockReturnValue({
      mutateAsync: transitionMutateAsync,
      isPending: false,
    } as unknown as ReturnType<typeof useRoutersModule.useTransitionRouter>);
    vi.mocked(useRoutersModule.useUpdateRouterCondition).mockReturnValue({
      mutateAsync: conditionMutateAsync,
      isPending: false,
    } as unknown as ReturnType<typeof useRoutersModule.useUpdateRouterCondition>);

    vi.mocked(useLookupModule.useTechniciansLookup).mockReturnValue({
      technicians: [
        {
          id: "tech-active-1",
          name: "أحمد الفني",
          role: Role.TECHNICIAN,
          status: "ACTIVE",
          isEligible: true,
          assignedWarehouseId: "wh-1",
        },
      ],
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });

    vi.mocked(useWarehousesModule.useAllWarehouses).mockReturnValue({
      warehouses: [
        {
          id: "wh-1",
          name: "المخزن الرئيسي",
          address: "Cairo",
          latitude: 30,
          longitude: 31,
          geofenceRadiusMeters: 100,
          managerId: null,
          isActive: true,
          createdAt: "2026-01-01T00:00:00Z",
          updatedAt: "2026-01-01T00:00:00Z",
        },
      ],
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });

    const returnedRouter: RouterDto = {
      ...mockRouters[0],
      id: "router-returned",
      serialNumber: "SN-RET-002",
      status: "RETURNED",
    };

    vi.mocked(useRoutersModule.useRouters).mockReturnValue({
      data: {
        items: [mockRouters[0], returnedRouter],
        total: 2,
        page: 1,
        pageSize: 20,
        totalPages: 1,
      },
      routers: [mockRouters[0], returnedRouter],
      total: 2,
      page: 1,
      pageSize: 20,
      totalPages: 1,
      isLoading: false,
      isFetching: false,
      isPlaceholderData: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });

    vi.mocked(useRoutersModule.useRouter).mockImplementation((id) => ({
      router: id === "router-returned" ? returnedRouter : mockRouters[0],
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    }));

    render(<RoutersPreviewPage />);

    // 1. Open details for AVAILABLE router -> condition dialog -> submit external repair
    fireEvent.click(screen.getByRole("button", { name: /عرض تفاصيل الراوتر SN-PREV-001/ }));
    fireEvent.click(screen.getByRole("button", { name: /تعديل الحالة والموقع/ }));
    fireEvent.change(screen.getByLabelText("الحالة الفيزيائية الجديدة *"), {
      target: { value: "UNDER_REPAIR" },
    });
    fireEvent.click(screen.getByRole("button", { name: "موقع صيانة خارجي" }));
    fireEvent.change(screen.getByLabelText("وصف الموقع الخارجي *"), {
      target: { value: "مركز الصيانة الخارجي" },
    });
    fireEvent.change(
      screen.getByLabelText("سبب التعديل أو تقرير الفحص (مطلوب للتدقيق الرقابي) *"),
      {
        target: { value: "فحص وإصلاح البوردة" },
      }
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "حفظ التعديل" }));
    });
    expect(conditionMutateAsync).toHaveBeenCalledWith({
      id: "router-1",
      dto: {
        physicalCondition: "UNDER_REPAIR",
        warehouseId: undefined,
        externalLocation: "مركز الصيانة الخارجي",
        reason: "فحص وإصلاح البوردة",
      },
    });

    // 2. Open assignment form -> submit -> 409 error surfaced cleanly
    fireEvent.click(screen.getByRole("button", { name: /صرف وتخصيص للفني/ }));
    fireEvent.change(screen.getByLabelText("الفني المستلم (المسؤول عن العهدة) *"), {
      target: { value: "tech-active-1" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "تأكيد الصرف والتسليم" }));
    });
    expect(assignMutateAsync).toHaveBeenCalledWith({
      id: "router-1",
      dto: { technicianId: "tech-active-1", notes: undefined },
    });
    expect(screen.getByText("Router is already assigned to another technician")).toBeTruthy();

    // 3. Navigate back to list -> open RETURNED router -> submit DAMAGED transition with mandatory reason
    fireEvent.click(screen.getByRole("button", { name: "العودة" }));
    fireEvent.click(screen.getByRole("button", { name: "الرجوع لقائمة الأجهزة" }));
    fireEvent.click(screen.getByRole("button", { name: /عرض تفاصيل الراوتر SN-RET-002/ }));
    fireEvent.click(screen.getByRole("button", { name: /تغيير حالة الدورة/ }));
    fireEvent.change(screen.getByLabelText("الحالة الجديدة المستهدفة *"), {
      target: { value: "DAMAGED" },
    });
    fireEvent.change(
      screen.getByLabelText("سبب الانتقال التشغيلي (مطلوب للتدقيق الرقابي) *"),
      {
        target: { value: "تلف مزود الطاقة" },
      }
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "تأكيد تغيير الحالة" }));
    });
    expect(transitionMutateAsync).toHaveBeenCalledWith({
      id: "router-returned",
      dto: {
        status: "DAMAGED",
        reason: "تلف مزود الطاقة",
        targetWarehouseId: undefined,
        notes: undefined,
      },
    });
  });
});
