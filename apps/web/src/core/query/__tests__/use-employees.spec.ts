import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { AxiosResponse, InternalAxiosRequestConfig } from "axios";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { api } from "@/core/api/axios-instance";
import { queryKeys } from "../query-keys";
import {
  fetchEmployees,
  fetchEmployeeById,
} from "@/core/api/employees";
import {
  useCreateEmployee,
  useEmployee,
  useUpdateEmployee,
  useUpdateEmployeeStatus,
  useUploadEmployeePhoto,
} from "../use-employees";
import { Role } from "@alfahd/types";
import { createMockEmployeeDto } from "@/test/factories/employee.factory";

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

  const mockEmployee = createMockEmployeeDto({ status: "ACTIVE" });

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

  it("reads cached detail and stays disabled when id is omitted in useEmployee", () => {
    queryClient.setQueryData(queryKeys.employees.detail("emp-1"), mockEmployee);

    let withId: ReturnType<typeof useEmployee> | undefined;
    let withoutId: ReturnType<typeof useEmployee> | undefined;

    function HookProbe() {
      withId = useEmployee("emp-1");
      withoutId = useEmployee(undefined);
      return null;
    }

    renderToStaticMarkup(
      React.createElement(
        QueryClientProvider,
        { client: queryClient },
        React.createElement(HookProbe)
      )
    );

    expect(withId?.employee).toEqual(mockEmployee);
    expect(withId?.isLoading).toBe(false);
    expect(withoutId?.employee).toBeNull();
    expect(withoutId?.isLoading).toBe(false);
  });

  it("invalidates employee caches via mutation hook onSuccess callbacks", async () => {
    const listKey = queryKeys.employees.list();
    const detailKey = queryKeys.employees.detail("emp-1");
    const lookupKey = queryKeys.employees.lookup({ role: Role.TECHNICIAN });

    api.defaults.adapter = async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
      return {
        data: { data: mockEmployee },
        status: 200,
        statusText: "OK",
        headers: {},
        config,
      };
    };

    let createHook: ReturnType<typeof useCreateEmployee> | undefined;
    let updateHook: ReturnType<typeof useUpdateEmployee> | undefined;
    let statusHook: ReturnType<typeof useUpdateEmployeeStatus> | undefined;
    let photoHook: ReturnType<typeof useUploadEmployeePhoto> | undefined;

    function MutationProbe() {
      createHook = useCreateEmployee();
      updateHook = useUpdateEmployee();
      statusHook = useUpdateEmployeeStatus();
      photoHook = useUploadEmployeePhoto();
      return null;
    }

    renderToStaticMarkup(
      React.createElement(
        QueryClientProvider,
        { client: queryClient },
        React.createElement(MutationProbe)
      )
    );

    const seedCaches = () => {
      queryClient.setQueryData(listKey, {
        items: [mockEmployee],
        total: 1,
        page: 1,
        pageSize: 20,
        totalPages: 1,
      });
      queryClient.setQueryData(detailKey, mockEmployee);
      queryClient.setQueryData(lookupKey, []);
    };

    seedCaches();
    await createHook!.mutateAsync({
      name: "Omar Ali",
      email: "omar@alfahd.local",
      role: Role.TECHNICIAN,
    });
    expect(queryClient.getQueryState(listKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(lookupKey)?.isInvalidated).toBe(true);

    seedCaches();
    await updateHook!.mutateAsync({ id: "emp-1", dto: { name: "Omar Updated" } });
    expect(queryClient.getQueryState(listKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(detailKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(lookupKey)?.isInvalidated).toBe(true);

    seedCaches();
    await statusHook!.mutateAsync({
      id: "emp-1",
      dto: { status: "ON_LEAVE", reason: "Annual leave" },
    });
    expect(queryClient.getQueryState(listKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(detailKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(lookupKey)?.isInvalidated).toBe(true);

    seedCaches();
    const photoFile = new File([new Uint8Array([0xff, 0xd8, 0xff])], "photo.jpg", {
      type: "image/jpeg",
    });
    await photoHook!.mutateAsync({ id: "emp-1", file: photoFile });
    expect(queryClient.getQueryState(listKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(detailKey)?.isInvalidated).toBe(true);
  });
});
