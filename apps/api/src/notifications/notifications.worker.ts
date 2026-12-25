import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, OnApplicationShutdown } from '@nestjs/common';
import { Job, UnrecoverableError } from 'bullmq';
import type { SendPushJobPayload } from '@alfahd/types';
import { closeWorkerSafely } from '../jobs/worker-providers.js';
import { NotificationsService } from './notifications.service.js';
import type { PushDeliverySummary } from './push-provider.js';

@Processor('notifications')
@Injectable()
export class NotificationsWorker extends WorkerHost implements OnApplicationShutdown {
  constructor(private readonly notificationsService: NotificationsService) {
    super();
  }

  async onApplicationShutdown(): Promise<void> {
    await closeWorkerSafely(this);
  }

  async process(job: Job<SendPushJobPayload>): Promise<PushDeliverySummary> {
    const data = job?.data;
    if (!data || typeof data.recipientUserId !== 'string' || !data.recipientUserId.trim()) {
      throw new UnrecoverableError('Invalid push notification job payload');
    }

    return this.notificationsService.deliverPush(data);
  }
}
