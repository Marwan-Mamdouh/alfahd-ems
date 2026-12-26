import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { BullModule } from '@nestjs/bullmq';
import { LoggerModule } from 'nestjs-pino';
import { createPinoConfig } from './common/logger/logger.config.js';
import { envSchema } from './config/env.validation.js';
import { RedisModule, buildRedisConnectionOptions } from './redis/redis.module.js';
import { AuthModule } from './auth/auth.module.js';
import { DatabaseModule } from './database/database.module.js';
import { EmailModule } from './email/email.module.js';
import { UsersModule } from './users/users.module.js';
import { StorageModule } from './storage/storage.module.js';
import { JobsModule } from './jobs/jobs.module.js';
import { isWorkerRegistrationEnabled } from './jobs/worker-providers.js';
import { EmployeesModule } from './employees/employees.module.js';
import { AttendanceModule } from './attendance/attendance.module.js';
import { ProductsModule } from './modules/products/products.module.js';
import { WarehousesModule } from './modules/warehouses/warehouses.module.js';
import { InventoryModule } from './modules/inventory/inventory.module.js';
import { RoutersModule } from './modules/routers/routers.module.js';
import { IpModule } from './modules/ip-management/ip.module.js';
import { DispatchModule } from './modules/dispatch/dispatch.module.js';
import { CustomersModule } from './modules/customers/customers.module.js';
import { TicketsModule } from './modules/tickets/tickets.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { TrackingModule } from './tracking/tracking.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: (config) => envSchema.parse(config),
    }),
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) =>
        createPinoConfig({
          NODE_ENV: configService.get<string>('NODE_ENV'),
        }),
    }),
    DatabaseModule,
    ProductsModule,
    WarehousesModule,
    InventoryModule,
    RoutersModule,
    IpModule,
    DispatchModule,
    CustomersModule,
    TicketsModule,
    EmailModule,
    RedisModule,
    StorageModule,
    AuthModule,
    UsersModule,
    EmployeesModule,
    AttendanceModule,
    NotificationsModule,
    TrackingModule,
    JobsModule,
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        connection: buildRedisConnectionOptions(configService),
        extraOptions: {
          manualRegistration: !isWorkerRegistrationEnabled(),
        },
      }),
    }),
  ],
  controllers: [],
  providers: [],
})
export class AppModule {}
