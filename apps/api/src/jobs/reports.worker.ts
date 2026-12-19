import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, OnApplicationShutdown } from '@nestjs/common';
import { Job, UnrecoverableError } from 'bullmq';
import { AttendanceReportService } from '../attendance/attendance-report.service.js';
import { RouterInventoryReportService } from '../modules/routers/router-inventory-report.service.js';
import type { ReportGenerationResult, ReportJobData } from './report-job.types.js';
import { closeWorkerSafely } from './worker-providers.js';

@Processor('reports')
@Injectable()
export class ReportsWorker extends WorkerHost implements OnApplicationShutdown {
  constructor(
    private readonly attendanceReportService: AttendanceReportService,
    private readonly routerInventoryReportService: RouterInventoryReportService,
  ) {
    super();
  }

  async onApplicationShutdown(): Promise<void> {
    await closeWorkerSafely(this);
  }

  async process(job: Job<ReportJobData>): Promise<ReportGenerationResult> {
    if (job.data?.type === 'ATTENDANCE_SUMMARY') {
      return this.attendanceReportService.generateSummaryReport(job.data.params ?? {});
    }

    if (job.data?.type === 'ROUTER_INVENTORY_REPORT') {
      return this.routerInventoryReportService.generateInventoryReport(job.data.params ?? {});
    }

    const unsupportedType = (job.data as { type?: unknown } | undefined)?.type;
    throw new UnrecoverableError(`Unsupported report job type: ${String(unsupportedType)}`);
  }
}
