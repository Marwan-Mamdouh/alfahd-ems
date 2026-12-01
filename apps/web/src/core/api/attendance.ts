import { api, unwrap } from "@/core/api/axios-instance";
import { ENDPOINTS } from "@/core/api/endpoints";
import type {
  AttendanceListQueryDto,
  AttendanceListResponseDto,
  AttendanceRecordDto,
  OverrideAttendanceDto,
} from "@/core/api/types";

// Note: `ENDPOINTS.attendance` in `endpoints.ts` (owned by A3) omits `.list` per `endpoints.spec.ts`.
const ATTENDANCE_ROOT = "/attendance";

/**
 * Fetch paginated attendance records and contextual totals (`GET /attendance`, ADMIN only).
 * Preserves `filteredTotal` and `totals` directly from the API envelope.
 */
export async function fetchAttendanceList(
  params?: AttendanceListQueryDto
): Promise<AttendanceListResponseDto> {
  const response = await api.get<{ data: AttendanceListResponseDto }>(ATTENDANCE_ROOT, {
    params,
  });
  return unwrap(response);
}

/**
 * Administratively override an attendance record with mandatory `overrideReason` (`PATCH /attendance/:id`, ADMIN only).
 */
export async function overrideAttendance(
  id: string,
  dto: OverrideAttendanceDto
): Promise<AttendanceRecordDto> {
  const response = await api.patch<{ data: AttendanceRecordDto }>(
    ENDPOINTS.attendance.override(id),
    dto
  );
  return unwrap(response);
}
