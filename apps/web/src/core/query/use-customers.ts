"use client";

import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { CreateCustomerDto, QueryCustomersDto, UpdateCustomerDto } from "@alfahd/types";
import {
  createCustomer,
  getCustomerById,
  listCustomers,
  updateCustomer,
} from "@/core/api/customers";
import { queryKeys } from "@/core/query/query-keys";

export { extractErrorMessage } from "@/core/api/errors";

export interface UseCustomerQueryOptions {
  enabled?: boolean;
}

export function useCustomers(params?: QueryCustomersDto, options?: UseCustomerQueryOptions) {
  return useQuery({
    queryKey: queryKeys.customers.list(params),
    queryFn: () => listCustomers(params),
    enabled: options?.enabled ?? true,
    staleTime: 15_000,
  });
}

export function useCustomer(id?: string, options?: UseCustomerQueryOptions) {
  return useQuery({
    queryKey: queryKeys.customers.detail(id ?? ""),
    queryFn: id ? () => getCustomerById(id) : skipToken,
    enabled: (options?.enabled ?? true) && Boolean(id),
    staleTime: 15_000,
  });
}

export function useCreateCustomer() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (dto: CreateCustomerDto) => createCustomer(dto),
    onSuccess: async (customer) => {
      queryClient.setQueryData(queryKeys.customers.detail(customer.id), customer);
      await queryClient.invalidateQueries({ queryKey: queryKeys.customers.lists() });
    },
  });
}

export function useUpdateCustomer() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, dto }: { id: string; dto: UpdateCustomerDto }) => updateCustomer(id, dto),
    onSuccess: async (customer) => {
      queryClient.setQueryData(queryKeys.customers.detail(customer.id), customer);
      await queryClient.invalidateQueries({ queryKey: queryKeys.customers.lists() });
    },
  });
}
