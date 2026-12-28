import { describe, it, expect, vi } from 'vitest';
import type { ConfigService } from '@nestjs/config';
import type { Job, Queue } from 'bullmq';
import {
  TRACKING_CLEANUP_CRON_PATTERN,
  TRACKING_CLEANUP_JOB_NAME,
  TRACKING_CLEANUP_SCHEDULER_ID,
  TrackingCleanupScheduler,
  TrackingCleanupWorker,
} from './tracking-cleanup.worker.js';
import type { TrackingService } from './tracking.service.js';

describe('TrackingCleanupScheduler', () => {
  it('registers daily upsertJobScheduler on tracking-cleanup queue with configured timezone', async () => {
    const upsertJobScheduler = vi.fn().mockResolvedValue({});
    const queue = { upsertJobScheduler } as unknown as Queue;
    const configService = {
      get: vi.fn((key: string) => (key === 'APP_TIMEZONE' ? 'Africa/Cairo' : undefined)),
    } as unknown as ConfigService;

    const scheduler = new TrackingCleanupScheduler(queue, configService);
    await scheduler.registerSchedule();

    expect(upsertJobScheduler).toHaveBeenCalledWith(
      TRACKING_CLEANUP_SCHEDULER_ID,
      {
        pattern: TRACKING_CLEANUP_CRON_PATTERN,
        tz: 'Africa/Cairo',
      },
      {
        name: TRACKING_CLEANUP_JOB_NAME,
        data: {},
      },
    );
  });
});

describe('TrackingCleanupWorker', () => {
  it('delegates job processing to trackingService.pruneExpiredRoutes()', async () => {
    const pruneExpiredRoutes = vi.fn().mockResolvedValue({ deletedCount: 4, batches: 1 });
    const trackingService = { pruneExpiredRoutes } as unknown as TrackingService;

    const worker = new TrackingCleanupWorker(trackingService);
    const result = await worker.process({} as Job);

    expect(pruneExpiredRoutes).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ deletedCount: 4, batches: 1 });
  });

  it('closes safely when underlying worker was never initialized', async () => {
    const trackingService = {
      pruneExpiredRoutes: vi.fn(),
    } as unknown as TrackingService;

    const worker = new TrackingCleanupWorker(trackingService);
    await expect(worker.onApplicationShutdown()).resolves.toBeUndefined();
  });
});
