import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { AttendanceModule } from '../attendance/attendance.module.js';
import { RoutersModule } from '../modules/routers/routers.module.js';
import { JobsController } from './jobs.controller.js';
import { JobsService } from './jobs.service.js';
import { ReportsWorker } from './reports.worker.js';
import { reportRetentionOptions } from './report-retention.js';
import { workerProviders } from './worker-providers.js';

@Module({
  imports: [
    AttendanceModule,
    RoutersModule,
    BullModule.registerQueue({
      name: 'reports',
      defaultJobOptions: reportRetentionOptions,
    }),
    BullModule.registerQueue({
      name: 'ip-imports',
    }),
  ],
  controllers: [JobsController],
  providers: [JobsService, ...workerProviders(ReportsWorker)],
  exports: [JobsService, BullModule],
})
export class JobsModule {}
