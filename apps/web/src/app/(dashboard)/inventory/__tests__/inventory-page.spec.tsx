// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { AxiosResponse, InternalAxiosRequestConfig } from "axios";
import { Role } from "@alfahd/types";
import { api } from "@/core/api/axios-instance";
import { useAuthStore } from "@/core/auth/auth.store";
import InventoryPage from "../page";

const originalAdapter = api.defaults.adapter;

vi.mock("next/navigation", () => ({
  usePathname: () => "/inventory",
}));

function renderPage(queryClient: QueryClient) {
  return render(
    <QueryClientProvider client={queryClient}>
      <InventoryPage />
    </QueryClientProvider>
  );
}

describe("InventoryPage (#77/#89)", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({
      accessToken: "test-token",
      isRestoring: false,
      user: {
        id: "user-admin",
        email: "admin@alfahd.local",
        role: Role.ADMIN,
        isActive: true,
        createdAt: "2026-01-01T00:00:00Z",
      },
    });
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });
  });

  afterEach(() => {
    api.defaults.adapter = originalAdapter;
    useAuthStore.setState({
      user: null,
      accessToken: null,
      isRestoring: false,
    });
    cleanup();
  });

  it("displays resolved names for inactive employees and 'الاسم غير متاح' for missing references in movement history", async () => {
    api.defaults.adapter = async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
      const url = config.url ?? "";
      if (url === "/products") {
        return {
          data: { data: { items: [], total: 0 } },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      }
      if (url === "/warehouses") {
        return {
          data: { data: { items: [], total: 0 } },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      }
      if (url === "/employees/lookup") {
        return { data: { data: [] }, status: 200, statusText: "OK", headers: {}, config };
      }
      if (url === "/inventory") {
        return {
          data: { data: { items: [], total: 0 } },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      }
      if (url === "/inventory/movements") {
        return {
          data: {
            data: {
              items: [
                {
                  id: "mov-inactive",
                  productId: "prod-1",
                  warehouseId: "wh-1",
                  movementType: "INBOUND_SUPPLIER",
                  quantity: 10,
                  supplierName: "Acme",
                  technicianId: null,
                  responsibleUserId: "abcdef12-0000-4000-8000-000000000001",
                  responsibleUserName: "سارة محمود (غير نشط)",
                  technicianName: null,
                  product: { id: "prod-1", name: "كابل ألياف ضوئية", sku: "CAB-1" },
                  warehouse: { id: "wh-1", name: "المخزن الرئيسي" },
                  notes: null,
                  createdAt: "2026-01-10T10:00:00Z",
                },
                {
                  id: "mov-missing",
                  productId: "prod-2",
                  warehouseId: "wh-1",
                  movementType: "ADJUSTMENT",
                  quantity: -2,
                  supplierName: null,
                  technicianId: null,
                  responsibleUserId: "99999999-0000-4000-8000-000000000002",
                  responsibleUserName: null,
                  technicianName: null,
                  product: { id: "prod-2", name: "مقسم إشارة", sku: "SPL-2" },
                  warehouse: { id: "wh-1", name: "المخزن الرئيسي" },
                  notes: "تسوية جرد",
                  createdAt: "2026-01-09T10:00:00Z",
                },
              ],
              total: 2,
            },
          },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      }

      throw new Error(`Unexpected request: ${url}`);
    };

    renderPage(queryClient);

    fireEvent.click(screen.getByRole("button", { name: /سجل الحركات/i }));

    await waitFor(() => {
      expect(screen.getByText("سارة محمود (غير نشط)")).toBeTruthy();
    });
    expect(screen.getByText("الاسم غير متاح")).toBeTruthy();
    expect(screen.queryByText(/مستخدم \(/)).toBeNull();
  });

  it("allows CS role to view stock balances without create/move actions and blocks movements/lookup HTTP calls", async () => {
    useAuthStore.setState({
      accessToken: "test-token",
      isRestoring: false,
      user: {
        id: "user-cs",
        email: "cs@alfahd.local",
        role: Role.CS,
        isActive: true,
        createdAt: "2026-01-01T00:00:00Z",
      },
    });

    const requestedUrls: string[] = [];

    api.defaults.adapter = async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
      const url = config.url ?? "";
      requestedUrls.push(url);
      if (url === "/products") {
        return {
          data: { data: { items: [], total: 0 } },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      }
      if (url === "/warehouses") {
        return {
          data: {
            data: { items: [{ id: "wh-1", name: "مخزن المعادي", isActive: true }], total: 1 },
          },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      }
      if (url === "/inventory") {
        return {
          data: {
            data: {
              items: [
                {
                  id: "inv-1",
                  warehouseId: "wh-1",
                  productId: "prod-1",
                  quantity: 25,
                  updatedAt: "2026-01-10T10:00:00Z",
                  product: {
                    id: "prod-1",
                    name: "كابل شبكة",
                    sku: "CBL-1",
                    model: "CAT6",
                    category: "Cables",
                    lowStockThreshold: 5,
                    isSerialized: false,
                  },
                  warehouse: { id: "wh-1", name: "مخزن المعادي" },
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

      throw new Error(`Unexpected request for CS role: ${url}`);
    };

    renderPage(queryClient);

    expect(screen.queryByRole("button", { name: /إضافة صنف/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /تسجيل حركة/i })).toBeNull();
    expect(screen.queryByText("حركات المخزون")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /المخزون الحالي/i }));

    await waitFor(() => {
      expect(screen.getByText("كابل شبكة")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /سجل الحركات/i }));
    await waitFor(() => {
      expect(screen.getByText("صلاحية محدودة")).toBeTruthy();
    });

    expect(requestedUrls).not.toContain("/inventory/movements");
    expect(requestedUrls).not.toContain("/employees/lookup");
  });

  it("advances server-side offset when paginating stock balances and movements", async () => {
    const stockRequests: Array<Record<string, unknown>> = [];
    const movementRequests: Array<Record<string, unknown>> = [];

    api.defaults.adapter = async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
      const url = config.url ?? "";
      const params = (config.params as Record<string, unknown>) ?? {};

      if (url === "/products") {
        return {
          data: { data: { items: [], total: 0 } },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      }
      if (url === "/warehouses") {
        return {
          data: { data: { items: [], total: 0 } },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      }
      if (url === "/employees/lookup") {
        return { data: { data: [] }, status: 200, statusText: "OK", headers: {}, config };
      }
      if (url === "/inventory") {
        stockRequests.push(params);
        const offset = Number(params.offset ?? 0);
        return {
          data: {
            data: {
              items: [
                {
                  id: `inv-${offset}`,
                  warehouseId: "wh-1",
                  productId: `prod-${offset}`,
                  quantity: 12,
                  updatedAt: "2026-01-10T10:00:00Z",
                  product: {
                    id: `prod-${offset}`,
                    name: offset === 0 ? "صنف الصفحة الأولى" : "صنف الصفحة الثانية",
                    sku: `SKU-${offset}`,
                    model: "M1",
                    category: "Cat",
                    lowStockThreshold: 5,
                    isSerialized: false,
                  },
                  warehouse: { id: "wh-1", name: "المخزن الرئيسي" },
                },
              ],
              total: 25,
            },
          },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      }
      if (url === "/inventory/movements") {
        movementRequests.push(params);
        const offset = Number(params.offset ?? 0);
        return {
          data: {
            data: {
              items: [
                {
                  id: `mov-${offset}`,
                  productId: "prod-1",
                  warehouseId: "wh-1",
                  movementType: "INBOUND_SUPPLIER",
                  quantity: 5,
                  supplierName: "Acme",
                  technicianId: null,
                  responsibleUserId: "user-1",
                  responsibleUserName: offset === 0 ? "موظف أول" : "موظف ثاني",
                  product: { id: "prod-1", name: "كابل", sku: "C1" },
                  warehouse: { id: "wh-1", name: "المخزن الرئيسي" },
                  notes: null,
                  createdAt: "2026-01-10T10:00:00Z",
                },
              ],
              total: 25,
            },
          },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      }

      throw new Error(`Unexpected request: ${url}`);
    };

    renderPage(queryClient);

    fireEvent.click(screen.getByRole("button", { name: /المخزون الحالي/i }));
    await waitFor(() => {
      expect(screen.getByText("صنف الصفحة الأولى")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /التالي/i }));
    await waitFor(() => {
      expect(screen.getByText("صنف الصفحة الثانية")).toBeTruthy();
    });
    expect(stockRequests.some((p) => p.offset === 20 && p.limit === 20)).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: /سجل الحركات/i }));
    await waitFor(() => {
      expect(screen.getByText("موظف أول")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /التالي/i }));
    await waitFor(() => {
      expect(screen.getByText("موظف ثاني")).toBeTruthy();
    });
    expect(movementRequests.some((p) => p.offset === 20 && p.limit === 20)).toBe(true);
  });

  it("blocks generic quantity movement submission when a serialized product is selected", async () => {
    const mutationRequests: string[] = [];

    api.defaults.adapter = async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
      const url = config.url ?? "";
      if (config.method && config.method.toLowerCase() === "post") {
        mutationRequests.push(url);
      }
      if (url === "/products") {
        return {
          data: {
            data: {
              items: [
                {
                  id: "prod-router-1",
                  name: "راوتر فايبر",
                  sku: "RTR-01",
                  model: "AX3000",
                  category: "Routers",
                  description: null,
                  lowStockThreshold: 5,
                  isSerialized: true,
                  isActive: true,
                  createdAt: "2026-01-01T00:00:00Z",
                  updatedAt: "2026-01-01T00:00:00Z",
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
      if (url === "/warehouses") {
        return {
          data: {
            data: {
              items: [{ id: "wh-1", name: "المخزن الرئيسي", isActive: true }],
              total: 1,
            },
          },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      }
      if (url === "/employees/lookup") {
        return { data: { data: [] }, status: 200, statusText: "OK", headers: {}, config };
      }
      if (url === "/inventory" || url === "/inventory/movements") {
        return {
          data: { data: { items: [], total: 0 } },
          status: 200,
          statusText: "OK",
          headers: {},
          config,
        };
      }

      throw new Error(`Unexpected request: ${url}`);
    };

    renderPage(queryClient);

    fireEvent.click(screen.getByRole("button", { name: /تسجيل حركة/i }));

    await waitFor(() => {
      expect(screen.getByRole("option", { name: /راوتر فايبر/i })).toBeTruthy();
    });

    const itemSelect = screen.getByLabelText(/الصنف/i);
    fireEvent.change(itemSelect, { target: { value: "prod-router-1" } });

    expect(screen.getByText(/صنف خاضع للتتبع بالسيريال/i)).toBeTruthy();
    const submitButton = screen.getByRole("button", { name: /تسجيل الحركة/i }) as HTMLButtonElement;
    expect(submitButton.disabled).toBe(true);

    fireEvent.click(submitButton);
    expect(mutationRequests).toHaveLength(0);
  });

  it("allows TECHNICIAN read-only product catalog access without triggering warehouses, stock, movements, or lookup HTTP requests", async () => {
    useAuthStore.setState({
      accessToken: "test-token",
      isRestoring: false,
      user: {
        id: "user-tech",
        email: "tech@alfahd.local",
        role: Role.TECHNICIAN,
        isActive: true,
        createdAt: "2026-01-01T00:00:00Z",
      },
    });

    const requestedUrls: string[] = [];

    api.defaults.adapter = async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
      const url = config.url ?? "";
      requestedUrls.push(url);
      if (url === "/products") {
        return {
          data: {
            data: {
              items: [
                {
                  id: "prod-1",
                  name: "راوتر فايبر",
                  sku: "RTR-01",
                  model: "AX3000",
                  category: "Routers",
                  description: null,
                  lowStockThreshold: 5,
                  isSerialized: true,
                  isActive: true,
                  createdAt: "2026-01-01T00:00:00Z",
                  updatedAt: "2026-01-01T00:00:00Z",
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

      throw new Error(`Unexpected request for TECHNICIAN role: ${url}`);
    };

    renderPage(queryClient);

    await waitFor(() => {
      expect(screen.getByText("راوتر فايبر")).toBeTruthy();
    });

    expect(screen.queryByRole("button", { name: /المخزون الحالي/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /سجل الحركات/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /إضافة صنف/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /تسجيل حركة/i })).toBeNull();
    expect(requestedUrls).toEqual(["/products"]);
  });
});
