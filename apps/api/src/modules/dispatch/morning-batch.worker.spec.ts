import { describe, it, expect, vi, beforeEach } from 'vitest';
import { UnrecoverableError, type Job } from 'bullmq';
import { MorningBatchWorker, type MorningBatchJobData } from './morning-batch.worker.js';
import { MORNING_BATCH_JOB_NAME, type DispatchService } from './dispatch.service.js';

describe('MorningBatchWorker', () => {
  let dispatchService: { runMorningBatch: ReturnType<typeof vi.fn> };
  let worker: MorningBatchWorker;

  beforeEach(() => {
    dispatchService = {
      runMorningBatch: vi.fn().mockResolvedValue({
        id: 'batch-1',
        suggestions: [],
        unplacedTicketIds: [],
      }),
    };
    worker = new MorningBatchWorker(dispatchService as unknown as DispatchService);
  });

  it('delegates run-morning-batch job with triggeredBy to DispatchService.runMorningBatch', async () => {
    const job = {
      id: 'job-1',
      name: MORNING_BATCH_JOB_NAME,
      data: { triggeredBy: 'user-1' },
    } as unknown as Job<MorningBatchJobData>;

    await worker.process(job);

    expect(dispatchService.runMorningBatch).toHaveBeenCalledWith('user-1');
  });

  it('defaults missing job.data or omitted triggeredBy to null for scheduled cron runs', async () => {
    const missingDataJob = {
      id: 'job-2',
      name: MORNING_BATCH_JOB_NAME,
    } as unknown as Job<MorningBatchJobData>;

    await worker.process(missingDataJob);

    const omittedTriggerJob = {
      id: 'job-3',
      name: MORNING_BATCH_JOB_NAME,
      data: {},
    } as unknown as Job<MorningBatchJobData>;

    await worker.process(omittedTriggerJob);

    expect(dispatchService.runMorningBatch).toHaveBeenNthCalledWith(1, null);
    expect(dispatchService.runMorningBatch).toHaveBeenNthCalledWith(2, null);
  });

  it('throws UnrecoverableError for unsupported job names without calling runMorningBatch', async () => {
    const job = {
      id: 'job-4',
      name: 'unsupported-job',
      data: { triggeredBy: 'user-1' },
    } as unknown as Job<MorningBatchJobData>;

    await expect(worker.process(job)).rejects.toThrow(UnrecoverableError);
    await expect(worker.process(job)).rejects.toThrow(
      'Unsupported morning batch job name: unsupported-job',
    );
    expect(dispatchService.runMorningBatch).not.toHaveBeenCalled();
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
