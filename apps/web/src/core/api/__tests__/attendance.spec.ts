import { describe, it, expect, vi, beforeEach } from "vitest";
import type { AxiosResponse, InternalAxiosRequestConfig } from "axios";
import { api } from "../axios-instance";
import { fetchAttendanceList, overrideAttendance } from "../attendance";
import type { AttendanceListResponseDto, AttendanceRecordDto } from "../types";

describe("Attendance API Client Functions", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("calls GET /attendance with combined filters/pagination and preserves filteredTotal and totals", async () => {
    const payload: AttendanceListResponseDto = {
      items: [
        {
          id: "att-1",
          userId: "emp-1",
          employeeName: "Omar Ali",
          department: "TECHNICAL",
          workDate: "2026-11-10",
          checkInAt: "2026-11-10T07:30:00.000Z",
          checkOutAt: "2026-11-10T15:30:00.000Z",
          checkInDistanceM: 12,
          hoursWorked: 8,
          status: "LATE",
          overrideReason: null,
          overriddenBy: null,
          overriddenAt: null,
        },
      ],
      page: 2,
      pageSize: 20,
      filteredTotal: 25,
      totals: { total: 100, onTime: 75, late: 25 },
    };

    let capturedUrl = "";
    let capturedParams: Record<string, unknown> = {};

    api.defaults.adapter = async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
      capturedUrl = config.url ?? "";
      capturedParams = (config.params as Record<string, unknown>) ?? {};
      return {
        data: { data: payload },
        status: 200,
        statusText: "OK",
        headers: {},
        config,
      };
    };

    const result = await fetchAttendanceList({
      from: "2026-11-01",
      to: "2026-11-30",
      employee_id: "emp-1",
      department: "TECHNICAL",
      status: "LATE",
      page: 2,
      pageSize: 20,
    });

    expect(capturedUrl).toBe("/attendance");
    expect(capturedParams).toEqual({
      from: "2026-11-01",
      to: "2026-11-30",
      employee_id: "emp-1",
      department: "TECHNICAL",
      status: "LATE",
      page: 2,
      pageSize: 20,
    });
    expect(result).toEqual(payload);
  });

  it("calls PATCH /attendance/:id with override payload and mandatory overrideReason", async () => {
    const updatedRecord: AttendanceRecordDto = {
      id: "att-1",
      workDate: "2026-11-10",
      checkInAt: "2026-11-10T06:50:00.000Z",
      checkInDistanceM: 12,
      checkOutAt: "2026-11-10T15:00:00.000Z",
      status: "ON_TIME",
      hoursWorked: 8.17,
      overrideReason: "Biometric gate offline",
      overriddenBy: "admin-1",
      overriddenAt: "2026-11-10T16:00:00.000Z",
    };

    let capturedMethod = "";
    let capturedUrl = "";
    let capturedBody: unknown;

    api.defaults.adapter = async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
      capturedMethod = config.method ?? "";
      capturedUrl = config.url ?? "";
      capturedBody = typeof config.data === "string" ? JSON.parse(config.data) : config.data;
      return {
        data: { data: updatedRecord },
        status: 200,
        statusText: "OK",
        headers: {},
        config,
      };
    };

    const result = await overrideAttendance("att-1", {
      status: "ON_TIME",
      checkInAt: "2026-11-10T06:50:00.000Z",
      checkOutAt: "2026-11-10T15:00:00.000Z",
      overrideReason: "Biometric gate offline",
    });

    expect(capturedMethod.toLowerCase()).toBe("patch");
    expect(capturedUrl).toBe("/attendance/att-1");
    expect(capturedBody).toEqual({
      status: "ON_TIME",
      checkInAt: "2026-11-10T06:50:00.000Z",
      checkOutAt: "2026-11-10T15:00:00.000Z",
      overrideReason: "Biometric gate offline",
    });
    expect(result).toEqual(updatedRecord);
  });
});
