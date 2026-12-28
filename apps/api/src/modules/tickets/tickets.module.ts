import { Module, forwardRef } from '@nestjs/common';
import { NotificationsModule } from '../../notifications/notifications.module.js';
import { UsersModule } from '../../users/users.module.js';
import { StorageModule } from '../../storage/storage.module.js';
import { CustomersModule } from '../customers/customers.module.js';
import { DispatchModule } from '../dispatch/dispatch.module.js';
import { IpModule } from '../ip-management/ip.module.js';
import { RoutersModule } from '../routers/routers.module.js';
import { TicketsController } from './tickets.controller.js';
import { TicketsService } from './tickets.service.js';

@Module({
  imports: [
    NotificationsModule,
    CustomersModule,
    UsersModule,
    StorageModule,
    IpModule,
    RoutersModule,
    forwardRef(() => DispatchModule),
  ],
  controllers: [TicketsController],
  providers: [TicketsService],
  exports: [TicketsService],
})
export class TicketsModule {}
