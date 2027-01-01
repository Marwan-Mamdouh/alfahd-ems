// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from "axios";
import { Role } from "@alfahd/types";
import { api } from "@/core/api/axios-instance";
import { useAuthStore } from "@/core/auth/auth.store";
import { queryKeys } from "@/core/query/query-keys";
import type { WarehouseDto } from "@/core/api/types";
import { WarehousesContainer } from "../warehouses-container";

const originalAdapter = api.defaults.adapter;

function makeAxiosError(
  status: number,
  message: string,
  config: InternalAxiosRequestConfig
): AxiosError {
  return new AxiosError(message, "ERR_BAD_REQUEST", config, undefined, {
    status,
    statusText: String(status),
    headers: {},
    config,
    data: {
      statusCode: status,
      message,
      path: config.url ?? "",
      timestamp: "2026-01-01T00:00:00Z",
    },
  });
}

describe("WarehousesContainer (#76)", () => {
  let queryClient: QueryClient;

  const sampleWarehouses: WarehouseDto[] = [
    {
      id: "wh-1",
      name: "مخزن القاهرة الرئيسي",
      address: "مدينة نصر، القاهرة",
      latitude: 30.0444,
      longitude: 31.2357,
      geofenceRadiusMeters: 200,
      managerId: "mgr-1",
      isActive: true,
      createdAt: "2026-01-01T00:00:00Z",
      updatedAt: "2026-01-01T00:00:00Z",
    },
    {
      id: "wh-2",
      name: "مخزن الجيزة",
      address: "الدقي، الجيزة",
      latitude: 30.0385,
      longitude: 31.2122,
      geofenceRadiusMeters: 150,
      managerId: null,
      isActive: false,
      createdAt: "2026-01-01T00:00:00Z",
      updatedAt: "2026-01-01T00:00:00Z",
    },
  ];

  function renderContainer() {
    return render(
      <QueryClientProvider client={queryClient}>
        <WarehousesContainer />
      </QueryClientProvider>
    );
  }

  beforeEach(() => {
    vi.restoreAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });
    useAuthStore.setState({
      accessToken: "test-token",
      isRestoring: false,
      user: {
        id: "admin-1",
        email: "admin@alfahd.local",
        role: Role.ADMIN,
        isActive: true,
        createdAt: "2026-01-01T00:00:00Z",
      },
    });
  });

  afterEach(() => {
    cleanup();
    queryClient.clear();
    api.defaults.adapter = originalAdapter;
  });

  it("maps envelope, resolves real total, and supports offset pagination and search reset", async () => {
    const requests: Array<{ url?: string; params?: Record<string, unknown> }> = [];

    api.defaults.adapter = async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
      requests.push({ url: config.url, params: config.params as Record<string, unknown> });

      if (config.url === "/warehouses") {
        const offset = Number((config.params as { offset?: number } | undefined)?.offset ?? 0);
        const search = (config.params as { search?: string } | undefined)?.search;
        const items = search
          ? [sampleWarehouses[1]]
          : offset === 20
            ? [{ ...sampleWarehouses[1], id: "wh-21", name: "مخزن الصفحة الثانية" }]
            : sampleWarehouses;

        return {
          data: { data: { items, total: search ? 1 : 25 } },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      }

      if (config.url === "/employees/lookup") {
        return {
          data: {
            data: [
              {
                id: "mgr-1",
                name: "أحمد مدير",
                role: Role.WAREHOUSE_STAFF,
                status: "ACTIVE",
                isEligible: true,
              },
            ],
          },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      }

      throw new Error(`Unexpected request: ${config.url}`);
    };

    renderContainer();

    await waitFor(() => {
      expect(screen.getByText("مخزن القاهرة الرئيسي")).toBeTruthy();
    });

    // Uses API total (25), not items.length (2)
    expect(screen.getByText(`${(25).toLocaleString("ar-EG")} مخزن`)).toBeTruthy();
    expect(screen.getByText("صفحة 1 من 2 (إجمالي 25 مخزن)")).toBeTruthy();

    // Inactive warehouse shows "معطل" and does not expose a deactivate button
    expect(screen.getByText("معطل")).toBeTruthy();
    expect(screen.getByRole("button", { name: "تعطيل مخزن القاهرة الرئيسي" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "تعطيل مخزن الجيزة" })).toBeNull();

    // First fetch used limit=20, offset=0
    expect(requests[0]).toEqual({
      url: "/warehouses",
      params: { search: undefined, limit: 20, offset: 0 },
    });

    // Click next page -> offset=20
    fireEvent.click(screen.getByRole("button", { name: /التالي/ }));
    await waitFor(() => {
      expect(screen.getByText("مخزن الصفحة الثانية")).toBeTruthy();
    });

    expect(
      requests.some(
        (r) => r.url === "/warehouses" && r.params?.limit === 20 && r.params?.offset === 20
      )
    ).toBe(true);

    // Search resets offset back to 0
    fireEvent.change(screen.getByLabelText("البحث في المخازن"), {
      target: { value: "الجيزة" },
    });
    await waitFor(() => {
      expect(
        requests.some(
          (r) =>
            r.url === "/warehouses" &&
            r.params?.search === "الجيزة" &&
            r.params?.limit === 20 &&
            r.params?.offset === 0
        )
      ).toBe(true);
    });
  });

  it("enforces least-privilege fetches for CS (read-only) and WAREHOUSE_STAFF", async () => {
    const calledUrls: string[] = [];

    api.defaults.adapter = async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
      calledUrls.push(`${config.method?.toUpperCase()} ${config.url}`);

      if (config.url === "/warehouses") {
        return {
          data: { data: { items: [sampleWarehouses[0]], total: 1 } },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      }
      if (config.url === "/inventory/warehouses/wh-1") {
        return {
          data: {
            data: {
              items: [
                {
                  id: "inv-1",
                  warehouseId: "wh-1",
                  productId: "prod-1",
                  quantity: 12,
                  updatedAt: "2026-01-01T00:00:00Z",
                  product: {
                    id: "prod-1",
                    name: "كابل شبكة",
                    sku: "CBL-1",
                    model: "CAT6",
                    category: "كابلات",
                    lowStockThreshold: 5,
                  },
                },
              ],
              total: 1,
            },
          },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      }
      if (config.url === "/routers") {
        return {
          data: { data: { items: [], total: 0 } },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      }

      throw new Error(`Forbidden or unexpected request for CS: ${config.url}`);
    };

    useAuthStore.setState({
      accessToken: "test-token",
      isRestoring: false,
      user: {
        id: "cs-1",
        email: "cs@alfahd.local",
        role: Role.CS,
        isActive: true,
        createdAt: "2026-01-01T00:00:00Z",
      },
    });

    renderContainer();

    await waitFor(() => {
      expect(screen.getByText("مخزن القاهرة الرئيسي")).toBeTruthy();
    });

    // No admin buttons or lookup calls for CS
    expect(screen.queryByRole("button", { name: /إضافة مخزن جديد/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /تعديل بيانات/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^تعطيل / })).toBeNull();
    expect(calledUrls).not.toContain("GET /employees/lookup");

    // Open warehouse detail as CS: stock & routers allowed; staff & movements MUST NOT fire
    fireEvent.click(screen.getByRole("button", { name: /عرض تفاصيل مخزن القاهرة الرئيسي/ }));

    await waitFor(() => {
      expect(screen.getByText("كابل شبكة")).toBeTruthy();
    });

    expect(calledUrls).toContain("GET /inventory/warehouses/wh-1");
    expect(calledUrls).toContain("GET /routers");
    expect(calledUrls.some((u) => u.includes("/employees/lookup"))).toBe(false);
    expect(calledUrls.some((u) => u.includes("/inventory/movements"))).toBe(false);

    // Now test WAREHOUSE_STAFF: does not fetch manager lookup on list, but fetches staff & movements in detail
    cleanup();
    queryClient.clear();
    calledUrls.length = 0;

    useAuthStore.setState({
      accessToken: "test-token",
      isRestoring: false,
      user: {
        id: "wh-staff-1",
        email: "warehouse@alfahd.local",
        role: Role.WAREHOUSE_STAFF,
        isActive: true,
        createdAt: "2026-01-01T00:00:00Z",
      },
    });

    api.defaults.adapter = async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
      calledUrls.push(`${config.method?.toUpperCase()} ${config.url}`);
      if (config.url === "/warehouses") {
        return {
          data: { data: { items: [sampleWarehouses[0]], total: 1 } },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      }
      if (config.url === "/employees/lookup") {
        return { data: { data: [] }, status: 200, statusText: "OK", headers: {}, config };
      }
      if (
        config.url === "/inventory/warehouses/wh-1" ||
        config.url === "/inventory/movements" ||
        config.url === "/routers"
      ) {
        return {
          data: { data: { items: [], total: 0 } },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      }
      throw new Error(`Unexpected request: ${config.url}`);
    };

    renderContainer();
    await waitFor(() => {
      expect(screen.getByText("مخزن القاهرة الرئيسي")).toBeTruthy();
    });

    // Manager lookup is NOT called for WAREHOUSE_STAFF on list view
    expect(calledUrls.some((u) => u.includes("/employees/lookup"))).toBe(false);
    expect(screen.queryByRole("button", { name: /إضافة مخزن جديد/ })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /عرض تفاصيل مخزن القاهرة الرئيسي/ }));
    await waitFor(() => {
      expect(calledUrls).toContain("GET /inventory/movements");
    });
    expect(calledUrls).toContain("GET /employees/lookup");
  });

  it("submits real coordinate/geofence/manager payload and keeps form open on 409 duplicate name", async () => {
    let submittedPayload: unknown = null;
    let shouldConflict = true;

    api.defaults.adapter = async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
      if (config.url === "/warehouses" && config.method?.toUpperCase() === "GET") {
        return {
          data: { data: { items: sampleWarehouses, total: 2 } },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      }
      if (config.url === "/employees/lookup") {
        return {
          data: {
            data: [
              {
                id: "mgr-1",
                name: "أحمد مدير",
                role: Role.WAREHOUSE_STAFF,
                status: "ACTIVE",
                isEligible: true,
              },
            ],
          },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      }
      if (config.url === "/warehouses" && config.method?.toUpperCase() === "POST") {
        submittedPayload = JSON.parse(config.data as string);
        if (shouldConflict) {
          throw makeAxiosError(409, "اسم المخزن مستخدم بالفعل", config);
        }
        return {
          data: { data: { ...sampleWarehouses[0], id: "wh-new", name: "مخزن الإسكندرية" } },
          status: 201,
          statusText: "Created",
          headers: {},
          config,
        };
      }
      throw new Error(`Unexpected: ${config.method} ${config.url}`);
    };

    renderContainer();
    await waitFor(() => {
      expect(screen.getByText("مخزن القاهرة الرئيسي")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /إضافة مخزن جديد/ }));
    fireEvent.change(screen.getByLabelText(/اسم المخزن/), { target: { value: "مخزن الإسكندرية" } });
    fireEvent.change(screen.getByLabelText(/عنوان المخزن/), {
      target: { value: "سموحة، الإسكندرية" },
    });
    fireEvent.change(screen.getByLabelText(/خط العرض/), { target: { value: "31.2156" } });
    fireEvent.change(screen.getByLabelText(/خط الطول/), { target: { value: "29.9553" } });
    fireEvent.change(screen.getByLabelText(/نطاق السياج الجغرافي/), { target: { value: "250" } });

    fireEvent.click(screen.getByRole("button", { name: /إضافة المخزن/ }));

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain("اسم المخزن مستخدم بالفعل");
    });

    // Form stays open on 409 error and sent exact typed payload
    expect(screen.getByRole("heading", { name: "إضافة مخزن جديد" })).toBeTruthy();
    expect(submittedPayload).toEqual({
      name: "مخزن الإسكندرية",
      address: "سموحة، الإسكندرية",
      latitude: 31.2156,
      longitude: 29.9553,
      geofenceRadiusMeters: 250,
      managerId: null,
    });

    // Retry succeeds and invalidates caches
    shouldConflict = false;
    const invKey = queryKeys.inventory.all;
    queryClient.setQueryData(invKey, { items: [] });

    fireEvent.click(screen.getByRole("button", { name: /إضافة المخزن/ }));

    await waitFor(() => {
      expect(screen.getByText("مخزن القاهرة الرئيسي")).toBeTruthy();
    });
    expect(queryClient.getQueryState(invKey)?.isInvalidated).toBe(true);
  });

  it("preserves record and displays backend reason when warehouse deactivation returns 409", async () => {
    let conflictOnDelete = true;

    api.defaults.adapter = async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
      if (config.url === "/warehouses" && config.method?.toUpperCase() === "GET") {
        return {
          data: { data: { items: [sampleWarehouses[0]], total: 1 } },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      }
      if (config.url === "/employees/lookup") {
        return { data: { data: [] }, status: 200, statusText: "OK", headers: {}, config };
      }
      if (config.url === "/warehouses/wh-1" && config.method?.toUpperCase() === "DELETE") {
        if (conflictOnDelete) {
          throw makeAxiosError(
            409,
            "Cannot deactivate warehouse with active stock, assigned staff, or routers in custody",
            config
          );
        }
        return { data: null, status: 204, statusText: "No Content", headers: {}, config };
      }
      throw new Error(`Unexpected: ${config.method} ${config.url}`);
    };

    renderContainer();
    await waitFor(() => {
      expect(screen.getByText("مخزن القاهرة الرئيسي")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: "تعطيل مخزن القاهرة الرئيسي" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: /تأكيد التعطيل/ }));

    await waitFor(() => {
      const alert = within(dialog).getByTestId("deactivate-conflict-alert");
      expect(alert.textContent).toContain(
        "Cannot deactivate warehouse with active stock, assigned staff, or routers in custody"
      );
    });

    // Dialog remains open and record is still in list
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getAllByText("مخزن القاهرة الرئيسي").length).toBeGreaterThanOrEqual(2);

    // Dismissing dialog via cancel and reopening clears stale 409 conflict banner
    fireEvent.click(within(dialog).getByRole("button", { name: "إلغاء" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "تعطيل مخزن القاهرة الرئيسي" }));
    const reopenedDialog = screen.getByRole("dialog");
    expect(within(reopenedDialog).queryByTestId("deactivate-conflict-alert")).toBeNull();

    // When blocker is cleared, 204 closes dialog and invalidates queries
    conflictOnDelete = false;
    fireEvent.click(within(reopenedDialog).getByRole("button", { name: /تأكيد التعطيل/ }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
  });

  it("edits warehouse with numeric coordinates/geofence/manager and invalidates caches", async () => {
    let patchPayload: unknown = null;

    api.defaults.adapter = async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
      const method = config.method?.toUpperCase();
      if (config.url === "/warehouses" && method === "GET") {
        return {
          data: { data: { items: [sampleWarehouses[0]], total: 1 } },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      }
      if (config.url === "/employees/lookup") {
        return {
          data: {
            data: [
              {
                id: "mgr-1",
                name: "أحمد مدير",
                role: Role.WAREHOUSE_STAFF,
                status: "ACTIVE",
                isEligible: true,
              },
            ],
          },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      }
      if (config.url === "/warehouses/wh-1" && method === "PATCH") {
        patchPayload = JSON.parse(config.data as string);
        return {
          data: { data: { ...sampleWarehouses[0], name: "مخزن القاهرة المحدث" } },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      }
      throw new Error(`Unexpected: ${method} ${config.url}`);
    };

    renderContainer();
    await waitFor(() => {
      expect(screen.getByText("مخزن القاهرة الرئيسي")).toBeTruthy();
    });

    const invKey = queryKeys.inventory.all;
    const detailKey = queryKeys.warehouses.detail("wh-1");
    queryClient.setQueryData(invKey, { items: [] });
    queryClient.setQueryData(detailKey, sampleWarehouses[0]);

    fireEvent.click(screen.getByRole("button", { name: "تعديل بيانات مخزن القاهرة الرئيسي" }));
    fireEvent.change(screen.getByLabelText(/اسم المخزن/), {
      target: { value: "مخزن القاهرة المحدث" },
    });
    fireEvent.change(screen.getByLabelText(/نطاق السياج الجغرافي/), { target: { value: "300" } });
    fireEvent.click(screen.getByRole("button", { name: /حفظ التعديلات/ }));

    await waitFor(() => {
      expect(patchPayload).toEqual({
        name: "مخزن القاهرة المحدث",
        address: "مدينة نصر، القاهرة",
        latitude: 30.0444,
        longitude: 31.2357,
        geofenceRadiusMeters: 300,
        managerId: "mgr-1",
      });
    });

    await waitFor(() => {
      expect(screen.getByText("مخزن القاهرة الرئيسي")).toBeTruthy();
    });
    expect(queryClient.getQueryState(invKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(detailKey)?.isInvalidated).toBe(true);
  });
});
