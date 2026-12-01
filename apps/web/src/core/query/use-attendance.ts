"use client";

import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from "@tanstack/react-query";
import { fetchAttendanceList, overrideAttendance } from "@/core/api/attendance";
import { extractErrorMessage } from "@/core/api/errors";
import { queryKeys } from "@/core/query/query-keys";
import type {
  AttendanceListQueryDto,
  AttendanceListResponseDto,
  OverrideAttendanceDto,
} from "@/core/api/types";

export { extractErrorMessage } from "@/core/api/errors";

export interface UseAttendanceOptions {
  enabled?: boolean;
}

const DEFAULT_TOTALS = { total: 0, onTime: 0, late: 0 };

function projectAttendanceQueryResult(
  query: UseQueryResult<AttendanceListResponseDto, unknown>,
  params: Pick<AttendanceListQueryDto, "page" | "pageSize"> | undefined,
  fallbackErrorMessage: string
) {
  return {
    data: query.data,
    items: query.data?.items ?? [],
    page: query.data?.page ?? params?.page ?? 1,
    pageSize: query.data?.pageSize ?? params?.pageSize ?? 20,
    filteredTotal: query.data?.filteredTotal ?? 0,
    totals: query.data?.totals ?? DEFAULT_TOTALS,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    isError: query.isError,
    error: query.error ? extractErrorMessage(query.error, fallbackErrorMessage) : null,
    rawError: query.error,
    refetch: query.refetch,
  };
}

/**
 * Hook to fetch paginated and filtered attendance records with contextual totals (ADMIN only).
 */
export function useAttendanceList(
  params?: AttendanceListQueryDto,
  options?: UseAttendanceOptions
) {
  const query = useQuery({
    queryKey: queryKeys.attendance.list(params),
    queryFn: () => fetchAttendanceList(params),
    enabled: options?.enabled ?? true,
    staleTime: 30_000,
  });

  return projectAttendanceQueryResult(query, params, "تعذر تحميل سجلات الحضور");
}

/**
 * Hook to fetch bounded attendance history for a single employee (`employee_id` only, no `department` filter).
 */
export function useEmployeeAttendanceHistory(
  employeeId?: string,
  params?: Omit<AttendanceListQueryDto, "employee_id" | "department">,
  options?: UseAttendanceOptions
) {
  const listParams: AttendanceListQueryDto | undefined = employeeId
    ? { ...params, employee_id: employeeId }
    : undefined;

  const query = useQuery({
    queryKey: employeeId
      ? queryKeys.attendance.history(employeeId, params)
      : queryKeys.attendance.histories(),
    queryFn: () => fetchAttendanceList(listParams),
    enabled: (options?.enabled ?? true) && Boolean(employeeId),
    staleTime: 30_000,
  });

  return projectAttendanceQueryResult(query, params, "تعذر تحميل سجل حضور الموظف");
}

/**
 * Mutation hook to administratively override an attendance record with mandatory `overrideReason`.
 * Invalidates all attendance lists, totals, details, employee histories, and employee queries.
 */
export function useOverrideAttendance() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, dto }: { id: string; dto: OverrideAttendanceDto }) =>
      overrideAttendance(id, dto),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.attendance.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.employees.all });
    },
  });
}
