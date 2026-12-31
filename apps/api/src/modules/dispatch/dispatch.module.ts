import { Module, forwardRef } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { AttendanceModule } from '../../attendance/attendance.module.js';
import { ClockService } from '../../common/services/clock.service.js';
import { workerProviders } from '../../jobs/worker-providers.js';
import { NotificationsModule } from '../../notifications/notifications.module.js';
import { TicketsModule } from '../tickets/tickets.module.js';
import { DispatchController } from './dispatch.controller.js';
import { DispatchService, MORNING_BATCH_QUEUE_NAME } from './dispatch.service.js';
import { MorningBatchScheduler, MorningBatchWorker } from './morning-batch.worker.js';

@Module({
  imports: [
    BullModule.registerQueue({ name: MORNING_BATCH_QUEUE_NAME }),
    forwardRef(() => TicketsModule),
    NotificationsModule,
    AttendanceModule,
  ],
  controllers: [DispatchController],
  providers: [
    DispatchService,
    ClockService,
    ...workerProviders(MorningBatchWorker, MorningBatchScheduler),
  ],
  exports: [DispatchService],
})
export class DispatchModule {}
