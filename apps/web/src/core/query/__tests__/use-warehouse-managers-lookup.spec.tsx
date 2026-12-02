// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import type { ReactNode } from "react";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { AxiosResponse, InternalAxiosRequestConfig } from "axios";
import { Role } from "@alfahd/types";
import { api } from "@/core/api/axios-instance";
import type { EmployeeLookupDto, EmployeeLookupQueryDto } from "@/core/api/types";
import { useWarehouseManagersLookup } from "../use-employee-lookup";

describe("useWarehouseManagersLookup", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.restoreAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });
  });

  function createWrapper() {
    return function Wrapper({ children }: { children: ReactNode }) {
      return (
        <QueryClientProvider client={queryClient}>
          {children}
        </QueryClientProvider>
      );
    };
  }

  it("queries ACTIVE ADMIN and WAREHOUSE_STAFF, merges and sorts results while ignoring isEligible", async () => {
    const recordedRequests: Array<{ url?: string; params?: EmployeeLookupQueryDto }> = [];

    const adminUsers: EmployeeLookupDto[] = [
      {
        id: "admin-1",
        name: "Zainab Admin",
        role: Role.ADMIN,
        status: "ACTIVE",
        isEligible: false,
      },
    ];
    const staffUsers: EmployeeLookupDto[] = [
      {
        id: "staff-1",
        name: "Adel Staff",
        role: Role.WAREHOUSE_STAFF,
        status: "ACTIVE",
        isEligible: false,
      },
    ];

    api.defaults.adapter = async (
      config: InternalAxiosRequestConfig
    ): Promise<AxiosResponse> => {
      const params = config.params as EmployeeLookupQueryDto | undefined;
      recordedRequests.push({ url: config.url, params });
      const data = params?.role === Role.ADMIN ? adminUsers : staffUsers;
      return {
        data: { data },
        status: 200,
        statusText: "OK",
        headers: {},
        config,
      };
    };

    const { result } = renderHook(() => useWarehouseManagersLookup("  del "), {
      wrapper: createWrapper(),
    });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(recordedRequests).toHaveLength(2);
    expect(recordedRequests).toEqual(
      expect.arrayContaining([
        {
          url: "/employees/lookup",
          params: { role: Role.ADMIN, status: "ACTIVE", limit: 100, q: "del" },
        },
        {
          url: "/employees/lookup",
          params: {
            role: Role.WAREHOUSE_STAFF,
            status: "ACTIVE",
            limit: 100,
            q: "del",
          },
        },
      ])
    );
    expect(result.current.isError).toBe(false);
    expect(result.current.managers.map((m) => m.id)).toEqual([
      "staff-1",
      "admin-1",
    ]);
  });

  it("fires zero requests when enabled is false", () => {
    const adapterSpy = vi.fn();
    api.defaults.adapter = adapterSpy;

    const { result } = renderHook(
      () => useWarehouseManagersLookup(undefined, { enabled: false }),
      { wrapper: createWrapper() }
    );

    expect(adapterSpy).not.toHaveBeenCalled();
    expect(result.current.managers).toEqual([]);
    expect(result.current.isLoading).toBe(false);
  });
});
