import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { AxiosResponse, InternalAxiosRequestConfig } from "axios";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { api } from "@/core/api/axios-instance";
import { queryKeys } from "../query-keys";
import { fetchAttendanceList } from "@/core/api/attendance";
import {
  useAttendanceList,
  useEmployeeAttendanceHistory,
  useOverrideAttendance,
} from "../use-attendance";
import { useUpdateEmployee } from "../use-employees";
import type { AttendanceListResponseDto } from "@/core/api/types";

describe("Attendance React Query Integration", () => {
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

  const sampleResponse: AttendanceListResponseDto = {
    items: [
      {
        id: "att-1",
        userId: "emp-1",
        employeeName: "Omar Ali",
        department: "TECHNICAL",
        workDate: "2026-11-10",
        checkInAt: "2026-11-10T07:30:00.000Z",
        checkOutAt: "2026-11-10T15:30:00.000Z",
        checkInDistanceM: 10,
        hoursWorked: 8,
        status: "LATE",
        overrideReason: null,
        overriddenBy: null,
        overriddenAt: null,
      },
    ],
    page: 1,
    pageSize: 20,
    filteredTotal: 1,
    totals: { total: 1, onTime: 0, late: 1 },
  };

  it("caches attendance list queries under attendanceKeys.list", async () => {
    api.defaults.adapter = async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => ({
      data: { data: sampleResponse },
      status: 200,
      statusText: "OK",
      headers: {},
      config,
    });

    const params = { page: 1, pageSize: 20, department: "TECHNICAL" as const };
    const key = queryKeys.attendance.list(params);
    const result = await queryClient.fetchQuery({
      queryKey: key,
      queryFn: () => fetchAttendanceList(params),
    });

    expect(result).toEqual(sampleResponse);
    expect(queryClient.getQueryData(key)).toEqual(sampleResponse);
  });

  it("reads cached list and scopes employee history by employee_id without department", () => {
    const listKey = queryKeys.attendance.list({ page: 1, pageSize: 20 });
    const historyKey = queryKeys.attendance.history("emp-1", { page: 1, pageSize: 20 });
    queryClient.setQueryData(listKey, sampleResponse);
    queryClient.setQueryData(historyKey, sampleResponse);

    let listHook: ReturnType<typeof useAttendanceList> | undefined;
    let historyHook: ReturnType<typeof useEmployeeAttendanceHistory> | undefined;
    let emptyHistoryHook: ReturnType<typeof useEmployeeAttendanceHistory> | undefined;

    function HookProbe() {
      listHook = useAttendanceList({ page: 1, pageSize: 20 });
      historyHook = useEmployeeAttendanceHistory("emp-1", { page: 1, pageSize: 20 });
      emptyHistoryHook = useEmployeeAttendanceHistory(undefined);
      return null;
    }

    renderToStaticMarkup(
      React.createElement(
        QueryClientProvider,
        { client: queryClient },
        React.createElement(HookProbe)
      )
    );

    expect(listHook?.items).toHaveLength(1);
    expect(listHook?.filteredTotal).toBe(1);
    expect(listHook?.totals).toEqual({ total: 1, onTime: 0, late: 1 });

    expect(historyHook?.items).toHaveLength(1);
    expect(historyHook?.totals).toEqual({ total: 1, onTime: 0, late: 1 });

    expect(emptyHistoryHook?.items).toEqual([]);
    expect(emptyHistoryHook?.isLoading).toBe(false);
  });

  it("invalidates attendance list, detail, history, and employee caches after override mutation", async () => {
    const listKey = queryKeys.attendance.list({ page: 1, pageSize: 20 });
    const detailKey = queryKeys.attendance.detail("att-1");
    const historyKey = queryKeys.attendance.history("emp-1", { page: 1, pageSize: 20 });
    const empListKey = queryKeys.employees.list();

    api.defaults.adapter = async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => ({
      data: {
        data: {
          id: "att-1",
          workDate: "2026-11-10",
          checkInAt: "2026-11-10T06:50:00.000Z",
          checkInDistanceM: 10,
          checkOutAt: "2026-11-10T15:30:00.000Z",
          status: "ON_TIME",
          hoursWorked: 8.67,
          overrideReason: "Verified with supervisor",
          overriddenBy: "admin-1",
          overriddenAt: "2026-11-10T16:00:00.000Z",
        },
      },
      status: 200,
      statusText: "OK",
      headers: {},
      config,
    });

    let overrideHook: ReturnType<typeof useOverrideAttendance> | undefined;
    let updateEmpHook: ReturnType<typeof useUpdateEmployee> | undefined;

    function MutationProbe() {
      overrideHook = useOverrideAttendance();
      updateEmpHook = useUpdateEmployee();
      return null;
    }

    renderToStaticMarkup(
      React.createElement(
        QueryClientProvider,
        { client: queryClient },
        React.createElement(MutationProbe)
      )
    );

    const seed = () => {
      queryClient.setQueryData(listKey, sampleResponse);
      queryClient.setQueryData(detailKey, sampleResponse.items[0]);
      queryClient.setQueryData(historyKey, sampleResponse);
      queryClient.setQueryData(empListKey, {
        items: [],
        total: 0,
        page: 1,
        pageSize: 20,
        totalPages: 0,
      });
    };

    seed();
    await overrideHook!.mutateAsync({
      id: "att-1",
      dto: { status: "ON_TIME", overrideReason: "Verified with supervisor" },
    });

    expect(queryClient.getQueryState(listKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(detailKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(historyKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(empListKey)?.isInvalidated).toBe(true);

    // Cross-module: employee metadata update invalidates attendance caches as well
    seed();
    await updateEmpHook!.mutateAsync({ id: "emp-1", dto: { name: "Omar Renamed" } });
    expect(queryClient.getQueryState(listKey)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(historyKey)?.isInvalidated).toBe(true);
  });
});
