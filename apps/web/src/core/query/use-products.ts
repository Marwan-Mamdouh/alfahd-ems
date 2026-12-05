"use client";

import { useQuery, useMutation, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { queryKeys } from "@/core/query/query-keys";
import {
  fetchProducts,
  fetchAllProducts,
  fetchProductById,
  createProduct,
  updateProduct,
  deleteProduct,
  reactivateProduct,
} from "@/core/api/products";
import type {
  CreateProductDto,
  UpdateProductDto,
  QueryProductsDto,
} from "@/core/api/types";

export interface UseProductsOptions {
  enabled?: boolean;
}

export interface UseAllProductsOptions extends UseProductsOptions {
  activeOnly?: boolean;
}

/**
 * Hook to fetch paginated products catalog.
 */
export function useProducts(
  params?: QueryProductsDto,
  options?: UseProductsOptions
) {
  const query = useQuery({
    queryKey: queryKeys.products.list(params),
    queryFn: () => fetchProducts(params),
    enabled: options?.enabled ?? true,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });

  return {
    data: query.data,
    products: query.data?.items ?? [],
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
 * Hook to fetch every product across pages for selectors and historical label resolution.
 * Loading and error state are returned so callers never mistake a failed lookup for an empty list.
 */
export function useAllProducts(options?: UseAllProductsOptions) {
  const activeOnlyFilter = options?.activeOnly ? { activeOnly: true } : undefined;
  const query = useQuery({
    queryKey: queryKeys.products.allOptions(activeOnlyFilter),
    queryFn: () => fetchAllProducts(activeOnlyFilter),
    enabled: options?.enabled ?? true,
    staleTime: 60_000,
  });

  return {
    products: query.data ?? [],
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error instanceof Error ? query.error.message : null,
    refetch: query.refetch,
  };
}

/**
 * Hook to fetch a single product by ID.
 */
export function useProduct(id?: string, options?: UseProductsOptions) {
  const query = useQuery({
    queryKey: id ? queryKeys.products.detail(id) : queryKeys.products.details(),
    queryFn: () => fetchProductById(id!),
    enabled: (options?.enabled ?? true) && Boolean(id),
    staleTime: 60_000,
  });

  return {
    product: query.data ?? null,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error instanceof Error ? query.error.message : null,
    refetch: query.refetch,
  };
}

/**
 * Mutation hook to create a product.
 * Invalidates product list and inventory stock caches.
 */
export function useCreateProduct() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (dto: CreateProductDto) => createProduct(dto),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.products.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.inventory.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.warehouses.all }),
      ]);
    },
  });
}

/**
 * Mutation hook to update an existing product.
 * Invalidates product list, product detail, and inventory stock caches.
 */
export function useUpdateProduct() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, dto }: { id: string; dto: UpdateProductDto }) =>
      updateProduct(id, dto),
    onSuccess: async (_data, variables) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.products.all }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.products.detail(variables.id),
        }),
        queryClient.invalidateQueries({ queryKey: queryKeys.inventory.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.warehouses.all }),
      ]);
    },
  });
}

async function invalidateProductLifecycleQueries(
  queryClient: ReturnType<typeof useQueryClient>,
  id: string
) {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.products.all }),
    queryClient.invalidateQueries({
      queryKey: queryKeys.products.detail(id),
    }),
    queryClient.invalidateQueries({ queryKey: queryKeys.inventory.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.warehouses.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.routers.all }),
  ]);
}

/**
 * Mutation hook to deactivate a product (ADMIN only).
 * Performs soft deactivation; physical hard deletion is strictly prohibited.
 * Invalidates product list, product detail, inventory, warehouse, and router caches.
 */
export function useDeleteProduct() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => deleteProduct(id),
    onSuccess: async (_data, id) => {
      await invalidateProductLifecycleQueries(queryClient, id);
    },
  });
}

/**
 * Mutation hook to reactivate a deactivated product (ADMIN only).
 * Invalidates product list, product detail, inventory, warehouse, and router caches.
 */
export function useReactivateProduct() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => reactivateProduct(id),
    onSuccess: async (_data, id) => {
      await invalidateProductLifecycleQueries(queryClient, id);
    },
  });
}

/**
 * User-facing error message extractor re-exported from @/core/api/errors.
 */
export { extractErrorMessage } from "@/core/api/errors";


