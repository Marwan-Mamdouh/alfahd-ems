import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { workerProviders } from '../../jobs/worker-providers.js';
import { DispatchController } from './dispatch.controller.js';
import { DispatchService, MORNING_BATCH_QUEUE_NAME } from './dispatch.service.js';
import { MorningBatchWorker } from './morning-batch.worker.js';

@Module({
  imports: [BullModule.registerQueue({ name: MORNING_BATCH_QUEUE_NAME })],
  controllers: [DispatchController],
  providers: [DispatchService, ...workerProviders(MorningBatchWorker)],
  exports: [DispatchService],
})
export class DispatchModule {}
