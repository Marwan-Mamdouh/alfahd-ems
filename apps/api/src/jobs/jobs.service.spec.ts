import { describe, it, expect, vi } from 'vitest';
import { NotFoundException } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { Role } from '@alfahd/types';
import { JobsService } from './jobs.service.js';
import type { JwtUser } from '../auth/strategies/jwt.strategy.js';
import type { LocalReportStorageService } from '../storage/local-report-storage.service.js';

describe('JobsService', () => {
  it('throws NotFoundException when job does not exist', async () => {
    const queueMock = {
      getJob: vi.fn().mockResolvedValue(null),
    } as unknown as Queue;

    const service = new JobsService(queueMock);
    await expect(service.getJobStatus('missing-id')).rejects.toThrow(NotFoundException);
  });

  it('returns mapped status and downloadUrl for completed job', async () => {
    const queueMock = {
      getJob: vi.fn().mockResolvedValue({
        id: 'job-123',
        getState: vi.fn().mockResolvedValue('completed'),
        returnvalue: { downloadUrl: 'https://cdn.example.com/report.xlsx' },
        failedReason: null,
      }),
    } as unknown as Queue;

    const service = new JobsService(queueMock);
    const result = await service.getJobStatus('job-123');

    expect(result).toEqual({
      id: 'job-123',
      status: 'COMPLETED',
      downloadUrl: 'https://cdn.example.com/report.xlsx',
      error: null,
    });
  });

  it('returns RUNNING and FAILED statuses properly', async () => {
    const runningJobMock = {
      id: 'job-active',
      getState: vi.fn().mockResolvedValue('active'),
      returnvalue: null,
      failedReason: null,
    };
    const failedJobMock = {
      id: 'job-failed',
      getState: vi.fn().mockResolvedValue('failed'),
      returnvalue: null,
      failedReason: 'Something blew up',
    };

    const queueMock = {
      getJob: vi.fn((id: string) => {
        if (id === 'active') return Promise.resolve(runningJobMock);
        if (id === 'failed') return Promise.resolve(failedJobMock);
        return Promise.resolve(null);
      }),
    } as unknown as Queue;

    const service = new JobsService(queueMock);

    const activeRes = await service.getJobStatus('active');
    expect(activeRes.status).toBe('RUNNING');

    const failedRes = await service.getJobStatus('failed');
    expect(failedRes.status).toBe('FAILED');
    expect(failedRes.error).toBe('Report generation failed');
  });

  it('never leaks the raw failedReason (DB strings, stack traces) to the client', async () => {
    const leakyReason =
      'connect ECONNREFUSED 10.0.3.7:5432 - select * from attendance_records failed';
    const queueMock = {
      getJob: vi.fn().mockResolvedValue({
        id: 'job-leaky',
        getState: vi.fn().mockResolvedValue('failed'),
        returnvalue: null,
        failedReason: leakyReason,
      }),
    } as unknown as Queue;

    const service = new JobsService(queueMock);
    const res = await service.getJobStatus('job-leaky');

    expect(res.status).toBe('FAILED');
    expect(res.error).toBe('Report generation failed');
    expect(JSON.stringify(res)).not.toContain('ECONNREFUSED');
    expect(JSON.stringify(res)).not.toContain('attendance_records');
  });

  it('still populates error for a FAILED job whose failedReason is empty (HARD-07)', async () => {
    // Contract: a FAILED job always reports a client-safe error string — an
    // empty failedReason must not turn `error` into null.
    const queueMock = {
      getJob: vi.fn().mockResolvedValue({
        id: 'job-no-reason',
        getState: vi.fn().mockResolvedValue('failed'),
        returnvalue: null,
        failedReason: null,
      }),
    } as unknown as Queue;

    const service = new JobsService(queueMock);
    const res = await service.getJobStatus('job-no-reason');

    expect(res.status).toBe('FAILED');
    expect(res.error).toBe('Report generation failed');
  });

  describe('authorization', () => {
    const jobMock = {
      id: 'job-auth',
      data: { requestedBy: 'user-owner' },
      getState: vi.fn().mockResolvedValue('completed'),
      returnvalue: { downloadUrl: 'https://cdn.example.com/report.xlsx' },
      failedReason: null,
    };

    const queueMock = {
      getJob: vi.fn().mockResolvedValue(jobMock),
    } as unknown as Queue;

    it('allows Admin to query any job', async () => {
      const service = new JobsService(queueMock);
      const res = await service.getJobStatus('job-auth', {
        userId: 'admin-id',
        role: Role.ADMIN,
      } as unknown as JwtUser);
      expect(res.id).toBe('job-auth');
    });

    it('allows requester to query their own job', async () => {
      const service = new JobsService(queueMock);
      const res = await service.getJobStatus('job-auth', {
        userId: 'user-owner',
        role: Role.TECHNICIAN,
      } as unknown as JwtUser);
      expect(res.id).toBe('job-auth');
    });

    it('rejects non-admin querying another user job with NotFoundException (404)', async () => {
      const service = new JobsService(queueMock);
      await expect(
        service.getJobStatus('job-auth', {
          userId: 'user-other',
          role: Role.TECHNICIAN,
        } as unknown as JwtUser),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('getLocalReportDownload', () => {
    const adminUser = {
      userId: 'admin-1',
      role: Role.ADMIN,
    } as unknown as JwtUser;

    const ownerUser = {
      userId: 'owner-1',
      role: Role.TECHNICIAN,
    } as unknown as JwtUser;

    const otherUser = {
      userId: 'other-1',
      role: Role.TECHNICIAN,
    } as unknown as JwtUser;

    const createLocalStorageMock = (buffer = Buffer.from('xlsx-bytes')) =>
      ({
        readReport: vi.fn().mockResolvedValue(buffer),
      }) as unknown as LocalReportStorageService;

    it('derives date-bounded filename for ATTENDANCE_SUMMARY', async () => {
      const queueMock = {
        getJob: vi.fn().mockResolvedValue({
          id: 'att-1',
          data: {
            type: 'ATTENDANCE_SUMMARY',
            params: { from: '2026-11-01', to: '2026-11-30' },
            requestedBy: 'owner-1',
          },
          getState: vi.fn().mockResolvedValue('completed'),
          returnvalue: { downloadUrl: 'local-report:att-1.xlsx' },
        }),
      } as unknown as Queue;

      const localStorageMock = createLocalStorageMock();
      const service = new JobsService(queueMock, undefined, localStorageMock);
      const res = await service.getLocalReportDownload('att-1', ownerUser);

      expect(res.filename).toBe('attendance-report-2026-11-01-to-2026-11-30.xlsx');
      expect(res.buffer).toEqual(Buffer.from('xlsx-bytes'));
    });

    it('derives default attendance filename when date range is missing or invalid', async () => {
      const queueMock = {
        getJob: vi.fn().mockResolvedValue({
          id: 'att-2',
          data: {
            type: 'ATTENDANCE_SUMMARY',
            params: { from: '2026-11-01\r\nX-Injected: 1', to: '2026-11-30' },
            requestedBy: 'owner-1',
          },
          getState: vi.fn().mockResolvedValue('completed'),
          returnvalue: { downloadUrl: 'local-report:att-2.xlsx' },
        }),
      } as unknown as Queue;

      const service = new JobsService(queueMock, undefined, createLocalStorageMock());
      const res = await service.getLocalReportDownload('att-2', adminUser);

      expect(res.filename).toBe('attendance-report.xlsx');
    });

    it('derives router-inventory-report.xlsx for ROUTER_INVENTORY_REPORT', async () => {
      const queueMock = {
        getJob: vi.fn().mockResolvedValue({
          id: 'rtr-1',
          data: {
            type: 'ROUTER_INVENTORY_REPORT',
            params: { warehouseId: 'wh-1' },
            requestedBy: 'owner-1',
          },
          getState: vi.fn().mockResolvedValue('completed'),
          returnvalue: { downloadUrl: 'local-report:rtr-1.xlsx' },
        }),
      } as unknown as Queue;

      const service = new JobsService(queueMock, undefined, createLocalStorageMock());
      const res = await service.getLocalReportDownload('rtr-1', adminUser);

      expect(res.filename).toBe('router-inventory-report.xlsx');
    });

    it('falls back to report.xlsx for unknown job types', async () => {
      const queueMock = {
        getJob: vi.fn().mockResolvedValue({
          id: 'unk-1',
          data: {
            type: 'OTHER_REPORT',
            requestedBy: 'owner-1',
          },
          getState: vi.fn().mockResolvedValue('completed'),
          returnvalue: { downloadUrl: 'local-report:unk-1.xlsx' },
        }),
      } as unknown as Queue;

      const service = new JobsService(queueMock, undefined, createLocalStorageMock());
      const res = await service.getLocalReportDownload('unk-1', adminUser);

      expect(res.filename).toBe('report.xlsx');
    });

    it('throws NotFoundException for non-owner or incomplete local report jobs', async () => {
      const queueMock = {
        getJob: vi.fn().mockResolvedValue({
          id: 'att-3',
          data: { type: 'ATTENDANCE_SUMMARY', requestedBy: 'owner-1' },
          getState: vi.fn().mockResolvedValue('active'),
          returnvalue: { downloadUrl: 'local-report:att-3.xlsx' },
        }),
      } as unknown as Queue;

      const service = new JobsService(queueMock, undefined, createLocalStorageMock());
      await expect(service.getLocalReportDownload('att-3', otherUser)).rejects.toThrow(
        NotFoundException,
      );
      await expect(service.getLocalReportDownload('att-3', adminUser)).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
