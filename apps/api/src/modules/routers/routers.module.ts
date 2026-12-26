import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { InventoryModule } from '../inventory/inventory.module.js';
import { CustomersModule } from '../customers/customers.module.js';
import { UsersModule } from '../../users/users.module.js';
import { RoutersController } from './routers.controller.js';
import { RoutersService } from './routers.service.js';
import { RouterInventoryReportService } from './router-inventory-report.service.js';

@Module({
  imports: [
    BullModule.registerQueue({
      name: 'reports',
    }),
    InventoryModule,
    CustomersModule,
    UsersModule,
  ],
  controllers: [RoutersController],
  providers: [RoutersService, RouterInventoryReportService],
  exports: [RoutersService, RouterInventoryReportService],
})
export class RoutersModule {}
