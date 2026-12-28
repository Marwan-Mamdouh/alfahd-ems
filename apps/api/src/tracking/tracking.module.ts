import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { AttendanceModule } from '../attendance/attendance.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { workerProviders } from '../jobs/worker-providers.js';
import {
  TRACKING_CLEANUP_QUEUE_NAME,
  TrackingCleanupScheduler,
  TrackingCleanupWorker,
} from './tracking-cleanup.worker.js';
import { TrackingController } from './tracking.controller.js';
import { TrackingGateway } from './tracking.gateway.js';
import { TrackingService } from './tracking.service.js';

@Module({
  imports: [
    AuthModule,
    AttendanceModule,
    BullModule.registerQueue({ name: TRACKING_CLEANUP_QUEUE_NAME }),
  ],
  controllers: [TrackingController],
  providers: [
    TrackingService,
    TrackingGateway,
    ...workerProviders(TrackingCleanupWorker, TrackingCleanupScheduler),
  ],
  exports: [TrackingService],
})
export class TrackingModule {}
