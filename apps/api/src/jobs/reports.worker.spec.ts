import { describe, it, expect, vi, beforeEach } from 'vitest';
import { UnrecoverableError } from 'bullmq';
import { ReportsWorker } from './reports.worker.js';
import {
  closeWorkerSafely,
  isWorkerRegistrationEnabled,
  workerProviders,
} from './worker-providers.js';
import type { AttendanceReportService } from '../attendance/attendance-report.service.js';
import type { RouterInventoryReportService } from '../modules/routers/router-inventory-report.service.js';
import type { ReportJobData } from './report-job.types.js';
import type { Job } from 'bullmq';
import type { WorkerHost } from '@nestjs/bullmq';

describe('ReportsWorker', () => {
  let attendanceReportService: { generateSummaryReport: ReturnType<typeof vi.fn> };
  let routerInventoryReportService: { generateInventoryReport: ReturnType<typeof vi.fn> };
  let worker: ReportsWorker;

  beforeEach(() => {
    attendanceReportService = {
      generateSummaryReport: vi.fn().mockResolvedValue({
        downloadUrl: 'https://cdn.example.com/reports/attendance.xlsx',
        totalRows: 2,
        completedAt: '2026-10-15T10:00:00.000Z',
      }),
    };
    routerInventoryReportService = {
      generateInventoryReport: vi.fn().mockResolvedValue({
        downloadUrl: 'https://cdn.example.com/reports/routers.xlsx',
        totalRows: 3,
        completedAt: '2026-10-15T10:00:00.000Z',
      }),
    };

    worker = new ReportsWorker(
      attendanceReportService as unknown as AttendanceReportService,
      routerInventoryReportService as unknown as RouterInventoryReportService,
    );
  });

  it('delegates ATTENDANCE_SUMMARY jobs to AttendanceReportService', async () => {
    const params = { from: '2026-10-01', to: '2026-10-31', department: 'TECHNICAL' };
    const job = {
      data: { type: 'ATTENDANCE_SUMMARY', params },
    } as unknown as Job<ReportJobData>;

    const result = await worker.process(job);

    expect(attendanceReportService.generateSummaryReport).toHaveBeenCalledWith(params);
    expect(routerInventoryReportService.generateInventoryReport).not.toHaveBeenCalled();
    expect(result.downloadUrl).toBe('https://cdn.example.com/reports/attendance.xlsx');
    expect(result.totalRows).toBe(2);
  });

  it('delegates ROUTER_INVENTORY_REPORT jobs to RouterInventoryReportService', async () => {
    const params = { warehouseId: 'wh-1' };
    const job = {
      data: { type: 'ROUTER_INVENTORY_REPORT', params },
    } as unknown as Job<ReportJobData>;

    const result = await worker.process(job);

    expect(routerInventoryReportService.generateInventoryReport).toHaveBeenCalledWith(params);
    expect(attendanceReportService.generateSummaryReport).not.toHaveBeenCalled();
    expect(result.downloadUrl).toBe('https://cdn.example.com/reports/routers.xlsx');
    expect(result.totalRows).toBe(3);
  });

  it('defaults missing params to an empty object when dispatching', async () => {
    const job = {
      data: { type: 'ROUTER_INVENTORY_REPORT' },
    } as unknown as Job<ReportJobData>;

    await worker.process(job);

    expect(routerInventoryReportService.generateInventoryReport).toHaveBeenCalledWith({});
  });

  it('throws UnrecoverableError for unsupported job types (e.g. IP_CSV_IMPORT)', async () => {
    const job = {
      data: { type: 'IP_CSV_IMPORT', csvContent: 'address\n10.0.0.1' },
    } as unknown as Job<ReportJobData>;

    await expect(worker.process(job)).rejects.toThrow(UnrecoverableError);
    await expect(worker.process(job)).rejects.toThrow('Unsupported report job type: IP_CSV_IMPORT');
    expect(attendanceReportService.generateSummaryReport).not.toHaveBeenCalled();
    expect(routerInventoryReportService.generateInventoryReport).not.toHaveBeenCalled();
  });

  it('throws UnrecoverableError when job.data is undefined', async () => {
    const job = {} as unknown as Job<ReportJobData>;

    await expect(worker.process(job)).rejects.toThrow(UnrecoverableError);
    await expect(worker.process(job)).rejects.toThrow('Unsupported report job type: undefined');
  });

  it('onApplicationShutdown resolves safely when _worker was never initialized', async () => {
    await expect(worker.onApplicationShutdown()).resolves.toBeUndefined();
  });

  it('onApplicationShutdown closes initialized worker with force=true', async () => {
    const close = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(worker, '_worker', { value: { close }, configurable: true });

    await worker.onApplicationShutdown();

    expect(close).toHaveBeenCalledWith(true);
  });
});

describe('worker-providers helpers', () => {
  it('isWorkerRegistrationEnabled returns false only for NODE_ENV=test', () => {
    const previousNodeEnv = process.env.NODE_ENV;
    try {
      expect(isWorkerRegistrationEnabled('test')).toBe(false);
      expect(isWorkerRegistrationEnabled('development')).toBe(true);
      expect(isWorkerRegistrationEnabled('production')).toBe(true);
      delete process.env.NODE_ENV;
      expect(isWorkerRegistrationEnabled(undefined)).toBe(true);
    } finally {
      process.env.NODE_ENV = previousNodeEnv;
    }
  });

  it('workerProviders omits providers when NODE_ENV=test and includes them otherwise', () => {
    const previousNodeEnv = process.env.NODE_ENV;
    class DummyWorker {}

    try {
      process.env.NODE_ENV = 'test';
      expect(workerProviders(DummyWorker)).toEqual([]);

      process.env.NODE_ENV = 'development';
      expect(workerProviders(DummyWorker)).toEqual([DummyWorker]);
    } finally {
      process.env.NODE_ENV = previousNodeEnv;
    }
  });

  it('closeWorkerSafely swallows getter errors from uninitialized WorkerHost', async () => {
    const uninitialized = {
      get worker() {
        throw new Error('Worker has not been initialized');
      },
    } as unknown as WorkerHost;

    await expect(closeWorkerSafely(uninitialized)).resolves.toBeUndefined();
  });
});
