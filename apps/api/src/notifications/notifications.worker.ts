import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, OnApplicationShutdown } from '@nestjs/common';
import { Job } from 'bullmq';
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
    return this.notificationsService.deliverPush(job?.data);
  }
}
