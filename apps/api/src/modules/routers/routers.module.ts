import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { InventoryModule } from '../inventory/inventory.module.js';
import { UsersModule } from '../../users/users.module.js';
import { RoutersController } from './routers.controller.js';
import { RoutersService } from './routers.service.js';

@Module({
  imports: [
    BullModule.registerQueue({
      name: 'reports',
    }),
    InventoryModule,
    UsersModule,
  ],
  controllers: [RoutersController],
  providers: [RoutersService],
  exports: [RoutersService],
})
export class RoutersModule {}
