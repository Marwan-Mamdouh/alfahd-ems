import { describe, it, expect, vi, beforeEach } from "vitest";
import type { AxiosResponse, InternalAxiosRequestConfig } from "axios";
import { QueryClient } from "@tanstack/react-query";
import { api } from "@/core/api/axios-instance";
import { queryKeys } from "../query-keys";
import { fetchEmployeeLookup } from "@/core/api/employees";
import { mergeWarehouseManagerOptions } from "../use-employee-lookup";
import { Role } from "@alfahd/types";
import type { EmployeeLookupDto } from "@/core/api/types";

describe("Employee Lookup Query Lifecycle", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.restoreAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: {
          retry: false,
        },
      },
    });
  });

  it("fetches employee lookup and caches by query key", async () => {
    const mockTechs: EmployeeLookupDto[] = [
      {
        id: "tech-1",
        name: "Youssef Mohamed",
        role: Role.TECHNICIAN,
        status: "ACTIVE",
        isEligible: true,
        assignedWarehouseId: "warehouse-cairo",
      },
    ];

    api.defaults.adapter = async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
      return {
        data: { data: mockTechs },
        status: 200,
        statusText: "OK",
        headers: {},
        config,
      };
    };

    const params = { role: Role.TECHNICIAN, status: "ACTIVE" as const };
    const key = queryKeys.employees.lookup(params);

    const result = await queryClient.fetchQuery({
      queryKey: key,
      queryFn: () => fetchEmployeeLookup(params),
    });

    expect(result).toEqual(mockTechs);
    expect(queryClient.getQueryData(key)).toEqual(mockTechs);
  });

  it("invalidates lookup cache when employees.all is invalidated", async () => {
    const mockTechs: EmployeeLookupDto[] = [
      {
        id: "tech-1",
        name: "Youssef Mohamed",
        role: Role.TECHNICIAN,
        status: "ACTIVE",
        isEligible: true,
      },
    ];

    api.defaults.adapter = async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
      return {
        data: { data: mockTechs },
        status: 200,
        statusText: "OK",
        headers: {},
        config,
      };
    };

    const key = queryKeys.employees.lookup({ role: Role.TECHNICIAN });
    await queryClient.fetchQuery({
      queryKey: key,
      queryFn: () => fetchEmployeeLookup({ role: Role.TECHNICIAN }),
    });

    expect(queryClient.getQueryState(key)?.status).toBe("success");

    // Invalidate broad employees scope
    await queryClient.invalidateQueries({ queryKey: queryKeys.employees.all });

    const query = queryClient.getQueryCache().find({ queryKey: key });
    expect(query?.isStale()).toBe(true);
  });

  it("mergeWarehouseManagerOptions filters to ACTIVE ADMIN/WAREHOUSE_STAFF regardless of isEligible, deduplicates, and sorts by name", () => {
    const candidates: EmployeeLookupDto[] = [
      {
        id: "staff-1",
        name: "Ziad Staff",
        role: Role.WAREHOUSE_STAFF,
        status: "ACTIVE",
        isEligible: false,
      },
      {
        id: "admin-1",
        name: "Amira Admin",
        role: Role.ADMIN,
        status: "ACTIVE",
        isEligible: false,
      },
      {
        id: "admin-1",
        name: "Amira Admin",
        role: Role.ADMIN,
        status: "ACTIVE",
        isEligible: false,
      },
      {
        id: "admin-leave",
        name: "Leave Admin",
        role: Role.ADMIN,
        status: "ON_LEAVE",
        isEligible: false,
      },
      {
        id: "staff-inactive",
        name: "Inactive Staff",
        role: Role.WAREHOUSE_STAFF,
        status: "INACTIVE",
        isEligible: false,
      },
      {
        id: "tech-1",
        name: "Active Tech",
        role: Role.TECHNICIAN,
        status: "ACTIVE",
        isEligible: true,
      },
      {
        id: "cs-1",
        name: "Active CS",
        role: Role.CS,
        status: "ACTIVE",
        isEligible: false,
      },
    ];

    const result = mergeWarehouseManagerOptions(candidates);
    expect(result.map((m) => m.id)).toEqual(["admin-1", "staff-1"]);
  });
});
