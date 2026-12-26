import { describe, it, expect, vi, beforeEach } from 'vitest';
import { UnrecoverableError, type Job } from 'bullmq';
import type { SendPushJobPayload } from '@alfahd/types';
import { workerProviders } from '../jobs/worker-providers.js';
import type { NotificationsService } from './notifications.service.js';
import { NotificationsWorker } from './notifications.worker.js';

describe('NotificationsWorker', () => {
  let notificationsService: { deliverPush: ReturnType<typeof vi.fn> };
  let worker: NotificationsWorker;

  beforeEach(() => {
    notificationsService = {
      deliverPush: vi.fn().mockResolvedValue({
        tokenCount: 2,
        batchCount: 1,
        successCount: 2,
        failureCount: 0,
        deactivatedCount: 0,
      }),
    };
    worker = new NotificationsWorker(notificationsService as unknown as NotificationsService);
  });

  it('delegates notification jobs to NotificationsService.deliverPush', async () => {
    const payload: SendPushJobPayload = {
      type: 'URGENT_ASSIGNED',
      recipientUserId: 'user-1',
      title: 'Urgent Ticket',
      body: 'Check customer router',
      data: {
        type: 'URGENT_ASSIGNED',
        ticketId: 'ticket-1',
        ticketNumber: 'T-001',
        priority: 'URGENT',
        deepLink: 'alfahd://tickets/ticket-1',
      },
    };
    const job = { id: 'job-1', data: payload } as unknown as Job<SendPushJobPayload>;

    const result = await worker.process(job);

    expect(notificationsService.deliverPush).toHaveBeenCalledWith(payload);
    expect(result).toEqual({
      tokenCount: 2,
      batchCount: 1,
      successCount: 2,
      failureCount: 0,
      deactivatedCount: 0,
    });
  });

  it('propagates UnrecoverableError when job.data is missing or invalid', async () => {
    notificationsService.deliverPush.mockRejectedValueOnce(
      new UnrecoverableError('Invalid push notification job payload'),
    );
    const job = { id: 'job-2' } as unknown as Job<SendPushJobPayload>;

    await expect(worker.process(job)).rejects.toThrow(UnrecoverableError);
    expect(notificationsService.deliverPush).toHaveBeenCalledWith(undefined);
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

  it('gates worker registration in test environment via workerProviders', () => {
    const previousNodeEnv = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'test';
      expect(workerProviders(NotificationsWorker)).toEqual([]);

      process.env.NODE_ENV = 'production';
      expect(workerProviders(NotificationsWorker)).toEqual([NotificationsWorker]);
    } finally {
      process.env.NODE_ENV = previousNodeEnv;
    }
  });
});
