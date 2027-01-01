// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from "axios";
import { Role } from "@alfahd/types";
import { api } from "@/core/api/axios-instance";
import { useAuthStore } from "@/core/auth/auth.store";
import { queryKeys } from "@/core/query/query-keys";
import type { ProductDto } from "@/core/api/types";
import { ProductsContainer } from "../products-container";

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

describe("ProductsContainer (#76)", () => {
  let queryClient: QueryClient;

  const sampleProducts: ProductDto[] = [
    {
      id: "prod-1",
      name: "راوتر واي فاي 6",
      sku: "RTR-AX55",
      model: "Archer AX55",
      category: "راوترات",
      description: "راوتر ثنائي النطاق",
      lowStockThreshold: 5,
      isSerialized: true,
      isActive: true,
      totalStock: 18,
      isLowStock: false,
      createdAt: "2026-01-01T00:00:00Z",
      updatedAt: "2026-01-01T00:00:00Z",
    },
    {
      id: "prod-2",
      name: "كابل ألياف ضوئية",
      sku: "CBL-FBR-01",
      model: "Single Mode",
      category: "كابلات",
      description: null,
      lowStockThreshold: 10,
      isSerialized: false,
      isActive: true,
      totalStock: 4,
      isLowStock: true,
      createdAt: "2026-01-01T00:00:00Z",
      updatedAt: "2026-01-01T00:00:00Z",
    },
  ];

  function renderContainer() {
    return render(
      <QueryClientProvider client={queryClient}>
        <ProductsContainer />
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

  it("maps envelope, applies filters, and paginates with real API total", async () => {
    const requests: Array<{ url?: string; params?: Record<string, unknown> }> = [];

    api.defaults.adapter = async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
      requests.push({ url: config.url, params: config.params as Record<string, unknown> });

      if (config.url === "/products") {
        const offset = Number((config.params as { offset?: number } | undefined)?.offset ?? 0);
        const items =
          offset === 20
            ? [{ ...sampleProducts[0], id: "prod-21", name: "صنف الصفحة الثانية" }]
            : sampleProducts;
        return {
          data: { data: { items, total: 32 } },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      }

      if (config.url === "/products/prod-2") {
        return {
          data: { data: sampleProducts[1] },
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
      expect(screen.getByText("راوتر واي فاي 6")).toBeTruthy();
    });

    // Uses API total (32), not items.length (2)
    expect(screen.getByText(`${(32).toLocaleString("ar-EG")} صنف`)).toBeTruthy();
    expect(screen.getByText("صفحة 1 من 2 (الإجمالي: 32)")).toBeTruthy();

    // ADMIN sees soft-deactivation actions for active products
    expect(screen.getAllByRole("button", { name: /تعطيل صنف/ }).length).toBeGreaterThan(0);

    // Opening low-stock product detail displays real totalStock and low-stock badge
    fireEvent.click(screen.getByRole("button", { name: /عرض تفاصيل كابل ألياف ضوئية/ }));
    await waitFor(() => {
      expect(screen.getByText("مخزون منخفض")).toBeTruthy();
    });
    fireEvent.click(screen.getByRole("button", { name: /العودة للقائمة/ }));

    // Page 2 -> offset 20
    fireEvent.click(screen.getByRole("button", { name: /التالي/ }));
    await waitFor(() => {
      expect(screen.getByText("صنف الصفحة الثانية")).toBeTruthy();
    });
    expect(
      requests.some(
        (r) => r.url === "/products" && r.params?.limit === 20 && r.params?.offset === 20
      )
    ).toBe(true);

    // Search resets offset back to 0 and sends filter params
    fireEvent.change(screen.getByLabelText("البحث في الأصناف"), {
      target: { value: "AX55" },
    });
    await waitFor(() => {
      expect(
        requests.some(
          (r) =>
            r.url === "/products" &&
            r.params?.search === "AX55" &&
            r.params?.activeOnly === true &&
            r.params?.offset === 0
        )
      ).toBe(true);
    });
  });

  it("enforces role permissions: read-only CS/TECHNICIAN cannot create, edit, or deactivate", async () => {
    const calledUrls: string[] = [];

    api.defaults.adapter = async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
      calledUrls.push(`${config.method?.toUpperCase()} ${config.url}`);
      if (config.url === "/products") {
        return {
          data: { data: { items: [sampleProducts[0]], total: 1 } },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      }
      if (config.url === "/products/prod-1") {
        return {
          data: { data: sampleProducts[0] },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      }
      throw new Error(`Unexpected request: ${config.url}`);
    };

    for (const role of [Role.CS, Role.TECHNICIAN]) {
      useAuthStore.setState({
        accessToken: "test-token",
        isRestoring: false,
        user: {
          id: `user-${role}`,
          email: `${role.toLowerCase()}@alfahd.local`,
          role,
          isActive: true,
          createdAt: "2026-01-01T00:00:00Z",
        },
      });

      renderContainer();

      await waitFor(() => {
        expect(screen.getByText("راوتر واي فاي 6")).toBeTruthy();
      });

      expect(screen.queryByRole("button", { name: /إضافة صنف جديد/ })).toBeNull();
      expect(screen.queryByRole("button", { name: /تعطيل صنف/ })).toBeNull();

      // Open detail view: edit button is absent for read-only roles
      fireEvent.click(screen.getByRole("button", { name: /عرض تفاصيل راوتر واي فاي 6/ }));
      await waitFor(() => {
        expect(screen.getByText("RTR-AX55")).toBeTruthy();
      });
      expect(screen.queryByRole("button", { name: /تعديل الصنف/ })).toBeNull();
      expect(calledUrls.every((u) => u.startsWith("GET /products"))).toBe(true);

      cleanup();
      queryClient.clear();
      calledUrls.length = 0;
    }
  });

  it("creates and updates products for WAREHOUSE_STAFF, handles 409 duplicate SKU, and invalidates caches", async () => {
    let shouldConflict = true;
    let createPayload: unknown = null;
    let updatePayload: unknown = null;

    api.defaults.adapter = async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
      const method = config.method?.toUpperCase();
      if (config.url === "/products" && method === "GET") {
        return {
          data: { data: { items: [sampleProducts[0]], total: 1 } },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      }
      if (config.url === "/products/prod-1" && method === "GET") {
        return {
          data: { data: sampleProducts[0] },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      }
      if (config.url === "/products" && method === "POST") {
        createPayload = JSON.parse(config.data as string);
        if (shouldConflict) {
          throw makeAxiosError(409, "Product SKU already exists", config);
        }
        return {
          data: { data: { ...sampleProducts[0], id: "prod-new", sku: "RTR-NEW-01" } },
          status: 201,
          statusText: "Created",
          headers: {},
          config,
        };
      }
      if (config.url === "/products/prod-1" && method === "PATCH") {
        updatePayload = JSON.parse(config.data as string);
        return {
          data: { data: { ...sampleProducts[0], name: "راوتر محدث" } },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      }
      throw new Error(`Unexpected: ${method} ${config.url}`);
    };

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

    renderContainer();

    await waitFor(() => {
      expect(screen.getByText("راوتر واي فاي 6")).toBeTruthy();
    });

    // WAREHOUSE_STAFF can create
    fireEvent.click(screen.getByRole("button", { name: /إضافة صنف جديد/ }));
    fireEvent.change(screen.getByLabelText(/اسم الصنف/), { target: { value: "راوتر جديد" } });
    fireEvent.change(screen.getByLabelText(/رمز الصنف/), { target: { value: "rtr-new-01" } });
    fireEvent.change(screen.getByLabelText(/الموديل/), { target: { value: "AX73" } });
    fireEvent.change(screen.getByLabelText(/التصنيف/), { target: { value: "راوترات" } });
    fireEvent.change(screen.getByLabelText(/حد انخفاض المخزون/), { target: { value: "7" } });

    fireEvent.click(screen.getByRole("button", { name: /إضافة الصنف/ }));

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain("Product SKU already exists");
    });

    // Payload normalized SKU to uppercase and kept form open
    expect(createPayload).toEqual({
      name: "راوتر جديد",
      sku: "RTR-NEW-01",
      model: "AX73",
      category: "راوترات",
      description: null,
      lowStockThreshold: 7,
    });
    expect(screen.getByRole("heading", { name: "إضافة صنف جديد" })).toBeTruthy();

    // Retry succeeds and invalidates product + inventory + warehouses caches
    shouldConflict = false;
    const invKey = queryKeys.inventory.all;
    const whKey = queryKeys.warehouses.all;
    queryClient.setQueryData(invKey, { items: [] });
    queryClient.setQueryData(whKey, { items: [] });

    fireEvent.click(screen.getByRole("button", { name: /إضافة الصنف/ }));

    await waitFor(() => {
      expect(screen.getByText("راوتر واي فاي 6")).toBeTruthy();
    });
    expect(queryClient.getQueryState(invKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(whKey)?.isInvalidated).toBe(true);

    // Edit flow from detail view; WAREHOUSE_STAFF still cannot deactivate or reactivate
    expect(screen.queryByRole("button", { name: /تعطيل صنف/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /عرض تفاصيل راوتر واي فاي 6/ }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /تعديل الصنف/ })).toBeTruthy();
    });
    expect(screen.queryByRole("button", { name: /تعطيل الصنف/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /إعادة تفعيل الصنف/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /تعديل الصنف/ }));

    fireEvent.change(screen.getByLabelText(/اسم الصنف/), { target: { value: "راوتر محدث" } });
    fireEvent.click(screen.getByRole("button", { name: /حفظ التعديلات/ }));

    await waitFor(() => {
      expect(updatePayload).toEqual({
        name: "راوتر محدث",
        sku: "RTR-AX55",
        model: "Archer AX55",
        category: "راوترات",
        description: "راوتر ثنائي النطاق",
        lowStockThreshold: 5,
      });
    });
  });

  it("allows ADMIN to deactivate (with 409 conflict surfacing) and reactivate inactive products while refreshing selectors", async () => {
    const inactiveProduct: ProductDto = {
      ...sampleProducts[1],
      isActive: false,
      totalStock: 0,
      isLowStock: false,
    };
    let product2Active = true;
    let shouldConflictOnDeactivate = true;
    let reactivateRequestBody: unknown = "sentinel";

    api.defaults.adapter = async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
      const method = config.method?.toUpperCase();
      if (config.url === "/products" && method === "GET") {
        const activeOnly = (config.params as { activeOnly?: boolean } | undefined)?.activeOnly;
        const items = activeOnly
          ? product2Active
            ? sampleProducts
            : [sampleProducts[0]]
          : [sampleProducts[0], { ...inactiveProduct, isActive: product2Active }];
        return {
          data: { data: { items, total: items.length } },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      }
      if (config.url === "/products/prod-2" && method === "GET") {
        return {
          data: { data: { ...inactiveProduct, isActive: product2Active } },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      }
      if (config.url === "/products/prod-2" && method === "DELETE") {
        if (shouldConflictOnDeactivate) {
          throw makeAxiosError(
            409,
            "Cannot deactivate product holding active inventory (4 units in stock)",
            config
          );
        }
        product2Active = false;
        return {
          data: undefined,
          status: 204,
          statusText: "No Content",
          headers: {},
          config,
        };
      }
      if (config.url === "/products/prod-2/reactivate" && method === "POST") {
        reactivateRequestBody = config.data;
        product2Active = true;
        return {
          data: undefined,
          status: 204,
          statusText: "No Content",
          headers: {},
          config,
        };
      }
      throw new Error(`Unexpected: ${method} ${config.url}`);
    };

    renderContainer();

    await waitFor(() => {
      expect(screen.getByText("كابل ألياف ضوئية")).toBeTruthy();
    });

    // Open deactivation dialog from list and observe 409 error
    fireEvent.click(screen.getByRole("button", { name: /تعطيل صنف كابل ألياف ضوئية/ }));
    expect(screen.getByRole("dialog")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /تأكيد التعطيل/ }));
    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain("active inventory");
    });

    // Retry deactivation succeeds (204) and invalidates product, inventory, warehouse, and router caches
    shouldConflictOnDeactivate = false;
    const invKey = queryKeys.inventory.all;
    const whKey = queryKeys.warehouses.all;
    const routersKey = queryKeys.routers.all;
    queryClient.setQueryData(invKey, { items: [] });
    queryClient.setQueryData(whKey, { items: [] });
    queryClient.setQueryData(routersKey, { items: [] });

    fireEvent.click(screen.getByRole("button", { name: /تأكيد التعطيل/ }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(queryClient.getQueryState(invKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(whKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(routersKey)?.isInvalidated).toBe(true);

    // Uncheck "activeOnly" to view inactive product and reactivate it from detail view
    fireEvent.click(screen.getByLabelText("الأصناف النشطة فقط"));
    await waitFor(() => {
      expect(screen.getByText("كابل ألياف ضوئية")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /عرض تفاصيل كابل ألياف ضوئية/ }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /إعادة تفعيل الصنف/ })).toBeTruthy();
    });

    queryClient.setQueryData(invKey, { items: [] });
    queryClient.setQueryData(whKey, { items: [] });
    queryClient.setQueryData(routersKey, { items: [] });

    fireEvent.click(screen.getByRole("button", { name: /إعادة تفعيل الصنف/ }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /تعطيل الصنف/ })).toBeTruthy();
    });
    expect(reactivateRequestBody).toBeUndefined();
    expect(queryClient.getQueryState(invKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(whKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(routersKey)?.isInvalidated).toBe(true);
  });
});
