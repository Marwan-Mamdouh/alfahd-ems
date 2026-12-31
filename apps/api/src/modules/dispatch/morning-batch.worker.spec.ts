import { describe, it, expect, vi, beforeEach } from 'vitest';
import { UnrecoverableError, type Job } from 'bullmq';
import {
  MorningBatchScheduler,
  MorningBatchWorker,
  type MorningBatchJobData,
} from './morning-batch.worker.js';
import { MORNING_BATCH_JOB_NAME, type DispatchService } from './dispatch.service.js';

describe('MorningBatchScheduler', () => {
  it('registers the persisted morning batch schedule on module init when enabled', async () => {
    const settings = {
      enabled: true,
      cronTime: '08:00',
      weekdays: [0, 1, 2, 3, 4],
      dailyCap: 8,
      loadPenaltyKm: 3,
    };
    const dispatchService = {
      getMorningBatchSettings: vi.fn().mockResolvedValue(settings),
      syncMorningBatchScheduler: vi.fn().mockResolvedValue(undefined),
    };
    const scheduler = new MorningBatchScheduler(dispatchService as unknown as DispatchService);

    await scheduler.onModuleInit();

    expect(dispatchService.getMorningBatchSettings).toHaveBeenCalledTimes(1);
    expect(dispatchService.syncMorningBatchScheduler).toHaveBeenCalledWith(settings);
  });

  it('syncs disabled settings on module init so stale schedulers are removed', async () => {
    const settings = {
      enabled: false,
      cronTime: '08:00',
      weekdays: [0, 1, 2, 3, 4],
      dailyCap: 8,
      loadPenaltyKm: 3,
    };
    const dispatchService = {
      getMorningBatchSettings: vi.fn().mockResolvedValue(settings),
      syncMorningBatchScheduler: vi.fn().mockResolvedValue(undefined),
    };
    const scheduler = new MorningBatchScheduler(dispatchService as unknown as DispatchService);

    await scheduler.onModuleInit();

    expect(dispatchService.getMorningBatchSettings).toHaveBeenCalledTimes(1);
    expect(dispatchService.syncMorningBatchScheduler).toHaveBeenCalledWith(settings);
  });
});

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
