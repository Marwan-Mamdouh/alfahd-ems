import { Module } from '@nestjs/common';
import { PassportModule } from '@nestjs/passport';
import { BullModule } from '@nestjs/bullmq';
import { AuthModule } from '../auth/auth.module.js';
import { AttendanceController } from './attendance.controller.js';
import { AttendanceService } from './attendance.service.js';
import { AttendanceReportService } from './attendance-report.service.js';
import { ClockService } from '../common/services/clock.service.js';

@Module({
  imports: [
    AuthModule,
    PassportModule.register({ defaultStrategy: 'jwt' }),
    BullModule.registerQueue({
      name: 'reports',
    }),
  ],
  controllers: [AttendanceController],
  providers: [AttendanceService, AttendanceReportService, ClockService],
  exports: [AttendanceService, AttendanceReportService, ClockService],
})
export class AttendanceModule {}
