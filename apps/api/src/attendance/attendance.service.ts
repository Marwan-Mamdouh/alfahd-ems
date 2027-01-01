import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { randomUUID } from 'node:crypto';
import { and, desc, eq, gte, isNull, lte, sql } from 'drizzle-orm';
import type {
  AttendanceListResponseDto,
  AttendanceRecordDto,
  AttendanceStatus,
} from '@alfahd/types';
import { DRIZZLE, type Db } from '../database/database.module.js';
import { isEligibleTechnician } from '../users/user-eligibility.js';
import {
  attendanceRecords,
  users,
  warehouses,
  type AttendanceRecord,
} from '../database/schema/index.js';
import { haversineDistanceMeters } from '../common/utils/geo.utils.js';
import { calculateHoursWorked } from '../common/utils/attendance.utils.js';
import { ClockService, getLocalWorkDate, isAfterCutoff } from '../common/services/clock.service.js';
import type { OverrideAttendanceRequestDto } from './dto/override-attendance.dto.js';
import type { AttendanceQueryRequestDto } from './dto/attendance-query.dto.js';
import type { AttendanceListRequestDto } from './dto/attendance-list.dto.js';
import type {
  AttendanceMeRecordResponseDto,
  AttendanceMeRequestDto,
  AttendanceMeResponseDto,
} from './dto/attendance-me.dto.js';
import { reportRetentionOptions } from '../jobs/report-retention.js';
import { parseValidDate } from '../common/utils/date.utils.js';

function isAttendanceWorkDateConflict(error: unknown): boolean {
  const wrapped = error as {
    code?: string;
    constraint?: string;
    cause?: { code?: string; constraint?: string };
  };
  const pgError = wrapped.cause ?? wrapped;
  return (
    pgError?.code === '23505' ||
    pgError?.constraint === 'attendance_records_user_id_work_date_unique'
  );
}

@Injectable()
export class AttendanceService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    private readonly configService: ConfigService,
    private readonly clockService: ClockService,
    @InjectQueue('reports') private readonly reportsQueue: Queue,
  ) {}

  private getTimezone(): string {
    return this.configService.get<string>('APP_TIMEZONE') ?? 'Africa/Cairo';
  }

  async list(query: AttendanceListRequestDto): Promise<AttendanceListResponseDto> {
    if (query.from && query.to && query.from > query.to) {
      throw new BadRequestException('"from" date must not be later than "to" date');
    }

    return this.db.transaction(
      async (tx) => {
        if (query.employee_id) {
          const employee = await tx
            .select({ id: users.id })
            .from(users)
            .where(eq(users.id, query.employee_id))
            .limit(1);
          if (!employee.length) throw new NotFoundException('Employee not found');
        }
        const base = and(
          query.from ? gte(attendanceRecords.workDate, query.from) : undefined,
          query.to ? lte(attendanceRecords.workDate, query.to) : undefined,
          query.employee_id ? eq(attendanceRecords.userId, query.employee_id) : undefined,
          query.department ? eq(users.department, query.department) : undefined,
        );
        const [counts] = await tx
          .select({
            total: sql<number>`count(*)::int`,
            onTime: sql<number>`count(*) filter (where ${attendanceRecords.status} = 'ON_TIME')::int`,
            late: sql<number>`count(*) filter (where ${attendanceRecords.status} = 'LATE')::int`,
          })
          .from(attendanceRecords)
          .innerJoin(users, eq(attendanceRecords.userId, users.id))
          .where(base);
        const rows = await tx
          .select({
            record: attendanceRecords,
            employeeName: users.name,
            department: users.department,
          })
          .from(attendanceRecords)
          .innerJoin(users, eq(attendanceRecords.userId, users.id))
          .where(and(base, query.status ? eq(attendanceRecords.status, query.status) : undefined))
          .orderBy(desc(attendanceRecords.workDate), desc(attendanceRecords.id))
          .limit(query.pageSize)
          .offset((query.page - 1) * query.pageSize);
        return {
          items: rows.map(({ record, employeeName, department }) => ({
            id: record.id,
            userId: record.userId,
            employeeName,
            department,
            workDate: record.workDate,
            checkInAt: record.checkInAt.toISOString(),
            checkOutAt: record.checkOutAt?.toISOString() ?? null,
            checkInDistanceM: record.checkInDistanceM,
            hoursWorked: calculateHoursWorked(record.checkInAt, record.checkOutAt),
            status: record.status,
            overrideReason: record.overrideReason,
            overriddenBy: record.overriddenBy,
            overriddenAt: record.overriddenAt?.toISOString() ?? null,
          })),
          page: query.page,
          pageSize: query.pageSize,
          filteredTotal:
            query.status === 'ON_TIME'
              ? counts.onTime
              : query.status === 'LATE'
                ? counts.late
                : counts.total,
          totals: counts,
        };
      },
      { isolationLevel: 'repeatable read', accessMode: 'read only' },
    );
  }

  private toMeRecordDto(record: AttendanceRecord): AttendanceMeRecordResponseDto {
    return {
      id: record.id,
      workDate: record.workDate,
      checkInAt: record.checkInAt.toISOString(),
      checkOutAt: record.checkOutAt?.toISOString() ?? null,
      checkInDistanceM: record.checkInDistanceM,
      hoursWorked: calculateHoursWorked(record.checkInAt, record.checkOutAt),
      status: record.status as AttendanceStatus,
      overrideReason: record.overrideReason,
      overriddenBy: record.overriddenBy,
      overriddenAt: record.overriddenAt?.toISOString() ?? null,
    };
  }

  async getMe(userId: string, query: AttendanceMeRequestDto): Promise<AttendanceMeResponseDto> {
    const todayWorkDate = getLocalWorkDate(this.clockService.now(), this.getTimezone());

    return this.db.transaction(
      async (tx) => {
        const [userRow] = await tx
          .select({
            id: users.id,
            warehouseId: warehouses.id,
            warehouseName: warehouses.name,
            warehouseGpsLat: warehouses.gpsLat,
            warehouseGpsLng: warehouses.gpsLng,
          })
          .from(users)
          .leftJoin(warehouses, eq(users.assignedWarehouseId, warehouses.id))
          .where(eq(users.id, userId))
          .limit(1);

        if (!userRow) {
          throw new NotFoundException('User not found');
        }

        const assignedWarehouse =
          userRow.warehouseId &&
          userRow.warehouseName &&
          userRow.warehouseGpsLat != null &&
          userRow.warehouseGpsLng != null
            ? {
                id: userRow.warehouseId,
                name: userRow.warehouseName,
                gpsLat: userRow.warehouseGpsLat,
                gpsLng: userRow.warehouseGpsLng,
              }
            : null;

        const [todayRow] = await tx
          .select()
          .from(attendanceRecords)
          .where(
            and(
              eq(attendanceRecords.userId, userId),
              eq(attendanceRecords.workDate, todayWorkDate),
            ),
          )
          .limit(1);

        const [counts] = await tx
          .select({ total: sql<number>`count(*)::int` })
          .from(attendanceRecords)
          .where(eq(attendanceRecords.userId, userId));

        const historyRows = await tx
          .select()
          .from(attendanceRecords)
          .where(eq(attendanceRecords.userId, userId))
          .orderBy(desc(attendanceRecords.workDate), desc(attendanceRecords.checkInAt))
          .limit(query.pageSize)
          .offset((query.page - 1) * query.pageSize);

        return {
          today: todayRow ? this.toMeRecordDto(todayRow) : null,
          assignedWarehouse,
          history: {
            items: historyRows.map((record) => this.toMeRecordDto(record)),
            total: counts.total,
            page: query.page,
            pageSize: query.pageSize,
          },
        };
      },
      { isolationLevel: 'repeatable read', accessMode: 'read only' },
    );
  }

  async checkIn(userId: string, lat: number, lng: number): Promise<AttendanceRecordDto> {
    const userRows = await this.db.select().from(users).where(eq(users.id, userId)).limit(1);
    const user = userRows[0];
    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (!isEligibleTechnician(user)) {
      throw new ForbiddenException('Only active technicians can check in');
    }

    if (!user.assignedWarehouseId) {
      throw new HttpException(
        {
          code: 'NO_ASSIGNED_WAREHOUSE',
          message: 'Technician has no assigned warehouse',
        },
        HttpStatus.CONFLICT,
      );
    }

    const warehouseRows = await this.db
      .select()
      .from(warehouses)
      .where(eq(warehouses.id, user.assignedWarehouseId))
      .limit(1);
    const warehouse = warehouseRows[0];

    if (!warehouse || warehouse.gpsLat == null || warehouse.gpsLng == null) {
      throw new HttpException(
        {
          code: 'NO_ASSIGNED_WAREHOUSE',
          message: 'Assigned warehouse has no valid GPS coordinates',
        },
        HttpStatus.CONFLICT,
      );
    }

    const distance = haversineDistanceMeters(lat, lng, warehouse.gpsLat, warehouse.gpsLng);
    const allowedRadius = this.configService.get<number>('ATTENDANCE_RADIUS_M') ?? 150;
    const roundedDistance = Math.round(distance * 10) / 10;

    // Evaluate against the same rounded value that is reported and persisted:
    // `distance = 150.04m` used to reject while the message claimed "150m away
    // (maximum 150m allowed)" — a boundary the client never actually crossed
    // as reported.
    if (roundedDistance > allowedRadius) {
      throw new HttpException(
        {
          code: 'OUT_OF_RANGE',
          message: `Check-in coordinates are ${roundedDistance}m away from assigned warehouse (maximum ${allowedRadius}m allowed)`,
          details: { distanceM: roundedDistance, allowedRadiusM: allowedRadius },
        },
        HttpStatus.BAD_REQUEST,
      );
    }

    const now = this.clockService.now();
    const timezone = this.getTimezone();
    const workDate = getLocalWorkDate(now, timezone);

    // Verify unique check-in per day
    const existing = await this.db
      .select()
      .from(attendanceRecords)
      .where(and(eq(attendanceRecords.userId, userId), eq(attendanceRecords.workDate, workDate)))
      .limit(1);

    if (existing.length > 0) {
      throw new HttpException(
        {
          code: 'ALREADY_CHECKED_IN',
          message: `Attendance record already exists for today (${workDate})`,
        },
        HttpStatus.CONFLICT,
      );
    }

    const cutoff = this.configService.get<string>('ATTENDANCE_CUTOFF_TIME') ?? '09:00';
    const isLate = isAfterCutoff(now, cutoff, timezone);
    const status: AttendanceStatus = isLate ? 'LATE' : 'ON_TIME';

    let rows: AttendanceRecord[];
    try {
      rows = await this.db
        .insert(attendanceRecords)
        .values({
          userId,
          workDate,
          checkInAt: now,
          checkInLat: lat,
          checkInLng: lng,
          checkInDistanceM: roundedDistance,
          status,
        })
        .returning();
    } catch (error) {
      // Two concurrent check-ins can both pass the pre-insert existence check;
      // the loser hits the (user_id, work_date) unique constraint (23505).
      // Surface that as 409 ALREADY_CHECKED_IN instead of an unhandled 500.
      if (isAttendanceWorkDateConflict(error)) {
        throw new HttpException(
          {
            code: 'ALREADY_CHECKED_IN',
            message: `Attendance record already exists for today (${workDate})`,
          },
          HttpStatus.CONFLICT,
        );
      }
      throw error;
    }

    const created = rows[0];
    return {
      id: created.id,
      workDate: created.workDate,
      checkInAt: created.checkInAt.toISOString(),
      checkInDistanceM: created.checkInDistanceM,
      status: created.status as AttendanceStatus,
    };
  }

  async checkOut(userId: string): Promise<AttendanceRecordDto> {
    const now = this.clockService.now();
    const timezone = this.getTimezone();
    const workDate = getLocalWorkDate(now, timezone);

    const rows = await this.db
      .select()
      .from(attendanceRecords)
      .where(and(eq(attendanceRecords.userId, userId), eq(attendanceRecords.workDate, workDate)))
      .limit(1);

    const record = rows[0];
    if (!record) {
      throw new HttpException(
        {
          code: 'NO_ACTIVE_CHECK_IN',
          message: 'No open check-in found for today',
        },
        HttpStatus.BAD_REQUEST,
      );
    }

    if (record.checkOutAt != null) {
      throw new HttpException(
        {
          code: 'ALREADY_CHECKED_OUT',
          message: 'Already checked out for today',
        },
        HttpStatus.CONFLICT,
      );
    }

    // Atomically constrain the UPDATE to rows where check_out_at is still
    // NULL: two concurrent check-outs both observe `checkOutAt === null` above,
    // but only one wins this update — the loser gets an empty `returning()`.
    const updatedRows = await this.db
      .update(attendanceRecords)
      .set({
        checkOutAt: now,
        updatedAt: now,
      })
      .where(and(eq(attendanceRecords.id, record.id), isNull(attendanceRecords.checkOutAt)))
      .returning();

    if (updatedRows.length === 0) {
      throw new HttpException(
        {
          code: 'ALREADY_CHECKED_OUT',
          message: 'Already checked out for today',
        },
        HttpStatus.CONFLICT,
      );
    }

    const updated = updatedRows[0];
    const hoursWorked = calculateHoursWorked(record.checkInAt, now);

    return {
      id: updated.id,
      workDate: updated.workDate,
      checkInAt: updated.checkInAt.toISOString(),
      checkInDistanceM: updated.checkInDistanceM,
      checkOutAt: updated.checkOutAt!.toISOString(),
      status: updated.status as AttendanceStatus,
      hoursWorked,
    };
  }

  async override(
    id: string,
    adminId: string,
    dto: OverrideAttendanceRequestDto,
  ): Promise<AttendanceRecordDto> {
    const rows = await this.db
      .select()
      .from(attendanceRecords)
      .where(eq(attendanceRecords.id, id))
      .limit(1);

    const record = rows[0];
    if (!record) {
      throw new NotFoundException('Attendance record not found');
    }

    if (!dto.overrideReason || !dto.overrideReason.trim()) {
      throw new BadRequestException('overrideReason is strictly mandatory');
    }

    // Chronological sanity on the *effective* record: whatever pair of
    // check-in/check-out will exist after this update must be ordered.
    const effectiveCheckIn = dto.checkInAt
      ? parseValidDate(dto.checkInAt, 'Invalid check-in or check-out timestamp')
      : record.checkInAt;
    const effectiveCheckOut = dto.checkOutAt
      ? parseValidDate(dto.checkOutAt, 'Invalid check-in or check-out timestamp')
      : record.checkOutAt;
    if (effectiveCheckOut && effectiveCheckOut.getTime() < effectiveCheckIn.getTime()) {
      throw new HttpException(
        {
          code: 'CHECK_OUT_BEFORE_CHECK_IN',
          message: 'checkOutAt must not be before checkInAt',
          details: {
            checkInAt: effectiveCheckIn.toISOString(),
            checkOutAt: effectiveCheckOut.toISOString(),
          },
        },
        HttpStatus.BAD_REQUEST,
      );
    }

    const now = this.clockService.now();
    const timezone = this.getTimezone();
    let updatedRows: AttendanceRecord[];
    try {
      updatedRows = await this.db
        .update(attendanceRecords)
        .set({
          ...(dto.checkInAt
            ? {
                checkInAt: effectiveCheckIn,
                workDate: getLocalWorkDate(effectiveCheckIn, timezone),
              }
            : {}),
          ...(dto.checkOutAt ? { checkOutAt: effectiveCheckOut } : {}),
          ...(dto.status ? { status: dto.status } : {}),
          overrideReason: dto.overrideReason,
          overriddenBy: adminId,
          overriddenAt: now,
          updatedAt: now,
        })
        .where(eq(attendanceRecords.id, id))
        .returning();
    } catch (error) {
      if (isAttendanceWorkDateConflict(error)) {
        throw new HttpException(
          { code: 'ALREADY_CHECKED_IN', message: 'Attendance record already exists for that day' },
          HttpStatus.CONFLICT,
        );
      }
      throw error;
    }

    const updated = updatedRows[0];

    return {
      id: updated.id,
      workDate: updated.workDate,
      checkInAt: updated.checkInAt.toISOString(),
      checkInDistanceM: updated.checkInDistanceM,
      checkOutAt: updated.checkOutAt?.toISOString() ?? null,
      status: updated.status as AttendanceStatus,
      hoursWorked: calculateHoursWorked(updated.checkInAt, updated.checkOutAt),
      overrideReason: updated.overrideReason,
      overriddenBy: updated.overriddenBy,
      overriddenAt: updated.overriddenAt?.toISOString() ?? null,
    };
  }

  async enqueueReport(
    dto: AttendanceQueryRequestDto,
    requestedBy: string,
  ): Promise<{ jobId: string }> {
    if (!dto.from || !dto.to) {
      throw new BadRequestException('Both "from" and "to" date parameters are required');
    }

    const fromDate = parseValidDate(dto.from, 'Invalid date format for "from" or "to"');
    const toDate = parseValidDate(dto.to, 'Invalid date format for "from" or "to"');

    if (fromDate > toDate) {
      throw new BadRequestException('"from" date must be earlier than "to" date');
    }

    const diffMs = toDate.getTime() - fromDate.getTime();
    const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

    if (diffDays > 366) {
      throw new HttpException(
        {
          code: 'DATE_RANGE_EXCEEDS_MAXIMUM',
          message: 'Date range cannot exceed 12 months (366 days)',
        },
        HttpStatus.BAD_REQUEST,
      );
    }

    // Random UUID job ids: BullMQ's sequential defaults are enumerable and the
    // spec (spec.md line 72) requires `{ "jobId": "<uuid>" }`.
    const job = await this.reportsQueue.add(
      'attendance-summary',
      {
        type: 'ATTENDANCE_SUMMARY',
        params: dto,
        requestedBy,
      },
      { jobId: randomUUID(), ...reportRetentionOptions },
    );

    return { jobId: String(job.id) };
  }

  async isCheckedIn(userId: string): Promise<boolean> {
    const workDate = getLocalWorkDate(this.clockService.now(), this.getTimezone());

    const rows = await this.db
      .select({ id: attendanceRecords.id })
      .from(attendanceRecords)
      .where(
        and(
          eq(attendanceRecords.userId, userId),
          eq(attendanceRecords.workDate, workDate),
          isNull(attendanceRecords.checkOutAt),
        ),
      )
      .limit(1);

    return rows.length > 0;
  }
}
