"use client";

import { useQuery, useMutation, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { queryKeys } from "@/core/query/query-keys";
import {
  fetchWarehouses,
  fetchAllWarehouses,
  fetchWarehouseById,
  createWarehouse,
  updateWarehouse,
  deleteWarehouse,
} from "@/core/api/warehouses";
import { fetchWarehouseStock, fetchWarehouseMovements } from "@/core/api/inventory";
import { useEmployeeLookup } from "@/core/query/use-employee-lookup";
import { Role } from "@alfahd/types";
import type {
  CreateWarehouseDto,
  UpdateWarehouseDto,
  QueryWarehousesDto,
  QueryInventoryDto,
  QueryStockMovementsDto,
} from "@/core/api/types";

export interface UseWarehousesOptions {
  enabled?: boolean;
}

export interface UseAllWarehousesOptions extends UseWarehousesOptions {
  activeOnly?: boolean;
}

/**
 * Hook to fetch paginated warehouses.
 */
export function useWarehouses(
  params?: QueryWarehousesDto,
  options?: UseWarehousesOptions
) {
  const query = useQuery({
    queryKey: queryKeys.warehouses.list(params),
    queryFn: () => fetchWarehouses(params),
    enabled: options?.enabled ?? true,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });

  return {
    data: query.data,
    warehouses: query.data?.items ?? [],
    total: query.data?.total ?? 0,
    page: query.data?.page ?? 1,
    pageSize: query.data?.pageSize ?? 20,
    totalPages: query.data?.totalPages ?? 0,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    isPlaceholderData: query.isPlaceholderData,
    isError: query.isError,
    error: query.error instanceof Error ? query.error.message : null,
    refetch: query.refetch,
  };
}

/**
 * Hook to fetch every warehouse for selectors and resolved names. Loading and
 * error state are returned so callers never mistake a failed lookup for an
 * empty option list.
 */
export function useAllWarehouses(options?: UseAllWarehousesOptions) {
  const query = useQuery({
    queryKey: queryKeys.warehouses.allOptions(),
    queryFn: () => fetchAllWarehouses(),
    enabled: options?.enabled ?? true,
    staleTime: 30_000,
  });

  const allWarehouses = query.data ?? [];
  const warehouses = options?.activeOnly
    ? allWarehouses.filter((w) => w.isActive)
    : allWarehouses;

  return {
    warehouses,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error instanceof Error ? query.error.message : null,
    refetch: query.refetch,
  };
}

/**
 * Hook to fetch a single warehouse by ID.
 */
export function useWarehouse(id?: string, options?: UseWarehousesOptions) {
  const query = useQuery({
    queryKey: id ? queryKeys.warehouses.detail(id) : queryKeys.warehouses.details(),
    queryFn: () => fetchWarehouseById(id!),
    enabled: (options?.enabled ?? true) && Boolean(id),
    staleTime: 30_000,
  });

  return {
    warehouse: query.data ?? null,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error instanceof Error ? query.error.message : null,
    refetch: query.refetch,
  };
}

/**
 * Mutation hook to create a warehouse.
 * Invalidates warehouse lists and inventory stock balances.
 */
export function useCreateWarehouse() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (dto: CreateWarehouseDto) => createWarehouse(dto),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.warehouses.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.inventory.all }),
      ]);
    },
  });
}

/**
 * Mutation hook to update an existing warehouse.
 */
export function useUpdateWarehouse() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, dto }: { id: string; dto: UpdateWarehouseDto }) =>
      updateWarehouse(id, dto),
    onSuccess: async (_data, variables) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.warehouses.all }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.warehouses.detail(variables.id),
        }),
        queryClient.invalidateQueries({ queryKey: queryKeys.inventory.all }),
      ]);
    },
  });
}

/**
 * Mutation hook to soft-deactivate a warehouse.
 * Handles 409 Conflict gracefully by extracting the exact backend blocker reason
 * (e.g. active inventory, assigned staff, located routers, active custody).
 */
export function useDeleteWarehouse() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => deleteWarehouse(id),
    onSuccess: async (_data, id) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.warehouses.all }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.warehouses.detail(id),
        }),
        queryClient.invalidateQueries({ queryKey: queryKeys.inventory.all }),
      ]);
    },
  });
}

/**
 * User-facing error message extractor re-exported from @/core/api/errors.
 */
export { extractErrorMessage } from "@/core/api/errors";

/**
 * Hook to fetch staff assigned to a specific warehouse via real /employees/lookup.
 * Enforces least-privilege network scoping: only enabled for ADMIN and WAREHOUSE_STAFF.
 */
export function useWarehouseStaff(
  warehouseId?: string,
  userRole?: Role | null,
  options?: UseWarehousesOptions
) {
  const isAuthorized =
    userRole === Role.ADMIN || userRole === Role.WAREHOUSE_STAFF;

  const result = useEmployeeLookup(
    warehouseId ? { warehouseId } : undefined,
    { enabled: (options?.enabled ?? true) && isAuthorized && Boolean(warehouseId) }
  );

  return {
    ...result,
    isLoading: isAuthorized && result.isLoading,
    isError: isAuthorized && result.isError,
    error: isAuthorized ? result.error : null,
    isForbidden: !isAuthorized,
  };
}

/**
 * Hook to fetch real inventory stock balances in a warehouse.
 */
export function useWarehouseStock(
  warehouseId?: string,
  params?: QueryInventoryDto,
  options?: UseWarehousesOptions
) {
  const query = useQuery({
    queryKey: warehouseId
      ? queryKeys.warehouses.stock(warehouseId, params)
      : queryKeys.warehouses.details(),
    queryFn: () => fetchWarehouseStock(warehouseId!, params),
    enabled: (options?.enabled ?? true) && Boolean(warehouseId),
    staleTime: 30_000,
  });

  return {
    stockItems: query.data?.items ?? [],
    total: query.data?.total ?? 0,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error instanceof Error ? query.error.message : null,
    refetch: query.refetch,
  };
}

/**
 * Hook to fetch stock movements for a warehouse.
 * Enforces least-privilege network scoping: only enabled for ADMIN and WAREHOUSE_STAFF.
 */
export function useWarehouseMovements(
  warehouseId?: string,
  userRole?: Role | null,
  params?: QueryStockMovementsDto,
  options?: UseWarehousesOptions
) {
  const isAuthorized =
    userRole === Role.ADMIN || userRole === Role.WAREHOUSE_STAFF;

  const query = useQuery({
    queryKey: warehouseId
      ? queryKeys.inventory.movements({ warehouseId, ...params })
      : queryKeys.inventory.all,
    queryFn: () => fetchWarehouseMovements({ warehouseId, ...params }),
    enabled: (options?.enabled ?? true) && isAuthorized && Boolean(warehouseId),
    staleTime: 30_000,
  });

  return {
    movements: query.data?.items ?? [],
    total: query.data?.total ?? 0,
    isLoading: isAuthorized && query.isLoading,
    isError: isAuthorized && query.isError,
    error: isAuthorized && query.error instanceof Error ? query.error.message : null,
    refetch: query.refetch,
    isForbidden: !isAuthorized,
  };
}

