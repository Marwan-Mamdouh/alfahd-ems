import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { DispatchController } from './dispatch.controller.js';
import { DispatchService, MORNING_BATCH_QUEUE_NAME } from './dispatch.service.js';

@Module({
  imports: [BullModule.registerQueue({ name: MORNING_BATCH_QUEUE_NAME })],
  controllers: [DispatchController],
  providers: [DispatchService],
  exports: [DispatchService],
})
export class DispatchModule {}
