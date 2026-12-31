import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, Logger, OnApplicationShutdown, OnModuleInit } from '@nestjs/common';
import { Job, UnrecoverableError } from 'bullmq';
import { closeWorkerSafely } from '../../jobs/worker-providers.js';
import {
  DispatchService,
  MORNING_BATCH_JOB_NAME,
  MORNING_BATCH_QUEUE_NAME,
} from './dispatch.service.js';

export interface MorningBatchJobData {
  triggeredBy?: string | null;
}

@Injectable()
export class MorningBatchScheduler implements OnModuleInit {
  constructor(private readonly dispatchService: DispatchService) {}

  async onModuleInit(): Promise<void> {
    await this.registerSchedule();
  }

  async registerSchedule(): Promise<void> {
    const settings = await this.dispatchService.getMorningBatchSettings();
    await this.dispatchService.syncMorningBatchScheduler(settings);
  }
}

@Processor(MORNING_BATCH_QUEUE_NAME)
@Injectable()
export class MorningBatchWorker extends WorkerHost implements OnApplicationShutdown {
  private readonly logger = new Logger(MorningBatchWorker.name);

  constructor(private readonly dispatchService: DispatchService) {
    super();
  }

  async onApplicationShutdown(): Promise<void> {
    await closeWorkerSafely(this);
  }

  async process(job: Job<MorningBatchJobData>): Promise<void> {
    if (job.name !== MORNING_BATCH_JOB_NAME) {
      throw new UnrecoverableError(`Unsupported morning batch job name: ${String(job.name)}`);
    }

    this.logger.log(`Starting morning batch job ${job.id}`);
    const batch = await this.dispatchService.runMorningBatch(job.data?.triggeredBy ?? null);
    this.logger.log(
      `Finished morning batch job ${job.id}: batch=${batch.id}, suggestions=${batch.suggestions?.length ?? 0}, unplaced=${batch.unplacedTicketIds.length}`,
    );
  }
}
