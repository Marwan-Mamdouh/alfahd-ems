import type { Department } from '@alfahd/types';

export interface ReportGenerationResult {
  downloadUrl: string;
  totalRows: number;
  completedAt: string;
}

export interface AttendanceReportParams {
  from?: string;
  to?: string;
  department?: Department;
  employee_id?: string;
}

export interface RouterInventoryReportParams {
  warehouseId?: string;
}

export type ReportJobData =
  | {
      type: 'ATTENDANCE_SUMMARY';
      params?: AttendanceReportParams;
      requestedBy?: string;
    }
  | {
      type: 'ROUTER_INVENTORY_REPORT';
      params?: RouterInventoryReportParams;
      requestedBy?: string;
    };
