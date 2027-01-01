// @vitest-environment jsdom
import { createElement, type ReactNode } from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  AxiosError,
  AxiosHeaders,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from "axios";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor, act } from "@testing-library/react";
import { api } from "@/core/api/axios-instance";
import { queryKeys } from "../query-keys";
import { fetchRouters, fetchRouterById, createRouter, assignRouter } from "@/core/api/routers";
import {
  extractErrorMessage,
  useAssignRouter,
  useTransitionRouter,
  useUpdateRouterCondition,
  useRouterAssignments,
  useRouterConditionHistory,
  useRouterStatusHistory,
} from "../use-routers";
import type { RouterDto, CreateRouterDto, AssignRouterDto } from "@/core/api/types";

describe("Routers React Query Integration", () => {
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

  function createWrapper() {
    return function Wrapper({ children }: { children: ReactNode }) {
      return createElement(QueryClientProvider, { client: queryClient }, children);
    };
  }

  const mockRouter: RouterDto = {
    id: "router-1",
    serialNumber: "TPL-2026-00001",
    productId: "prod-1",
    status: "AVAILABLE",
    physicalCondition: "SERVICEABLE",
    warehouseId: "wh-1",
    externalLocation: null,
    currentHolderType: "WAREHOUSE",
    currentHolderId: "wh-1",
    notes: "Initial receipt",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    product: {
      id: "prod-1",
      name: "TP-Link Archer C6",
      sku: "RTR-TPL-C6",
      model: "Archer C6",
    },
    warehouse: {
      id: "wh-1",
      name: "Alexandria Depot",
    },
  };

  it("fetches and caches routers list", async () => {
    api.defaults.adapter = async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
      return {
        data: { data: { items: [mockRouter], total: 1 } },
        status: 200,
        statusText: "OK",
        headers: {},
        config,
      };
    };

    const key = queryKeys.routers.list();
    const result = await queryClient.fetchQuery({
      queryKey: key,
      queryFn: () => fetchRouters(),
    });

    expect(result.items).toEqual([mockRouter]);
    expect(queryClient.getQueryData(key)).toEqual(result);
  });

  it("fetches and caches router detail", async () => {
    api.defaults.adapter = async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
      return {
        data: { data: mockRouter },
        status: 200,
        statusText: "OK",
        headers: {},
        config,
      };
    };

    const key = queryKeys.routers.detail("router-1");
    const result = await queryClient.fetchQuery({
      queryKey: key,
      queryFn: () => fetchRouterById("router-1"),
    });

    expect(result).toEqual(mockRouter);
    expect(queryClient.getQueryData(key)).toEqual(mockRouter);
  });

  it("invalidates routers, warehouse, inventory, and product caches on create", async () => {
    const listKey = queryKeys.routers.list();
    const whKey = queryKeys.warehouses.all;
    const invKey = queryKeys.inventory.all;
    const movementsKey = queryKeys.inventory.movements();
    const prodKey = queryKeys.products.all;

    queryClient.setQueryData(listKey, { items: [mockRouter], total: 1 });
    queryClient.setQueryData(whKey, { items: [] });
    queryClient.setQueryData(invKey, { items: [] });
    queryClient.setQueryData(movementsKey, { items: [] });
    queryClient.setQueryData(prodKey, { items: [] });

    api.defaults.adapter = async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
      return {
        data: { data: mockRouter },
        status: 201,
        statusText: "Created",
        headers: {},
        config,
      };
    };

    const createDto: CreateRouterDto = {
      serialNumber: "TPL-2026-00002",
      productId: "prod-1",
      warehouseId: "wh-1",
      isNewReceipt: true,
    };

    await createRouter(createDto);

    // Mimic useCreateRouter onSuccess:
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.routers.all }),
      queryClient.invalidateQueries({ queryKey: queryKeys.warehouses.all }),
      queryClient.invalidateQueries({ queryKey: queryKeys.inventory.all }),
      queryClient.invalidateQueries({ queryKey: queryKeys.products.all }),
    ]);

    expect(queryClient.getQueryState(listKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(whKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(invKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(movementsKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(prodKey)?.isInvalidated).toBe(true);
  });

  it("invalidates routers, warehouse, and inventory caches on assign", async () => {
    const listKey = queryKeys.routers.list();
    const whKey = queryKeys.warehouses.all;
    const invKey = queryKeys.inventory.all;

    queryClient.setQueryData(listKey, { items: [mockRouter], total: 1 });
    queryClient.setQueryData(whKey, { items: [] });
    queryClient.setQueryData(invKey, { items: [] });

    api.defaults.adapter = async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
      return {
        data: { data: { ...mockRouter, status: "ASSIGNED_TO_TECHNICIAN" } },
        status: 200,
        statusText: "OK",
        headers: {},
        config,
      };
    };

    const assignDto: AssignRouterDto = {
      technicianId: "tech-1",
      notes: "Field assignment",
    };

    await assignRouter("router-1", assignDto);

    // Mimic useAssignRouter onSuccess:
    await queryClient.invalidateQueries({ queryKey: queryKeys.routers.all });
    await queryClient.invalidateQueries({ queryKey: queryKeys.warehouses.all });
    await queryClient.invalidateQueries({ queryKey: queryKeys.inventory.all });

    expect(queryClient.getQueryState(listKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(whKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(invKey)?.isInvalidated).toBe(true);
  });

  it("invalidates routers, histories, warehouse, and inventory caches on transition", async () => {
    const listKey = queryKeys.routers.list();
    const detailKey = queryKeys.routers.detail("router-1");
    const statusHistKey = queryKeys.routers.statusHistory("router-1");
    const asgnHistKey = queryKeys.routers.assignmentHistory("router-1");
    const whKey = queryKeys.warehouses.all;
    const invKey = queryKeys.inventory.all;

    queryClient.setQueryData(listKey, { items: [mockRouter], total: 1 });
    queryClient.setQueryData(detailKey, mockRouter);
    queryClient.setQueryData(statusHistKey, []);
    queryClient.setQueryData(asgnHistKey, []);
    queryClient.setQueryData(whKey, { items: [] });
    queryClient.setQueryData(invKey, { items: [] });

    // Mimic useTransitionRouter onSuccess:
    await queryClient.invalidateQueries({ queryKey: queryKeys.routers.all });
    await queryClient.invalidateQueries({ queryKey: queryKeys.routers.detail("router-1") });
    await queryClient.invalidateQueries({ queryKey: queryKeys.routers.statusHistory("router-1") });
    await queryClient.invalidateQueries({
      queryKey: queryKeys.routers.assignmentHistory("router-1"),
    });
    await queryClient.invalidateQueries({ queryKey: queryKeys.warehouses.all });
    await queryClient.invalidateQueries({ queryKey: queryKeys.inventory.all });

    expect(queryClient.getQueryState(listKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(detailKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(statusHistKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(asgnHistKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(whKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(invKey)?.isInvalidated).toBe(true);
  });

  it("invalidates routers, condition history, assignment history, warehouse, and inventory caches on condition update", async () => {
    const listKey = queryKeys.routers.list();
    const detailKey = queryKeys.routers.detail("router-1");
    const condHistKey = queryKeys.routers.conditionHistory("router-1");
    const asgnHistKey = queryKeys.routers.assignmentHistory("router-1");
    const whKey = queryKeys.warehouses.all;
    const invKey = queryKeys.inventory.all;

    queryClient.setQueryData(listKey, { items: [mockRouter], total: 1 });
    queryClient.setQueryData(detailKey, mockRouter);
    queryClient.setQueryData(condHistKey, []);
    queryClient.setQueryData(asgnHistKey, []);
    queryClient.setQueryData(whKey, { items: [] });
    queryClient.setQueryData(invKey, { items: [] });

    // Mimic useUpdateRouterCondition onSuccess:
    await queryClient.invalidateQueries({ queryKey: queryKeys.routers.all });
    await queryClient.invalidateQueries({ queryKey: queryKeys.routers.detail("router-1") });
    await queryClient.invalidateQueries({
      queryKey: queryKeys.routers.conditionHistory("router-1"),
    });
    await queryClient.invalidateQueries({
      queryKey: queryKeys.routers.assignmentHistory("router-1"),
    });
    await queryClient.invalidateQueries({ queryKey: queryKeys.warehouses.all });
    await queryClient.invalidateQueries({ queryKey: queryKeys.inventory.all });

    expect(queryClient.getQueryState(listKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(detailKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(condHistKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(asgnHistKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(whKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(invKey)?.isInvalidated).toBe(true);
  });

  describe("Real mutation hooks invalidation (B5)", () => {
    it("useAssignRouter invalidates routers, detail, assignments, warehouses, inventory, movements, and products", async () => {
      const listKey = queryKeys.routers.list();
      const detailKey = queryKeys.routers.detail("router-1");
      const asgnKey = queryKeys.routers.assignmentHistory("router-1");
      const whKey = queryKeys.warehouses.allOptions();
      const invKey = queryKeys.inventory.balances();
      const movementsKey = queryKeys.inventory.movements();
      const prodKey = queryKeys.products.allOptions();

      queryClient.setQueryData(listKey, { items: [mockRouter], total: 1 });
      queryClient.setQueryData(detailKey, mockRouter);
      queryClient.setQueryData(asgnKey, []);
      queryClient.setQueryData(whKey, []);
      queryClient.setQueryData(invKey, { items: [], total: 0 });
      queryClient.setQueryData(movementsKey, { items: [], total: 0 });
      queryClient.setQueryData(prodKey, []);

      api.defaults.adapter = async (
        config: InternalAxiosRequestConfig
      ): Promise<AxiosResponse> => ({
        data: { data: { ...mockRouter, status: "ASSIGNED_TO_TECHNICIAN" } },
        status: 200,
        statusText: "OK",
        headers: {},
        config,
      });

      const { result } = renderHook(() => useAssignRouter(), { wrapper: createWrapper() });

      await act(async () => {
        await result.current.mutateAsync({
          id: "router-1",
          dto: { technicianId: "tech-1", notes: "Field dispatch" },
        });
      });

      expect(queryClient.getQueryState(listKey)?.isInvalidated).toBe(true);
      expect(queryClient.getQueryState(detailKey)?.isInvalidated).toBe(true);
      expect(queryClient.getQueryState(asgnKey)?.isInvalidated).toBe(true);
      expect(queryClient.getQueryState(whKey)?.isInvalidated).toBe(true);
      expect(queryClient.getQueryState(invKey)?.isInvalidated).toBe(true);
      expect(queryClient.getQueryState(movementsKey)?.isInvalidated).toBe(true);
      expect(queryClient.getQueryState(prodKey)?.isInvalidated).toBe(true);
    });

    it("useTransitionRouter invalidates routers, detail, status & assignment histories, warehouses, inventory, movements, and products", async () => {
      const listKey = queryKeys.routers.list();
      const detailKey = queryKeys.routers.detail("router-1");
      const statusHistKey = queryKeys.routers.statusHistory("router-1");
      const asgnKey = queryKeys.routers.assignmentHistory("router-1");
      const whKey = queryKeys.warehouses.allOptions();
      const invKey = queryKeys.inventory.balances();
      const movementsKey = queryKeys.inventory.movements();
      const prodKey = queryKeys.products.allOptions();

      queryClient.setQueryData(listKey, { items: [mockRouter], total: 1 });
      queryClient.setQueryData(detailKey, mockRouter);
      queryClient.setQueryData(statusHistKey, []);
      queryClient.setQueryData(asgnKey, []);
      queryClient.setQueryData(whKey, []);
      queryClient.setQueryData(invKey, { items: [], total: 0 });
      queryClient.setQueryData(movementsKey, { items: [], total: 0 });
      queryClient.setQueryData(prodKey, []);

      api.defaults.adapter = async (
        config: InternalAxiosRequestConfig
      ): Promise<AxiosResponse> => ({
        data: { data: { ...mockRouter, status: "RETURNED" } },
        status: 200,
        statusText: "OK",
        headers: {},
        config,
      });

      const { result } = renderHook(() => useTransitionRouter(), { wrapper: createWrapper() });

      await act(async () => {
        await result.current.mutateAsync({
          id: "router-1",
          dto: { status: "RETURNED", reason: "Returned by technician", targetWarehouseId: "wh-1" },
        });
      });

      expect(queryClient.getQueryState(listKey)?.isInvalidated).toBe(true);
      expect(queryClient.getQueryState(detailKey)?.isInvalidated).toBe(true);
      expect(queryClient.getQueryState(statusHistKey)?.isInvalidated).toBe(true);
      expect(queryClient.getQueryState(asgnKey)?.isInvalidated).toBe(true);
      expect(queryClient.getQueryState(whKey)?.isInvalidated).toBe(true);
      expect(queryClient.getQueryState(invKey)?.isInvalidated).toBe(true);
      expect(queryClient.getQueryState(movementsKey)?.isInvalidated).toBe(true);
      expect(queryClient.getQueryState(prodKey)?.isInvalidated).toBe(true);
    });

    it("useUpdateRouterCondition invalidates routers, detail, condition & assignment histories, warehouses, inventory, movements, and products", async () => {
      const listKey = queryKeys.routers.list();
      const detailKey = queryKeys.routers.detail("router-1");
      const condHistKey = queryKeys.routers.conditionHistory("router-1");
      const asgnKey = queryKeys.routers.assignmentHistory("router-1");
      const whKey = queryKeys.warehouses.allOptions();
      const invKey = queryKeys.inventory.balances();
      const movementsKey = queryKeys.inventory.movements();
      const prodKey = queryKeys.products.allOptions();

      queryClient.setQueryData(listKey, { items: [mockRouter], total: 1 });
      queryClient.setQueryData(detailKey, mockRouter);
      queryClient.setQueryData(condHistKey, []);
      queryClient.setQueryData(asgnKey, []);
      queryClient.setQueryData(whKey, []);
      queryClient.setQueryData(invKey, { items: [], total: 0 });
      queryClient.setQueryData(movementsKey, { items: [], total: 0 });
      queryClient.setQueryData(prodKey, []);

      api.defaults.adapter = async (
        config: InternalAxiosRequestConfig
      ): Promise<AxiosResponse> => ({
        data: {
          data: {
            ...mockRouter,
            physicalCondition: "UNDER_REPAIR",
            warehouseId: null,
            externalLocation: "Repair Lab",
          },
        },
        status: 200,
        statusText: "OK",
        headers: {},
        config,
      });

      const { result } = renderHook(() => useUpdateRouterCondition(), {
        wrapper: createWrapper(),
      });

      await act(async () => {
        await result.current.mutateAsync({
          id: "router-1",
          dto: {
            physicalCondition: "UNDER_REPAIR",
            externalLocation: "Repair Lab",
            reason: "Sent to vendor lab",
          },
        });
      });

      expect(queryClient.getQueryState(listKey)?.isInvalidated).toBe(true);
      expect(queryClient.getQueryState(detailKey)?.isInvalidated).toBe(true);
      expect(queryClient.getQueryState(condHistKey)?.isInvalidated).toBe(true);
      expect(queryClient.getQueryState(asgnKey)?.isInvalidated).toBe(true);
      expect(queryClient.getQueryState(whKey)?.isInvalidated).toBe(true);
      expect(queryClient.getQueryState(invKey)?.isInvalidated).toBe(true);
      expect(queryClient.getQueryState(movementsKey)?.isInvalidated).toBe(true);
      expect(queryClient.getQueryState(prodKey)?.isInvalidated).toBe(true);
    });
  });

  describe("Audit history hooks 403 handling", () => {
    it("flags isForbidden on 403 responses across all three audit hooks", async () => {
      api.defaults.adapter = async (config: InternalAxiosRequestConfig) => {
        const headers = new AxiosHeaders();
        throw new AxiosError("Insufficient role", "ERR_BAD_REQUEST", config, undefined, {
          status: 403,
          statusText: "Forbidden",
          headers,
          config,
          data: { message: "Insufficient role" },
        });
      };

      const { result: asgn } = renderHook(() => useRouterAssignments("router-1"), {
        wrapper: createWrapper(),
      });
      const { result: cond } = renderHook(() => useRouterConditionHistory("router-1"), {
        wrapper: createWrapper(),
      });
      const { result: stat } = renderHook(() => useRouterStatusHistory("router-1"), {
        wrapper: createWrapper(),
      });

      await waitFor(() => {
        expect(asgn.current.isForbidden).toBe(true);
        expect(cond.current.isForbidden).toBe(true);
        expect(stat.current.isForbidden).toBe(true);
      });
    });
  });

  describe("extractErrorMessage helper", () => {
    it("extracts 409 capacity limit conflict message", () => {
      const err = {
        isAxiosError: true,
        response: {
          data: {
            message:
              "Existing stock onboarding capacity exhausted: recorded stock is 5, but 5 usable routers are already registered.",
          },
        },
      };
      expect(extractErrorMessage(err, "Fallback")).toBe(
        "Existing stock onboarding capacity exhausted: recorded stock is 5, but 5 usable routers are already registered."
      );
    });

    it("extracts 409 duplicate serial conflict message", () => {
      const err = {
        isAxiosError: true,
        response: {
          data: {
            message: "Router with serial number 'TPL-2026-00001' already exists in the system.",
          },
        },
      };
      expect(extractErrorMessage(err, "Fallback")).toBe(
        "Router with serial number 'TPL-2026-00001' already exists in the system."
      );
    });

    it("joins array messages from class-validator", () => {
      const err = {
        isAxiosError: true,
        response: {
          data: {
            message: ["Serial number is required", "Warehouse ID must be a valid UUID"],
          },
        },
      };
      expect(extractErrorMessage(err, "Fallback")).toBe(
        "Serial number is required, Warehouse ID must be a valid UUID"
      );
    });

    it("falls back to standard Error message or default", () => {
      expect(extractErrorMessage(new Error("Local validation error"), "Fallback")).toBe(
        "Local validation error"
      );
      expect(extractErrorMessage({}, "Fallback")).toBe("Fallback");
    });
  });
});
