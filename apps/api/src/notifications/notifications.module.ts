import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ConfigService } from '@nestjs/config';
import { AttendanceModule } from '../attendance/attendance.module.js';
import { workerProviders } from '../jobs/worker-providers.js';
import { NotificationsController } from './notifications.controller.js';
import { NotificationsService, notificationJobRetentionOptions } from './notifications.service.js';
import { NotificationsWorker } from './notifications.worker.js';
import {
  FcmPushProvider,
  NoopPushProvider,
  PUSH_PROVIDER,
  createFirebaseMessagingFromConfig,
  type PushProvider,
} from './push-provider.js';

@Module({
  imports: [
    AttendanceModule,
    BullModule.registerQueue({
      name: 'notifications',
      defaultJobOptions: notificationJobRetentionOptions,
    }),
  ],
  controllers: [NotificationsController],
  providers: [
    NotificationsService,
    {
      provide: PUSH_PROVIDER,
      inject: [ConfigService],
      useFactory: (configService: ConfigService): PushProvider => {
        if (configService.get<string>('PUSH_PROVIDER') === 'fcm') {
          return new FcmPushProvider(createFirebaseMessagingFromConfig(configService));
        }
        return new NoopPushProvider();
      },
    },
    ...workerProviders(NotificationsWorker),
  ],
  exports: [NotificationsService],
})
export class NotificationsModule {}
