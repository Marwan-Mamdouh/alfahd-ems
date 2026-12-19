import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import type { Redis } from 'ioredis';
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
import {
  ClockService,
  getLocalWorkDate,
  getSecondsUntilEndOfLocalDay,
  isAfterCutoff,
} from '../common/services/clock.service.js';
import { REDIS_CLIENT } from '../redis/redis.constants.js';
import type { OverrideAttendanceRequestDto } from './dto/override-attendance.dto.js';
import type { AttendanceQueryRequestDto } from './dto/attendance-query.dto.js';
import type { AttendanceListRequestDto } from './dto/attendance-list.dto.js';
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

const CHECKED_IN_CACHE_ACTIVE = '1';
const CHECKED_IN_CACHE_INACTIVE = '0';
const NOT_CHECKED_IN_CACHE_TTL_SECONDS = 300;

@Injectable()
export class AttendanceService {
  private readonly logger = new Logger(AttendanceService.name);

  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    private readonly configService: ConfigService,
    private readonly clockService: ClockService,
    @InjectQueue('reports') private readonly reportsQueue: Queue,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  private getTimezone(): string {
    return this.configService.get<string>('APP_TIMEZONE') ?? 'Africa/Cairo';
  }

  private getCheckedInCacheKey(userId: string, workDate: string): string {
    return `attendance:checked-in:${userId}:${workDate}`;
  }

  private async cacheCheckedInStatus(
    userId: string,
    workDate: string,
    isCheckedIn: boolean,
    now: Date,
    timezone: string,
  ): Promise<void> {
    const key = this.getCheckedInCacheKey(userId, workDate);
    try {
      if (isCheckedIn) {
        await this.redis.set(
          key,
          CHECKED_IN_CACHE_ACTIVE,
          'EX',
          getSecondsUntilEndOfLocalDay(now, timezone),
        );
        return;
      }
      await this.redis.set(key, CHECKED_IN_CACHE_INACTIVE, 'EX', NOT_CHECKED_IN_CACHE_TTL_SECONDS);
    } catch (error) {
      this.logger.warn(
        `Failed to update attendance check-in cache for key ${key}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      if (!isCheckedIn && typeof this.redis.del === 'function') {
        try {
          await this.redis.del(key);
        } catch {
          // Best-effort eviction; Postgres remains authoritative on next read if Redis recovers.
        }
      }
    }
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
    await this.cacheCheckedInStatus(userId, workDate, true, now, timezone);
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
      await this.cacheCheckedInStatus(userId, workDate, false, now, timezone);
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
      await this.cacheCheckedInStatus(userId, workDate, false, now, timezone);
      throw new HttpException(
        {
          code: 'ALREADY_CHECKED_OUT',
          message: 'Already checked out for today',
        },
        HttpStatus.CONFLICT,
      );
    }

    const updated = updatedRows[0];
    await this.cacheCheckedInStatus(userId, workDate, false, now, timezone);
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
    const todayWorkDate = getLocalWorkDate(now, timezone);
    if (updated.workDate === todayWorkDate) {
      await this.cacheCheckedInStatus(
        updated.userId,
        todayWorkDate,
        updated.checkOutAt == null,
        now,
        timezone,
      );
    } else if (record.workDate === todayWorkDate) {
      await this.cacheCheckedInStatus(record.userId, todayWorkDate, false, now, timezone);
    }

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
    const now = this.clockService.now();
    const timezone = this.getTimezone();
    const workDate = getLocalWorkDate(now, timezone);
    const key = this.getCheckedInCacheKey(userId, workDate);

    try {
      const cached = await this.redis.get(key);
      if (cached === CHECKED_IN_CACHE_ACTIVE) {
        return true;
      }
      if (cached === CHECKED_IN_CACHE_INACTIVE) {
        return false;
      }
    } catch (error) {
      this.logger.warn(
        `Failed to read attendance check-in cache for key ${key}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }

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

    const checkedIn = rows.length > 0;
    await this.cacheCheckedInStatus(userId, workDate, checkedIn, now, timezone);
    return checkedIn;
  }
}
