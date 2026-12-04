import { Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { Role, type JobStatusResponseDto } from '@alfahd/types';
import type { JwtUser } from '../auth/strategies/jwt.strategy.js';
import {
  LOCAL_REPORT_PREFIX,
  LocalReportStorageService,
} from '../storage/local-report-storage.service.js';

/**
 * Generic failure text returned to clients. Raw `job.failedReason` is never
 * exposed: a worker crash can carry DB connection strings, table/column names,
 * or Cloudinary internals (information disclosure).
 */
export const GENERIC_JOB_ERROR = 'Report generation failed';

@Injectable()
export class JobsService {
  private readonly logger = new Logger(JobsService.name);

  constructor(
    @InjectQueue('reports') private readonly reportsQueue: Queue,
    @Optional() @InjectQueue('ip-imports') private readonly ipImportsQueue?: Queue,
    @Optional() private readonly localReports?: LocalReportStorageService,
  ) {}

  private async getAuthorizedJob(jobId: string, currentUser?: JwtUser) {
    let job = await this.reportsQueue.getJob(jobId);
    if (!job && this.ipImportsQueue) {
      job = await this.ipImportsQueue.getJob(jobId);
    }
    if (!job) {
      throw new NotFoundException(`Job with ID ${jobId} not found`);
    }

    if (currentUser && currentUser.role !== Role.ADMIN) {
      const requestedBy = job.data?.requestedBy;
      if (!requestedBy || requestedBy !== currentUser.userId) {
        throw new NotFoundException(`Job with ID ${jobId} not found`);
      }
    }
    return job;
  }

  async getJobStatus(jobId: string, currentUser?: JwtUser): Promise<JobStatusResponseDto> {
    const job = await this.getAuthorizedJob(jobId, currentUser);

    const state = await job.getState();
    let status: JobStatusResponseDto['status'];

    switch (state) {
      case 'active':
        status = 'RUNNING';
        break;
      case 'completed':
        status = 'COMPLETED';
        break;
      case 'failed':
        status = 'FAILED';
        break;
      default:
        status = 'QUEUED';
        break;
    }

    const failedReason: string | null = job.failedReason ?? null;
    if (status === 'FAILED' && failedReason) {
      // Full detail stays server-side for operators.
      this.logger.error(`Job ${jobId} failed: ${failedReason}`);
    }

    const rv = job.returnvalue;

    const response: JobStatusResponseDto = {
      id: String(job.id),
      status,
      downloadUrl:
        typeof rv?.downloadUrl === 'string' && rv.downloadUrl.startsWith(LOCAL_REPORT_PREFIX)
          ? `/jobs/${encodeURIComponent(jobId)}/download`
          : (rv?.downloadUrl ?? null),
      error: status === 'FAILED' ? GENERIC_JOB_ERROR : null,
    };

    if (rv && (rv.inserted !== undefined || rv.skipped !== undefined)) {
      response.inserted = rv.inserted ?? 0;
      response.skipped = rv.skipped ?? 0;
      response.errors = rv.errors ?? [];
      response.result = rv;
    }

    return response;
  }

  private deriveReportFilename(jobData: unknown): string {
    const data =
      jobData && typeof jobData === 'object' ? (jobData as Record<string, unknown>) : null;
    const type = typeof data?.type === 'string' ? data.type : '';
    const params =
      data?.params && typeof data.params === 'object'
        ? (data.params as Record<string, unknown>)
        : null;

    let rawFilename = 'report.xlsx';
    if (type === 'ATTENDANCE_SUMMARY') {
      const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
      const from = typeof params?.from === 'string' ? params.from : '';
      const to = typeof params?.to === 'string' ? params.to : '';
      rawFilename =
        dateRegex.test(from) && dateRegex.test(to)
          ? `attendance-report-${from}-to-${to}.xlsx`
          : 'attendance-report.xlsx';
    } else if (type === 'ROUTER_INVENTORY_REPORT') {
      rawFilename = 'router-inventory-report.xlsx';
    }

    return /^[a-zA-Z0-9._-]+$/.test(rawFilename) ? rawFilename : 'report.xlsx';
  }

  async getLocalReportDownload(
    jobId: string,
    currentUser: JwtUser,
  ): Promise<{ buffer: Buffer; filename: string }> {
    const job = await this.getAuthorizedJob(jobId, currentUser);
    const url = job.returnvalue?.downloadUrl;
    if (
      (await job.getState()) !== 'completed' ||
      typeof url !== 'string' ||
      !url.startsWith(LOCAL_REPORT_PREFIX) ||
      !this.localReports
    ) {
      throw new NotFoundException('Report not found');
    }
    const buffer = await this.localReports.readReport(url.slice(LOCAL_REPORT_PREFIX.length));
    return {
      buffer,
      filename: this.deriveReportFilename(job.data),
    };
  }

  async downloadLocalReport(jobId: string, currentUser: JwtUser): Promise<Buffer> {
    const { buffer } = await this.getLocalReportDownload(jobId, currentUser);
    return buffer;
  }
}
