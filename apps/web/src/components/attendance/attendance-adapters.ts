import { extractErrorMessage, httpStatus } from "@/core/api/errors";
import type {
  AttendanceListItemDto,
  AttendanceListQueryDto,
  AttendanceListResponseDto,
  AttendanceQueryDto,
  AttendanceStatus,
  JobStatusResponseDto,
  OverrideAttendanceDto,
} from "@/core/api/types";
import type {
  ActionState,
  AttendanceFilter,
  AttendanceLoadState,
  AttendancePage,
  AttendanceTotals,
  EmployeeAttendanceHistoryFilter,
  Mutation,
  ReportJob,
} from "@/phase2-handoff/interfaces";
import type { AttendanceRow } from "./attendance-table";

export type AttendanceTableRow = AttendanceRow;

export const DEFAULT_ATTENDANCE_PAGE_SIZE = 20;
export const MAX_REPORT_RANGE_DAYS = 366;
export const ATTENDANCE_TIMEZONE = "Africa/Cairo";

const CALENDAR_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATETIME_LOCAL_REGEX = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;

/**
 * Derives UI summary card totals from `filteredTotal` and contextual `totals`
 * without ever calculating from a single page's `items`.
 */
export function deriveAttendanceCardTotals(
  response: Pick<AttendanceListResponseDto, "filteredTotal" | "totals">,
  statusFilter?: AttendanceStatus
): AttendanceTotals {
  if (statusFilter === "ON_TIME") {
    return {
      total: response.filteredTotal,
      onTime: response.filteredTotal,
      late: 0,
    };
  }
  if (statusFilter === "LATE") {
    return {
      total: response.filteredTotal,
      onTime: 0,
      late: response.filteredTotal,
    };
  }
  return {
    total: response.filteredTotal,
    onTime: response.totals.onTime,
    late: response.totals.late,
  };
}

export function hasInvalidDateRange(from?: string, to?: string): boolean {
  return Boolean(from && to && from > to);
}

function parseStrictCalendarDate(value: string): Date | null {
  const match = CALENDAR_DATE_REGEX.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return dt;
}

export function validateReportDateRange(from?: string, to?: string): string | null {
  if (!from?.trim() || !to?.trim()) {
    return "يرجى تحديد تاريخ البداية وتاريخ النهاية لتصدير التقرير.";
  }
  const fromDate = parseStrictCalendarDate(from);
  const toDate = parseStrictCalendarDate(to);
  if (!fromDate || !toDate) {
    return "صيغة التاريخ غير صالحة. يرجى استخدام صيغة YYYY-MM-DD.";
  }
  if (fromDate.getTime() > toDate.getTime()) {
    return "تاريخ البداية يجب أن يكون قبل أو مساوياً لتاريخ النهاية.";
  }
  const diffDays = Math.ceil((toDate.getTime() - fromDate.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays > MAX_REPORT_RANGE_DAYS) {
    return "نطاق التاريخ للتقرير لا يمكن أن يتجاوز 366 يوماً (12 شهراً).";
  }
  return null;
}

export function buildAttendanceListQueryParams(
  filter: AttendanceFilter,
  page: number,
  pageSize = DEFAULT_ATTENDANCE_PAGE_SIZE
): AttendanceListQueryDto {
  const params: AttendanceListQueryDto = {
    page: Math.max(1, page),
    pageSize,
  };
  if (filter.from) params.from = filter.from;
  if (filter.to) params.to = filter.to;
  if (filter.employeeId) params.employee_id = filter.employeeId;
  if (filter.department) params.department = filter.department;
  if (filter.status) params.status = filter.status;
  return params;
}

/**
 * Employee attendance history queries strictly scope by `employee_id` and never pass `department`.
 */
export function buildEmployeeHistoryQueryParams(
  employeeId: string,
  filter: EmployeeAttendanceHistoryFilter,
  page: number,
  pageSize = DEFAULT_ATTENDANCE_PAGE_SIZE
): AttendanceListQueryDto {
  const params: AttendanceListQueryDto = {
    employee_id: employeeId,
    page: Math.max(1, page),
    pageSize,
  };
  if (filter.from) params.from = filter.from;
  if (filter.to) params.to = filter.to;
  if (filter.status) params.status = filter.status;
  return params;
}

export function buildAttendanceReportQueryParams(filter: AttendanceFilter): AttendanceQueryDto {
  const params: AttendanceQueryDto = {};
  if (filter.from) params.from = filter.from;
  if (filter.to) params.to = filter.to;
  if (filter.department) params.department = filter.department;
  if (filter.employeeId) params.employee_id = filter.employeeId;
  return params;
}

export function toAttendancePage(
  response: AttendanceListResponseDto,
  statusFilter?: AttendanceStatus
): AttendancePage {
  return {
    page: {
      items: response.items,
      total: response.filteredTotal,
      page: response.page,
      pageSize: response.pageSize,
    },
    totals: deriveAttendanceCardTotals(response, statusFilter),
  };
}

export function toAttendanceLoadState(options: {
  isAdmin: boolean;
  unauthorizedMessage?: string;
  validationError?: string | null;
  isLoading: boolean;
  isError: boolean;
  error: string | null;
  fallbackMessage: string;
  response: AttendanceListResponseDto | undefined;
  statusFilter?: AttendanceStatus;
  retry: () => void;
}): AttendanceLoadState {
  if (!options.isAdmin) {
    return {
      kind: "error",
      message: options.unauthorizedMessage ?? "غير مصرح بعرض سجلات الحضور",
      retry: options.retry,
    };
  }
  if (options.validationError) {
    return {
      kind: "error",
      message: options.validationError,
      retry: options.retry,
    };
  }
  if (options.isLoading) {
    return { kind: "loading" };
  }
  if (options.isError || !options.response) {
    return {
      kind: "error",
      message: options.error ?? options.fallbackMessage,
      retry: options.retry,
    };
  }
  return {
    kind: "ready",
    value: toAttendancePage(options.response, options.statusFilter),
  };
}

export function toOverrideMutationState(
  isPending: boolean,
  isError: boolean,
  error: unknown,
  fallbackMessage: string,
  validationError?: {
    message: string;
    fieldErrors?: Partial<Record<keyof OverrideAttendanceDto, string>>;
  } | null
): Mutation<OverrideAttendanceDto> {
  if (validationError) {
    return {
      pending: false,
      error: validationError.message,
      fieldErrors: validationError.fieldErrors ?? {},
      conflict: null,
    };
  }
  if (!isError) {
    return {
      pending: isPending,
      error: null,
      fieldErrors: {},
      conflict: null,
    };
  }
  const message = extractErrorMessage(error, fallbackMessage);
  const status = httpStatus(error);
  return {
    pending: isPending,
    error: message,
    fieldErrors: {},
    conflict: status === 409 ? message : null,
  };
}

export function validateAndSanitizeOverrideDto(
  dto: OverrideAttendanceDto,
  existingRecord?: Pick<AttendanceListItemDto, "checkInAt" | "checkOutAt">
): {
  dto?: OverrideAttendanceDto;
  error?: string;
  fieldErrors?: Partial<Record<keyof OverrideAttendanceDto, string>>;
} {
  const trimmedReason = dto.overrideReason?.trim() ?? "";
  if (!trimmedReason) {
    return {
      error: "سبب التعديل الإداري مطلوب ولا يمكن أن يكون فارغاً.",
      fieldErrors: { overrideReason: "سبب التعديل الإداري مطلوب." },
    };
  }

  let parsedCheckIn: Date | null = null;
  if (dto.checkInAt !== undefined) {
    parsedCheckIn = new Date(dto.checkInAt);
    if (Number.isNaN(parsedCheckIn.getTime())) {
      return {
        error: "صيغة وقت الحضور غير صالحة.",
        fieldErrors: { checkInAt: "صيغة وقت الحضور غير صالحة." },
      };
    }
  } else if (existingRecord?.checkInAt) {
    const existing = new Date(existingRecord.checkInAt);
    if (!Number.isNaN(existing.getTime())) {
      parsedCheckIn = existing;
    }
  }

  let parsedCheckOut: Date | null = null;
  if (dto.checkOutAt !== undefined) {
    parsedCheckOut = new Date(dto.checkOutAt);
    if (Number.isNaN(parsedCheckOut.getTime())) {
      return {
        error: "صيغة وقت الانصراف غير صالحة.",
        fieldErrors: { checkOutAt: "صيغة وقت الانصراف غير صالحة." },
      };
    }
  } else if (existingRecord?.checkOutAt) {
    const existing = new Date(existingRecord.checkOutAt);
    if (!Number.isNaN(existing.getTime())) {
      parsedCheckOut = existing;
    }
  }

  if (parsedCheckIn && parsedCheckOut && parsedCheckOut.getTime() < parsedCheckIn.getTime()) {
    return {
      error: "وقت الانصراف يجب أن يكون بعد وقت الحضور.",
      fieldErrors: { checkOutAt: "وقت الانصراف يجب أن يكون بعد وقت الحضور." },
    };
  }

  return {
    dto: {
      ...(dto.checkInAt !== undefined ? { checkInAt: dto.checkInAt } : {}),
      ...(dto.checkOutAt !== undefined ? { checkOutAt: dto.checkOutAt } : {}),
      ...(dto.status !== undefined ? { status: dto.status } : {}),
      overrideReason: trimmedReason,
    },
  };
}

export function toReportJobState(options: {
  jobId: string | null;
  job: JobStatusResponseDto | null | undefined;
  isSubmitting: boolean;
  isPolling: boolean;
  isCompleted: boolean;
  isFailed: boolean;
  isTimedOut: boolean;
  error: string | null;
  isAdmin: boolean;
  downloadAction: ActionState;
  onDownload: (jobId: string) => Promise<void>;
}): ReportJob {
  if (options.isSubmitting) {
    return { kind: "submitting" };
  }
  if (options.error || options.isFailed || options.isTimedOut) {
    return {
      kind: "error",
      message: options.error ?? "فشل إنشاء تقرير الحضور.",
    };
  }
  if (options.job) {
    const { id, status, error, inserted, skipped, errors, result } = options.job;
    const jobWithoutUrl = { id, status, error, inserted, skipped, errors, result };
    if (options.isCompleted && options.job.status === "COMPLETED") {
      return {
        kind: "complete",
        job: { ...jobWithoutUrl, status: "COMPLETED" },
        download: {
          canDownload: options.isAdmin,
          action: options.downloadAction,
          onDownload: options.onDownload,
        },
      };
    }
    return {
      kind: "polling",
      job: jobWithoutUrl,
    };
  }
  if (options.isPolling && options.jobId) {
    return {
      kind: "polling",
      job: { id: options.jobId, status: "QUEUED", error: null },
    };
  }
  return { kind: "idle" };
}

function getTimezoneParts(date: Date, timeZone = ATTENDANCE_TIMEZONE) {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const lookup: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== "literal") {
      lookup[part.type] = part.value;
    }
  }
  const hour = lookup.hour === "24" ? "00" : lookup.hour;
  return {
    year: lookup.year,
    month: lookup.month,
    day: lookup.day,
    hour,
    minute: lookup.minute,
    second: lookup.second,
  };
}

/**
 * Formats an ISO timestamp string into `YYYY-MM-DDTHH:mm` in `Africa/Cairo` timezone
 * for `<input type="datetime-local" />` controls.
 */
export function isoToCairoDatetimeLocal(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const parts = getTimezoneParts(date, ATTENDANCE_TIMEZONE);
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

/**
 * Parses a `YYYY-MM-DDTHH:mm` wall-clock value in `Africa/Cairo` timezone into a UTC ISO string,
 * independent of the host browser's local timezone.
 */
export function cairoDatetimeLocalToIso(localValue: string): string | null {
  const match = DATETIME_LOCAL_REGEX.exec(localValue.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6] ?? "0");

  const utcGuessMs = Date.UTC(year, month - 1, day, hour, minute, second);
  const getOffsetMs = (ms: number) => {
    const p = getTimezoneParts(new Date(ms), ATTENDANCE_TIMEZONE);
    const tzAsUtcMs = Date.UTC(
      Number(p.year),
      Number(p.month) - 1,
      Number(p.day),
      Number(p.hour),
      Number(p.minute),
      Number(p.second)
    );
    return tzAsUtcMs - ms;
  };

  const offset1 = getOffsetMs(utcGuessMs);
  const candidate1 = utcGuessMs - offset1;
  const offset2 = getOffsetMs(candidate1);
  const finalMs = utcGuessMs - offset2;
  const finalDate = new Date(finalMs);
  if (Number.isNaN(finalDate.getTime())) return null;
  return finalDate.toISOString();
}

export function mapAttendanceItemToTableRow(item: AttendanceListItemDto): AttendanceRow {
  return {
    id: item.id,
    userId: item.userId,
    employeeId: item.userId,
    employeeName: item.employeeName,
    department: item.department,
    workDate: item.workDate,
    date: item.workDate,
    checkInAt: item.checkInAt,
    checkIn: item.checkInAt,
    checkOutAt: item.checkOutAt,
    checkOut: item.checkOutAt,
    checkInDistanceM: item.checkInDistanceM,
    hoursWorked: item.hoursWorked,
    workingMinutes: item.hoursWorked !== null ? Math.round(item.hoursWorked * 60) : null,
    status: item.status,
    overrideReason: item.overrideReason,
    overriddenBy: item.overriddenBy,
    overriddenAt: item.overriddenAt,
  };
}
