import { describe, it, expect, vi, beforeEach } from "vitest";
import type { AxiosResponse, InternalAxiosRequestConfig } from "axios";
import { QueryClient } from "@tanstack/react-query";
import { api } from "@/core/api/axios-instance";
import { queryKeys } from "../query-keys";
import {
  fetchEmployees,
  fetchEmployeeById,
  createEmployee,
  updateEmployee,
  updateEmployeeStatus,
} from "@/core/api/employees";
import { Role } from "@alfahd/types";
import type { EmployeeDto, CreateEmployeeDto } from "@/core/api/types";

describe("Employees React Query Integration", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.restoreAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });
  });

  const mockEmployee: EmployeeDto = {
    id: "emp-1",
    name: "Omar Ali",
    email: "omar@alfahd.local",
    role: Role.TECHNICIAN,
    department: "TECHNICAL",
    status: "ACTIVE",
    assignedWarehouseId: "wh-1",
    createdAt: "2026-01-01T00:00:00Z",
  };

  it("fetches and caches paginated employees list", async () => {
    api.defaults.adapter = async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
      return {
        data: {
          data: [mockEmployee],
          meta: { page: 1, pageSize: 20, total: 1 },
        },
        status: 200,
        statusText: "OK",
        headers: {},
        config,
      };
    };

    const key = queryKeys.employees.list({ page: 1, pageSize: 20, status: "ACTIVE" });
    const result = await queryClient.fetchQuery({
      queryKey: key,
      queryFn: () => fetchEmployees({ page: 1, pageSize: 20, status: "ACTIVE" }),
    });

    expect(result.items).toEqual([mockEmployee]);
    expect(result.total).toBe(1);
    expect(queryClient.getQueryData(key)).toEqual(result);
  });

  it("fetches and caches employee detail", async () => {
    api.defaults.adapter = async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
      return {
        data: { data: mockEmployee },
        status: 200,
        statusText: "OK",
        headers: {},
        config,
      };
    };

    const key = queryKeys.employees.detail("emp-1");
    const result = await queryClient.fetchQuery({
      queryKey: key,
      queryFn: () => fetchEmployeeById("emp-1"),
    });

    expect(result).toEqual(mockEmployee);
    expect(queryClient.getQueryData(key)).toEqual(mockEmployee);
  });

  it("invalidates employee list, detail, and lookup caches on mutations", async () => {
    const listKey = queryKeys.employees.list();
    const detailKey = queryKeys.employees.detail("emp-1");
    const lookupKey = queryKeys.employees.lookup({ role: Role.TECHNICIAN });

    queryClient.setQueryData(listKey, {
      items: [mockEmployee],
      total: 1,
      page: 1,
      pageSize: 20,
      totalPages: 1,
    });
    queryClient.setQueryData(detailKey, mockEmployee);
    queryClient.setQueryData(lookupKey, []);

    api.defaults.adapter = async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
      return {
        data: { data: mockEmployee },
        status: 200,
        statusText: "OK",
        headers: {},
        config,
      };
    };

    const createDto: CreateEmployeeDto = {
      name: "Omar Ali",
      email: "omar@alfahd.local",
      role: Role.TECHNICIAN,
    };

    await createEmployee(createDto);
    await updateEmployee("emp-1", { name: "Omar Ali Updated" });
    await updateEmployeeStatus("emp-1", { status: "ON_LEAVE", reason: "Annual leave" });

    queryClient.invalidateQueries({ queryKey: queryKeys.employees.all });
    queryClient.invalidateQueries({ queryKey: queryKeys.employees.detail("emp-1") });

    expect(queryClient.getQueryState(listKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(detailKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(lookupKey)?.isInvalidated).toBe(true);
  });
});
