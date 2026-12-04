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
      isError: false,
      error: null,
      refetch: vi.fn(),
    });
    vi.mocked(useRoutersModule.useRouterConditionHistory).mockReturnValue({
      conditionHistory: [],
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });
    vi.mocked(useRoutersModule.useRouterStatusHistory).mockReturnValue({
      statusHistory: [],
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    });

    vi.mocked(useProductsModule.useProducts).mockReturnValue({
      data: undefined,
      products: [],
      total: 0,
      page: 1,
      pageSize: 20,
      totalPages: 0,
      isLoading: false,
      isFetching: false,
      isPlaceholderData: false,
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
      isFetching: false,
      isPlaceholderData: false,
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

    vi.mocked(useWarehousesModule.useWarehouses).mockReturnValue({
      data: undefined,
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
});
