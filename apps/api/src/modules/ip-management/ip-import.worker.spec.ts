import { describe, it, expect, vi, beforeEach } from 'vitest';
import { UnrecoverableError, type Job } from 'bullmq';
import { IpImportWorker, type IpImportJobData } from './ip-import.worker.js';
import type { IpService } from './ip.service.js';

describe('IpImportWorker', () => {
  let ipService: { processImportJob: ReturnType<typeof vi.fn> };
  let worker: IpImportWorker;

  beforeEach(() => {
    ipService = {
      processImportJob: vi.fn().mockResolvedValue({
        total: 1,
        inserted: 1,
        skipped: 0,
        errors: [],
      }),
    };
    worker = new IpImportWorker(ipService as unknown as IpService);
  });

  it('delegates IP_CSV_IMPORT jobs to IpService.processImportJob', async () => {
    const job = {
      id: 'job-1',
      data: {
        type: 'IP_CSV_IMPORT',
        csvContent: 'address\n10.0.0.1',
        requestedBy: 'user-1',
      },
    } as unknown as Job<IpImportJobData>;

    const result = await worker.process(job);

    expect(ipService.processImportJob).toHaveBeenCalledWith('address\n10.0.0.1', 'user-1', 'job-1');
    expect(result).toEqual({ total: 1, inserted: 1, skipped: 0, errors: [] });
  });

  it('throws UnrecoverableError for unsupported import job types', async () => {
    const job = {
      id: 'job-2',
      data: { type: 'ATTENDANCE_SUMMARY' },
    } as unknown as Job<IpImportJobData>;

    await expect(worker.process(job)).rejects.toThrow(UnrecoverableError);
    await expect(worker.process(job)).rejects.toThrow(
      'Unsupported import job type: ATTENDANCE_SUMMARY',
    );
    expect(ipService.processImportJob).not.toHaveBeenCalled();
  });

  it('throws UnrecoverableError when job.data is undefined', async () => {
    const job = { id: 'job-3' } as unknown as Job<IpImportJobData>;

    await expect(worker.process(job)).rejects.toThrow(UnrecoverableError);
    await expect(worker.process(job)).rejects.toThrow('Unsupported import job type: undefined');
    expect(ipService.processImportJob).not.toHaveBeenCalled();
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
