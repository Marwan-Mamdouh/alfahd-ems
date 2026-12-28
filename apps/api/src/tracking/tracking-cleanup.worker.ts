import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, OnApplicationShutdown, OnModuleInit, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Job, Queue } from 'bullmq';
import { closeWorkerSafely } from '../jobs/worker-providers.js';
import { TrackingService, type PruneRoutesResult } from './tracking.service.js';

export const TRACKING_CLEANUP_QUEUE_NAME = 'tracking-cleanup';
export const TRACKING_CLEANUP_SCHEDULER_ID = 'tracking-routes-retention-daily';
export const TRACKING_CLEANUP_JOB_NAME = 'prune-expired-ticket-routes';
export const TRACKING_CLEANUP_CRON_PATTERN = '0 3 * * *';
const DEFAULT_TIMEZONE = 'Africa/Cairo';

@Injectable()
export class TrackingCleanupScheduler implements OnModuleInit {
  private readonly timezone: string;

  constructor(
    @InjectQueue(TRACKING_CLEANUP_QUEUE_NAME)
    private readonly cleanupQueue: Queue,
    @Optional() private readonly configService?: ConfigService,
  ) {
    this.timezone = this.configService?.get<string>('APP_TIMEZONE') ?? DEFAULT_TIMEZONE;
  }

  async onModuleInit(): Promise<void> {
    await this.registerSchedule();
  }

  async registerSchedule(): Promise<void> {
    await this.cleanupQueue.upsertJobScheduler(
      TRACKING_CLEANUP_SCHEDULER_ID,
      {
        pattern: TRACKING_CLEANUP_CRON_PATTERN,
        tz: this.timezone,
      },
      {
        name: TRACKING_CLEANUP_JOB_NAME,
        data: {},
      },
    );
  }
}

@Processor(TRACKING_CLEANUP_QUEUE_NAME)
@Injectable()
export class TrackingCleanupWorker extends WorkerHost implements OnApplicationShutdown {
  constructor(private readonly trackingService: TrackingService) {
    super();
  }

  async onApplicationShutdown(): Promise<void> {
    await closeWorkerSafely(this);
  }

  async process(_job: Job): Promise<PruneRoutesResult> {
    return this.trackingService.pruneExpiredRoutes();
  }
}
