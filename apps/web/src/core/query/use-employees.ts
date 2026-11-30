"use client";

import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { queryKeys } from "@/core/query/query-keys";
import {
  createEmployee,
  fetchEmployeeById,
  fetchEmployees,
  updateEmployee,
  updateEmployeeStatus,
  uploadEmployeePhoto,
} from "@/core/api/employees";
import type {
  CreateEmployeeDto,
  EmployeeQueryDto,
  UpdateEmployeeDto,
  UpdateEmployeeStatusDto,
} from "@/core/api/types";

export interface UseEmployeesOptions {
  enabled?: boolean;
}

function invalidateEmployeeQueries(queryClient: QueryClient) {
  queryClient.invalidateQueries({ queryKey: queryKeys.employees.all });
  queryClient.invalidateQueries({ queryKey: queryKeys.attendance.all });
}

/**
 * Hook to fetch paginated and filtered employees list (ADMIN only).
 */
export function useEmployees(
  params?: EmployeeQueryDto,
  options?: UseEmployeesOptions
) {
  const query = useQuery({
    queryKey: queryKeys.employees.list(params),
    queryFn: () => fetchEmployees(params),
    enabled: options?.enabled ?? true,
    staleTime: 30_000,
  });

  return {
    data: query.data,
    employees: query.data?.items ?? [],
    total: query.data?.total ?? 0,
    page: query.data?.page ?? params?.page ?? 1,
    pageSize: query.data?.pageSize ?? params?.pageSize ?? 20,
    totalPages: query.data?.totalPages ?? 0,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    isError: query.isError,
    error: query.error instanceof Error ? query.error.message : null,
    refetch: query.refetch,
  };
}

/**
 * Hook to fetch a single employee by ID (ADMIN or self).
 */
export function useEmployee(id?: string, options?: UseEmployeesOptions) {
  const query = useQuery({
    queryKey: id ? queryKeys.employees.detail(id) : queryKeys.employees.details(),
    queryFn: () => fetchEmployeeById(id!),
    enabled: (options?.enabled ?? true) && Boolean(id),
    staleTime: 30_000,
  });

  return {
    employee: query.data ?? null,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error instanceof Error ? query.error.message : null,
    refetch: query.refetch,
  };
}

/**
 * Mutation hook to create a new employee (ADMIN only).
 * Invalidates all employee queries (lists, details, and lookups).
 */
export function useCreateEmployee() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (dto: CreateEmployeeDto) => createEmployee(dto),
    onSuccess: () => invalidateEmployeeQueries(queryClient),
  });
}

/**
 * Mutation hook to update supported employee metadata fields (ADMIN only).
 * Invalidates employee lists/lookups and the updated employee detail query.
 */
export function useUpdateEmployee() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, dto }: { id: string; dto: UpdateEmployeeDto }) =>
      updateEmployee(id, dto),
    onSuccess: () => invalidateEmployeeQueries(queryClient),
  });
}

/**
 * Mutation hook to change employee status with mandatory reason (ADMIN only).
 * Invalidates employee lists/lookups and the updated employee detail query.
 */
export function useUpdateEmployeeStatus() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, dto }: { id: string; dto: UpdateEmployeeStatusDto }) =>
      updateEmployeeStatus(id, dto),
    onSuccess: () => invalidateEmployeeQueries(queryClient),
  });
}

/**
 * Mutation hook to upload an employee profile photo (ADMIN only).
 * Invalidates employee lists and detail queries so resolved `photoUrl` refreshes.
 */
export function useUploadEmployeePhoto() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, file }: { id: string; file: File }) =>
      uploadEmployeePhoto(id, file),
    onSuccess: () => invalidateEmployeeQueries(queryClient),
  });
}
