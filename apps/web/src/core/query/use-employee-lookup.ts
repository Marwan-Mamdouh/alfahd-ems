"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { queryKeys } from "@/core/query/query-keys";
import { fetchEmployeeLookup } from "@/core/api/employees";
import { Role } from "@alfahd/types";
import type { EmployeeLookupDto, EmployeeLookupQueryDto } from "@/core/api/types";

export interface UseEmployeeLookupOptions {
  enabled?: boolean;
}

/**
 * Hook for minimal employee lookup without PII (accessible by ADMIN and WAREHOUSE_STAFF).
 */
export function useEmployeeLookup(
  params?: EmployeeLookupQueryDto,
  options?: UseEmployeeLookupOptions
) {
  const query = useQuery<EmployeeLookupDto[]>({
    queryKey: queryKeys.employees.lookup(params),
    queryFn: () => fetchEmployeeLookup(params),
    enabled: options?.enabled ?? true,
    staleTime: 60_000, // 1 minute fresh cache
  });

  return {
    employees: query.data ?? [],
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error instanceof Error ? query.error.message : null,
    refetch: query.refetch,
  };
}

/**
 * Specialized lookup hook for active technicians (optionally filtered by warehouse).
 * Ideal for router assignment and outbound stock movement forms.
 */
export function useTechniciansLookup(
  warehouseId?: string,
  options?: UseEmployeeLookupOptions
) {
  const params: EmployeeLookupQueryDto = {
    role: Role.TECHNICIAN,
    status: "ACTIVE",
    ...(warehouseId ? { warehouseId } : {}),
  };

  const lookup = useEmployeeLookup(params, options);

  return {
    technicians: lookup.employees,
    isLoading: lookup.isLoading,
    isError: lookup.isError,
    error: lookup.error,
    refetch: lookup.refetch,
  };
}

/**
 * Pure helper to merge and filter warehouse manager lookup candidates.
 * Keeps only ACTIVE ADMIN and WAREHOUSE_STAFF, ignoring technician-specific `isEligible`.
 */
export function mergeWarehouseManagerOptions(
  candidates: readonly EmployeeLookupDto[]
): EmployeeLookupDto[] {
  const byId = new Map<string, EmployeeLookupDto>();
  for (const candidate of candidates) {
    if (
      candidate.status === "ACTIVE" &&
      (candidate.role === Role.ADMIN || candidate.role === Role.WAREHOUSE_STAFF)
    ) {
      byId.set(candidate.id, candidate);
    }
  }
  return Array.from(byId.values()).sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Specialized lookup hook for active ADMIN and WAREHOUSE_STAFF employees
 * eligible to be assigned as warehouse managers.
 */
export function useWarehouseManagersLookup(
  q?: string,
  options?: UseEmployeeLookupOptions
) {
  const trimmedQ = q?.trim() || undefined;
  const searchParam = trimmedQ ? { q: trimmedQ } : {};

  const adminLookup = useEmployeeLookup(
    {
      role: Role.ADMIN,
      status: "ACTIVE",
      limit: 100,
      ...searchParam,
    },
    options
  );

  const staffLookup = useEmployeeLookup(
    {
      role: Role.WAREHOUSE_STAFF,
      status: "ACTIVE",
      limit: 100,
      ...searchParam,
    },
    options
  );

  const managers = useMemo(
    () =>
      mergeWarehouseManagerOptions([
        ...adminLookup.employees,
        ...staffLookup.employees,
      ]),
    [adminLookup.employees, staffLookup.employees]
  );

  return {
    managers,
    isLoading: adminLookup.isLoading || staffLookup.isLoading,
    isError: adminLookup.isError || staffLookup.isError,
    error: adminLookup.error ?? staffLookup.error,
    refetch: async () => {
      await Promise.all([adminLookup.refetch(), staffLookup.refetch()]);
    },
  };
}

