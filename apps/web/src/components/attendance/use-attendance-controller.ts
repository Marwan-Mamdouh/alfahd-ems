"use client";

import { useCallback, useMemo, useState } from "react";
import { Role } from "@alfahd/types";
import { useAuthStore } from "@/core/auth/auth.store";
import { getAttendanceCapabilities } from "@/core/permissions/permissions";
import { downloadReportFile } from "@/core/api/jobs";
import { extractErrorMessage } from "@/core/api/errors";
import {
  useAttendanceList,
  useEmployeeAttendanceHistory,
  useOverrideAttendance,
} from "@/core/query/use-attendance";
import { useEmployeeLookup } from "@/core/query/use-employee-lookup";
import { useAttendanceReport } from "@/core/query/use-report-jobs";
import type {
  AttendanceListItemDto,
  AttendanceListQueryDto,
  Department,
  EmployeeLookupDto,
  OverrideAttendanceDto,
} from "@/core/api/types";
import type {
  ActionState,
  AttendanceCapabilities,
  AttendanceFilter,
  AttendanceLoadState,
  AttendanceProps,
  EmployeeAttendanceHistoryFilter,
  EmployeeAttendanceHistoryProps,
  Mutation,
  Remote,
} from "@/phase2-handoff/interfaces";
import {
  DEFAULT_ATTENDANCE_PAGE_SIZE,
  buildAttendanceListQueryParams,
  buildAttendanceReportQueryParams,
  buildEmployeeHistoryQueryParams,
  hasInvalidDateRange,
  toAttendanceLoadState,
  toOverrideMutationState,
  toReportJobState,
  validateAndSanitizeOverrideDto,
  validateReportDateRange,
} from "./attendance-adapters";

export interface SelectedAttendanceEmployee {
  id: string;
  name: string;
  department: Department | null;
}

export interface UseEmployeeAttendanceHistoryControllerResult
  extends EmployeeAttendanceHistoryProps {
  employeeId?: string;
  isFetching: boolean;
  onClearOverrideError: () => void;
}

export interface AttendanceContainerExtras {
  isFetching: boolean;
  selectedEmployee: SelectedAttendanceEmployee | null;
  employeeHistory: UseEmployeeAttendanceHistoryControllerResult;
  employeesLookup: Remote<readonly EmployeeLookupDto[]>;
  onSelectEmployee: (employee: SelectedAttendanceEmployee | null) => void;
  onExportWithFilter: (reportFilter?: AttendanceFilter) => Promise<void>;
  onResetExport: () => void;
  onClearOverrideError: () => void;
}

export interface UseAttendanceControllerResult
  extends AttendanceProps,
    AttendanceContainerExtras {}

function useScopedOverrideHandler(items: readonly AttendanceListItemDto[]) {
  const overrideMutation = useOverrideAttendance();
  const [overrideValidation, setOverrideValidation] = useState<{
    message: string;
    fieldErrors?: Partial<Record<keyof OverrideAttendanceDto, string>>;
  } | null>(null);

  const onOverride = useCallback(
    async (id: string, value: OverrideAttendanceDto) => {
      const existing = items.find((item) => item.id === id);
      const validation = validateAndSanitizeOverrideDto(value, existing);
      if (!validation.dto) {
        const message = validation.error ?? "بيانات التعديل غير صالحة.";
        setOverrideValidation({ message, fieldErrors: validation.fieldErrors });
        throw new Error(message);
      }
      setOverrideValidation(null);
      await overrideMutation.mutateAsync({ id, dto: validation.dto });
    },
    [items, overrideMutation]
  );

  const onClearOverrideError = useCallback(() => {
    setOverrideValidation(null);
    overrideMutation.reset();
  }, [overrideMutation]);

  const override: Mutation<OverrideAttendanceDto> = useMemo(
    () =>
      toOverrideMutationState(
        overrideMutation.isPending,
        overrideMutation.isError,
        overrideMutation.error,
        "تعذر تعديل سجل الحضور",
        overrideValidation
      ),
    [
      overrideMutation.error,
      overrideMutation.isError,
      overrideMutation.isPending,
      overrideValidation,
    ]
  );

  return { override, onOverride, onClearOverrideError };
}

/**
 * Controller for bounded employee attendance history (`employee_id` only, no `department` filter).
 * Reused across the `/attendance` drill-down and employee detail views.
 */
export function useEmployeeAttendanceHistoryController(
  employeeId?: string
): UseEmployeeAttendanceHistoryControllerResult {
  const role = useAuthStore((s) => s.user?.role);
  const isAdmin = role === Role.ADMIN;
  const [scopedState, setScopedState] = useState<{
    employeeId?: string;
    filter: EmployeeAttendanceHistoryFilter;
    page: number;
  }>({
    employeeId,
    filter: {},
    page: 1,
  });

  const filter = useMemo(
    () => (scopedState.employeeId === employeeId ? scopedState.filter : {}),
    [employeeId, scopedState.employeeId, scopedState.filter]
  );
  const page = scopedState.employeeId === employeeId ? scopedState.page : 1;

  const invalidRange = hasInvalidDateRange(filter.from, filter.to);
  const queryParams = useMemo<
    Omit<AttendanceListQueryDto, "employee_id" | "department"> | undefined
  >(() => {
    if (!employeeId) return undefined;
    const full = buildEmployeeHistoryQueryParams(
      employeeId,
      filter,
      page,
      DEFAULT_ATTENDANCE_PAGE_SIZE
    );
    return {
      page: full.page,
      pageSize: full.pageSize,
      ...(full.from ? { from: full.from } : {}),
      ...(full.to ? { to: full.to } : {}),
      ...(full.status ? { status: full.status } : {}),
    };
  }, [employeeId, filter, page]);

  const historyQuery = useEmployeeAttendanceHistory(employeeId, queryParams, {
    enabled: isAdmin && Boolean(employeeId) && !invalidRange,
  });

  const { override, onOverride, onClearOverrideError } = useScopedOverrideHandler(
    historyQuery.items
  );

  const data: AttendanceLoadState = useMemo(
    () =>
      toAttendanceLoadState({
        isAdmin,
        unauthorizedMessage: "غير مصرح بعرض سجل حضور الموظف",
        validationError: invalidRange
          ? "تاريخ البداية يجب أن يكون قبل أو مساوياً لتاريخ النهاية."
          : null,
        isLoading: Boolean(employeeId) && historyQuery.isLoading,
        isError: historyQuery.isError,
        error: historyQuery.error,
        fallbackMessage: "تعذر تحميل سجل حضور الموظف",
        response: historyQuery.data,
        statusFilter: filter.status,
        retry: () => void historyQuery.refetch(),
      }),
    [employeeId, filter.status, historyQuery, invalidRange, isAdmin]
  );

  const capabilities = useMemo(() => {
    const attendanceCapabilities = getAttendanceCapabilities(role);
    return {
      view: attendanceCapabilities.view,
      override: attendanceCapabilities.override,
    };
  }, [role]);

  const onFilterChange = useCallback(
    (nextFilter: EmployeeAttendanceHistoryFilter) => {
      setScopedState({ employeeId, filter: nextFilter, page: 1 });
    },
    [employeeId]
  );

  const onPageChange = useCallback(
    (nextPage: number) => {
      setScopedState((prev) => ({
        employeeId,
        filter: prev.employeeId === employeeId ? prev.filter : {},
        page: Math.max(1, nextPage),
      }));
    },
    [employeeId]
  );

  return {
    employeeId,
    data,
    filter,
    capabilities,
    override,
    onFilterChange,
    onPageChange,
    onOverride,
    isFetching: historyQuery.isFetching && !historyQuery.isLoading,
    onClearOverrideError,
  };
}

/**
 * Primary Attendance management controller owning API queries, card total mapping,
 * override mutations, employee history drill-down, and report export lifecycle.
 */
export function useAttendanceController(): UseAttendanceControllerResult {
  const role = useAuthStore((s) => s.user?.role);
  const isAdmin = role === Role.ADMIN;

  const [filter, setFilter] = useState<AttendanceFilter>({});
  const [page, setPage] = useState<number>(1);
  const [selectedEmployee, setSelectedEmployee] =
    useState<SelectedAttendanceEmployee | null>(null);
  const [exportValidationError, setExportValidationError] = useState<string | null>(null);
  const [isDownloading, setIsDownloading] = useState<boolean>(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [isExportSubmitting, setIsExportSubmitting] = useState<boolean>(false);

  const invalidRange = hasInvalidDateRange(filter.from, filter.to);
  const queryParams = useMemo(
    () => buildAttendanceListQueryParams(filter, page, DEFAULT_ATTENDANCE_PAGE_SIZE),
    [filter, page]
  );

  const attendanceQuery = useAttendanceList(queryParams, {
    enabled: isAdmin && !invalidRange,
  });

  const employeeLookupQuery = useEmployeeLookup({ limit: 100 }, { enabled: isAdmin });
  const reportHook = useAttendanceReport();
  const employeeHistory = useEmployeeAttendanceHistoryController(selectedEmployee?.id);
  const {
    override,
    onOverride,
    onClearOverrideError: clearListOverrideError,
  } = useScopedOverrideHandler(attendanceQuery.items);

  const data: AttendanceLoadState = useMemo(
    () =>
      toAttendanceLoadState({
        isAdmin,
        unauthorizedMessage: "غير مصرح بعرض سجلات الحضور",
        validationError: invalidRange
          ? "تاريخ البداية يجب أن يكون قبل أو مساوياً لتاريخ النهاية."
          : null,
        isLoading: attendanceQuery.isLoading,
        isError: attendanceQuery.isError,
        error: attendanceQuery.error,
        fallbackMessage: "تعذر تحميل سجلات الحضور",
        response: attendanceQuery.data,
        statusFilter: filter.status,
        retry: () => void attendanceQuery.refetch(),
      }),
    [attendanceQuery, filter.status, invalidRange, isAdmin]
  );

  const employeesLookup: Remote<readonly EmployeeLookupDto[]> = useMemo(() => {
    if (!isAdmin) {
      return {
        kind: "error",
        message: "غير مصرح بعرض قائمة الموظفين",
        retry: () => void employeeLookupQuery.refetch(),
      };
    }
    if (employeeLookupQuery.isLoading) return { kind: "loading" };
    if (employeeLookupQuery.isError) {
      return {
        kind: "error",
        message: employeeLookupQuery.error ?? "تعذر تحميل قائمة الموظفين",
        retry: () => void employeeLookupQuery.refetch(),
      };
    }
    if (employeeLookupQuery.employees.length === 0) return { kind: "empty" };
    return { kind: "ready", value: employeeLookupQuery.employees };
  }, [employeeLookupQuery, isAdmin]);

  const capabilities: AttendanceCapabilities = useMemo(
    () => getAttendanceCapabilities(role),
    [role]
  );

  const onFilterChange = useCallback((nextFilter: AttendanceFilter) => {
    setFilter(nextFilter);
    setPage(1);
  }, []);

  const onPageChange = useCallback((nextPage: number) => {
    setPage(Math.max(1, nextPage));
  }, []);

  const onClearOverrideError = useCallback(() => {
    clearListOverrideError();
    employeeHistory.onClearOverrideError();
  }, [clearListOverrideError, employeeHistory]);

  const onExportWithFilter = useCallback(
    async (reportFilter?: AttendanceFilter) => {
      const targetFilter = reportFilter ?? filter;
      const rangeError = validateReportDateRange(targetFilter.from, targetFilter.to);
      if (rangeError) {
        setExportValidationError(rangeError);
        throw new Error(rangeError);
      }
      setExportValidationError(null);
      setDownloadError(null);
      setIsExportSubmitting(true);
      try {
        await reportHook.generateReport(buildAttendanceReportQueryParams(targetFilter));
      } finally {
        setIsExportSubmitting(false);
      }
    },
    [filter, reportHook]
  );

  const onExport = useCallback(() => onExportWithFilter(filter), [filter, onExportWithFilter]);

  const onResetExport = useCallback(() => {
    setExportValidationError(null);
    setDownloadError(null);
    reportHook.reset();
  }, [reportHook]);

  const reportDownloadUrl = reportHook.job?.downloadUrl ?? null;

  const onDownload = useCallback(
    async (jobId: string) => {
      try {
        setIsDownloading(true);
        setDownloadError(null);
        const target = reportDownloadUrl || jobId;
        const filename =
          filter.from && filter.to
            ? `attendance-${filter.from}-to-${filter.to}.xlsx`
            : "attendance-report.xlsx";
        await downloadReportFile(target, filename);
      } catch (err) {
        const msg = extractErrorMessage(err, "تعذر تحميل ملف التقرير.");
        setDownloadError(msg);
        throw err;
      } finally {
        setIsDownloading(false);
      }
    },
    [filter.from, filter.to, reportDownloadUrl]
  );

  const downloadAction: ActionState = useMemo(
    () => ({
      pending: isDownloading,
      error: downloadError,
      conflict: null,
    }),
    [downloadError, isDownloading]
  );

  const job = useMemo(
    () =>
      toReportJobState({
        jobId: reportHook.jobId,
        job: reportHook.job,
        isSubmitting: isExportSubmitting,
        isPolling: reportHook.isGenerating && !isExportSubmitting,
        isCompleted: reportHook.isCompleted,
        isFailed: reportHook.isFailed,
        isTimedOut: reportHook.isTimedOut,
        error: exportValidationError ?? reportHook.error,
        isAdmin,
        downloadAction,
        onDownload,
      }),
    [
      downloadAction,
      exportValidationError,
      isAdmin,
      isExportSubmitting,
      onDownload,
      reportHook.error,
      reportHook.isCompleted,
      reportHook.isFailed,
      reportHook.isGenerating,
      reportHook.isTimedOut,
      reportHook.job,
      reportHook.jobId,
    ]
  );

  const exportAction: ActionState = useMemo(
    () => ({
      pending: isExportSubmitting || reportHook.isGenerating,
      error: exportValidationError ?? reportHook.error ?? downloadError,
      conflict: null,
    }),
    [
      downloadError,
      exportValidationError,
      isExportSubmitting,
      reportHook.error,
      reportHook.isGenerating,
    ]
  );

  const onSelectEmployee = useCallback((employee: SelectedAttendanceEmployee | null) => {
    setSelectedEmployee(employee);
  }, []);

  return {
    data,
    filter,
    capabilities,
    onFilterChange,
    onPageChange,
    job,
    override,
    exportAction,
    onOverride,
    onExport,
    isFetching: attendanceQuery.isFetching && !attendanceQuery.isLoading,
    selectedEmployee,
    employeeHistory,
    employeesLookup,
    onSelectEmployee,
    onExportWithFilter,
    onResetExport,
    onClearOverrideError,
  };
}
