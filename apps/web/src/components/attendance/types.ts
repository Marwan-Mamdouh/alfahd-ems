import type {
  AttendanceListItemDto,
  AttendanceStatus,
  Department,
  JobStatusResponseDto,
  OverrideAttendanceDto,
} from "@alfahd/types";

/**
 * Attendance record model for frontend presentation.
 * Authoritative backend AttendanceListItemDto, with optional legacy aliases for compatibility.
 */
export type AttendanceRow = AttendanceListItemDto & {
  /** Optional legacy alias for userId */
  employeeId?: string;
  /** Optional legacy alias for workDate */
  date?: string;
  /** Optional legacy alias for checkInAt */
  checkIn?: string | null;
  /** Optional legacy alias for checkOutAt */
  checkOut?: string | null;
  /** Optional legacy alias for minutes worked */
  workingMinutes?: number | null;
};

/**
 * Filter values for querying the attendance list.
 * Aligned with AttendanceListQueryDto and A2 handoff contract.
 */
export interface AttendanceFilter {
  from?: string;
  to?: string;
  employeeId?: string;
  employee_id?: string;
  department?: Department | "";
  status?: AttendanceStatus | "";
  /** Legacy alias for from */
  dateFrom?: string;
  /** Legacy alias for to */
  dateTo?: string;
}

/** Backward compatibility alias for AttendanceFilter */
export type AttendanceFiltersValue = AttendanceFilter;

/**
 * Accurate server-provided attendance totals across all matching records,
 * not merely the current paginated view.
 */
export interface AttendanceTotals {
  total: number;
  onTime: number;
  late: number;
}

/**
 * Paginated attendance page envelope.
 */
export interface AttendancePage {
  page: {
    items: readonly AttendanceRow[];
    total: number;
    page: number;
    pageSize: number;
  };
  totals: AttendanceTotals;
}

/**
 * Presentation load state for attendance data.
 */
export type AttendanceLoadState =
  | { kind: "loading" }
  | { kind: "error"; message: string; retry?: () => void }
  | { kind: "ready"; value: AttendancePage }
  | { kind: "empty" }
  | { kind: "forbidden"; message?: string };

/**
 * Action-level capabilities for attendance features.
 */
export interface AttendanceCapabilities {
  view: boolean;
  override: boolean;
  export: boolean;
}

/**
 * State representing asynchronous background export job lifecycle.
 */
export type Job =
  | { kind: "idle" }
  | { kind: "submitting" }
  | { kind: "polling"; job: JobStatusResponseDto }
  | { kind: "complete"; job: JobStatusResponseDto }
  | { kind: "error"; message: string };

/**
 * Form values for an admin attendance override.
 */
export interface OverrideAttendanceFormData {
  checkInAt?: string;
  checkOutAt?: string;
  status?: AttendanceStatus;
  overrideReason: string;
}

/**
 * Parameters for requesting an attendance Excel report.
 */
export interface ReportExportFormData {
  from: string;
  to: string;
  department?: Department;
  employeeId?: string;
}

/**
 * Filter for employee-specific history (department is fixed to the employee).
 */
export type EmployeeAttendanceHistoryFilter = Pick<
  AttendanceFilter,
  "from" | "to" | "status"
> & {
  dateFrom?: string;
  dateTo?: string;
};

/**
 * Props for Employee Attendance History component.
 * Aligned with phase2-handoff EmployeeAttendanceHistoryProps.
 */
export interface EmployeeAttendanceHistoryProps {
  data?: AttendanceLoadState;
  filter: EmployeeAttendanceHistoryFilter;
  capabilities?: Pick<AttendanceCapabilities, "view" | "override">;
  onFilterChange: (filter: EmployeeAttendanceHistoryFilter) => void;
  onPageChange?: (page: number) => void;
  onOverride?: (id: string, value: OverrideAttendanceDto) => Promise<void>;
  employeeId?: string;
  employeeName?: string;
  departmentName?: string;
  onBack?: () => void;
  canOverride?: boolean;
  onOverrideClick?: (record: AttendanceRow) => void;
  // Flat props for backward compatibility
  records?: AttendanceRow[];
  totals?: AttendanceTotals | null;
  filteredTotal?: number | null;
  isLoading?: boolean;
  error?: Error | { message: string } | null;
  isForbidden?: boolean;
  onRetry?: () => void;
  page?: number;
  pageSize?: number;
  total?: number;
}

/**
 * Props for the unified Attendance management presentational component.
 */
export interface AttendanceProps {
  data: AttendanceLoadState;
  filter: AttendanceFilter;
  capabilities: AttendanceCapabilities;
  onFilterChange: (filter: AttendanceFilter) => void;
  onPageChange: (page: number) => void;
  job?: Job;
  onOverride?: (id: string, value: OverrideAttendanceDto) => Promise<void>;
  onExport?: () => Promise<void>;
  onExportRequest?: (params: ReportExportFormData) => Promise<void>;
  onDownload?: (jobId: string, url: string) => void;
  onReset?: () => void;
  employeeHistoryData?: AttendanceLoadState;
  onEmployeeHistoryFilterChange?: (filter: EmployeeAttendanceHistoryFilter) => void;
  onEmployeeHistoryPageChange?: (page: number) => void;
}
