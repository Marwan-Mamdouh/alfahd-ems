"use client";

import {
  useQuery,
  useMutation,
  useQueryClient,
  keepPreviousData,
} from "@tanstack/react-query";
import { queryKeys } from "@/core/query/query-keys";
import {
  fetchInventoryStock,
  fetchWarehouseStock,
  fetchWarehouseMovements,
  fetchInventoryMovementById,
  recordInboundStock,
  recordOutboundStock,
  recordReturnStock,
  transferStock,
  adjustStock,
} from "@/core/api/inventory";
import { Role } from "@alfahd/types";
import type {
  InboundStockDto,
  OutboundStockDto,
  ReturnStockDto,
  TransferStockDto,
  AdjustStockDto,
  QueryInventoryDto,
  QueryStockMovementsDto,
} from "@/core/api/types";

export interface UseInventoryOptions {
  enabled?: boolean;
}

/**
 * User-facing error message extractor re-exported from @/core/api/errors.
 */
export { extractErrorMessage } from "@/core/api/errors";

/**
 * Hook to fetch paginated inventory stock balances across all warehouses.
 */
export function useInventoryStock(
  params?: QueryInventoryDto,
  options?: UseInventoryOptions
) {
  const query = useQuery({
    queryKey: queryKeys.inventory.balances(params),
    queryFn: () => fetchInventoryStock(params),
    enabled: options?.enabled ?? true,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });

  return {
    data: query.data,
    stockItems: query.data?.items ?? [],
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
 * Hook to fetch inventory stock balances for a specific warehouse.
 */
export function useWarehouseInventoryStock(
  warehouseId?: string,
  params?: QueryInventoryDto,
  options?: UseInventoryOptions
) {
  const query = useQuery({
    queryKey: warehouseId
      ? queryKeys.inventory.warehouseStock(warehouseId, params)
      : queryKeys.inventory.all,
    queryFn: () => fetchWarehouseStock(warehouseId!, params),
    enabled: (options?.enabled ?? true) && Boolean(warehouseId),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });

  return {
    data: query.data,
    stockItems: query.data?.items ?? [],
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

function isMovementReadAuthorized(role?: Role | null): boolean {
  return role === Role.ADMIN || role === Role.WAREHOUSE_STAFF;
}

/**
 * Hook to fetch stock movements.
 * Enforces least-privilege network scoping: only enabled for ADMIN and WAREHOUSE_STAFF.
 * Read-only roles (e.g. CS, TECHNICIAN) are denied at client-level without sending HTTP requests.
 */
export function useInventoryMovements(
  params?: QueryStockMovementsDto,
  userRole?: Role | null,
  options?: UseInventoryOptions
) {
  const isAuthorized = isMovementReadAuthorized(userRole);

  const query = useQuery({
    queryKey: queryKeys.inventory.movements(params),
    queryFn: () => fetchWarehouseMovements(params),
    enabled: (options?.enabled ?? true) && isAuthorized,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });

  return {
    data: query.data,
    movements: query.data?.items ?? [],
    total: query.data?.total ?? 0,
    page: query.data?.page ?? 1,
    pageSize: query.data?.pageSize ?? 20,
    totalPages: query.data?.totalPages ?? 0,
    isLoading: isAuthorized && query.isLoading,
    isFetching: isAuthorized && query.isFetching,
    isPlaceholderData: isAuthorized && query.isPlaceholderData,
    isError: isAuthorized && query.isError,
    error: isAuthorized && query.error instanceof Error ? query.error.message : null,
    refetch: query.refetch,
    isForbidden: !isAuthorized,
  };
}

/**
 * Hook to fetch a single stock movement record by ID.
 * Enforces least-privilege network scoping: only enabled for ADMIN and WAREHOUSE_STAFF.
 */
export function useInventoryMovement(
  id?: string,
  userRole?: Role | null,
  options?: UseInventoryOptions
) {
  const isAuthorized = isMovementReadAuthorized(userRole);

  const query = useQuery({
    queryKey: id
      ? queryKeys.inventory.movementDetail(id)
      : queryKeys.inventory.movements(),
    queryFn: () => fetchInventoryMovementById(id!),
    enabled: (options?.enabled ?? true) && isAuthorized && Boolean(id),
    staleTime: 30_000,
  });

  return {
    movement: query.data ?? null,
    isLoading: isAuthorized && query.isLoading,
    isError: isAuthorized && query.isError,
    error: isAuthorized && query.error instanceof Error ? query.error.message : null,
    refetch: query.refetch,
    isForbidden: !isAuthorized,
  };
}

/**
 * Shared helper to invalidate inventory balances, movements, warehouse lists, and products
 * following any stock mutation.
 */
function invalidateStockQueries(queryClient: ReturnType<typeof useQueryClient>) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.inventory.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.warehouses.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.products.all }),
  ]);
}

/**
 * Mutation hook to record inbound stock from a supplier (ADMIN, WAREHOUSE_STAFF).
 * Automatically invalidates inventory balances, movements, warehouse lists, and products.
 */
export function useRecordInbound() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (dto: InboundStockDto) => recordInboundStock(dto),
    onSuccess: () => invalidateStockQueries(queryClient),
  });
}

/**
 * Mutation hook to issue outbound stock to a technician (ADMIN, WAREHOUSE_STAFF).
 */
export function useRecordOutbound() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (dto: OutboundStockDto) => recordOutboundStock(dto),
    onSuccess: () => invalidateStockQueries(queryClient),
  });
}

/**
 * Mutation hook to receive returned stock from a technician (ADMIN, WAREHOUSE_STAFF).
 */
export function useRecordReturn() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (dto: ReturnStockDto) => recordReturnStock(dto),
    onSuccess: () => invalidateStockQueries(queryClient),
  });
}

/**
 * Mutation hook to transfer stock between two distinct warehouses (ADMIN, WAREHOUSE_STAFF).
 */
export function useTransferStock() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (dto: TransferStockDto) => transferStock(dto),
    onSuccess: () => invalidateStockQueries(queryClient),
  });
}

/**
 * Mutation hook to adjust stock balances with audit justification notes (ADMIN only).
 */
export function useAdjustStock() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (dto: AdjustStockDto) => adjustStock(dto),
    onSuccess: () => invalidateStockQueries(queryClient),
  });
}
