import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { IpController } from './ip.controller.js';
import { IpService } from './ip.service.js';
import { IpImportWorker } from './ip-import.worker.js';
import { JobsModule } from '../../jobs/jobs.module.js';
import { workerProviders } from '../../jobs/worker-providers.js';

@Module({
  imports: [
    BullModule.registerQueue({
      name: 'ip-imports',
    }),
    JobsModule,
  ],
  controllers: [IpController],
  providers: [IpService, ...workerProviders(IpImportWorker)],
  exports: [IpService],
})
export class IpModule {}
