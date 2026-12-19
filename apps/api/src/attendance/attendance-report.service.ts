import ExcelJS from 'exceljs';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { and, asc, eq, gte, lte } from 'drizzle-orm';
import { DRIZZLE, type Db } from '../database/database.module.js';
import { attendanceRecords, users } from '../database/schema/index.js';
import type { StorageService } from '../storage/storage.interface.js';
import { REPORT_STORAGE } from '../storage/local-report-storage.service.js';
import { calculateHoursWorked } from '../common/utils/attendance.utils.js';
import { formatLocalTimestamp } from '../common/services/clock.service.js';
import { sanitizeSpreadsheetCell } from '../common/utils/spreadsheet.utils.js';
import type { AttendanceReportParams, ReportGenerationResult } from '../jobs/report-job.types.js';

@Injectable()
export class AttendanceReportService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    @Inject(REPORT_STORAGE) private readonly storageService: StorageService,
    @Optional() private readonly configService?: ConfigService,
  ) {}

  async generateSummaryReport(
    params: AttendanceReportParams = {},
  ): Promise<ReportGenerationResult> {
    const { from, to, department, employee_id } = params;

    const conditions = [];
    if (from) conditions.push(gte(attendanceRecords.workDate, from));
    if (to) conditions.push(lte(attendanceRecords.workDate, to));
    if (employee_id) conditions.push(eq(attendanceRecords.userId, employee_id));
    if (department) conditions.push(eq(users.department, department));

    const rows = await this.db
      .select({
        record: attendanceRecords,
        user: users,
      })
      .from(attendanceRecords)
      .innerJoin(users, eq(attendanceRecords.userId, users.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(asc(attendanceRecords.workDate), asc(users.name), asc(attendanceRecords.checkInAt));

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'AlFahd EMS';
    workbook.created = new Date();

    const worksheet = workbook.addWorksheet('Attendance Report', {
      views: [{ rightToLeft: false }],
    });

    worksheet.columns = [
      { header: 'Employee Name', key: 'name', width: 25 },
      { header: 'Email', key: 'email', width: 30 },
      { header: 'Department', key: 'department', width: 20 },
      { header: 'Work Date', key: 'workDate', width: 15 },
      { header: 'Check-in Time', key: 'checkInAt', width: 22 },
      { header: 'Check-out Time', key: 'checkOutAt', width: 22 },
      { header: 'Hours Worked', key: 'hoursWorked', width: 15 },
      { header: 'Status', key: 'status', width: 15 },
      { header: 'Distance (m)', key: 'distance', width: 15 },
      { header: 'Override Notes', key: 'overrideReason', width: 35 },
    ];

    const headerRow = worksheet.getRow(1);
    headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    headerRow.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF1F497D' },
    };
    headerRow.alignment = { vertical: 'middle', horizontal: 'center' };

    const timezone = this.configService?.get<string>('APP_TIMEZONE') ?? 'Africa/Cairo';

    for (const item of rows) {
      const hours = calculateHoursWorked(item.record.checkInAt, item.record.checkOutAt);
      const hoursWorked = hours === null ? '-' : hours.toFixed(2);

      worksheet.addRow({
        name: sanitizeSpreadsheetCell(item.user.name),
        email: sanitizeSpreadsheetCell(item.user.email),
        department: item.user.department ? sanitizeSpreadsheetCell(item.user.department) : '-',
        workDate: item.record.workDate,
        checkInAt: formatLocalTimestamp(item.record.checkInAt, timezone),
        checkOutAt: item.record.checkOutAt
          ? formatLocalTimestamp(item.record.checkOutAt, timezone)
          : '-',
        hoursWorked,
        status: item.record.status,
        distance: item.record.checkInDistanceM,
        overrideReason: item.record.overrideReason
          ? sanitizeSpreadsheetCell(item.record.overrideReason)
          : '-',
      });
    }

    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());

    const uploadResult = await this.storageService.uploadFile(
      buffer,
      'reports',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );

    return {
      downloadUrl: uploadResult.url,
      totalRows: rows.length,
      completedAt: new Date().toISOString(),
    };
  }
}
