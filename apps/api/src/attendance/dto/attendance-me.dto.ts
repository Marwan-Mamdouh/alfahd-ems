import { Type } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ATTENDANCE_STATUSES,
  type AttendanceAssignedWarehouseDto,
  type AttendanceMeQueryDto,
  type AttendanceMeResponseDto as SharedAttendanceMeResponseDto,
  type AttendanceRecordDto,
  type AttendanceStatus,
} from '@alfahd/types';

export class AttendanceMeRequestDto implements AttendanceMeQueryDto {
  @ApiPropertyOptional({ type: 'integer', default: 1, minimum: 1, maximum: 2147483647 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  page = 1;

  @ApiPropertyOptional({ type: 'integer', default: 20, minimum: 1, maximum: 50 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  pageSize = 20;
}

export class AttendanceAssignedWarehouseResponseDto implements AttendanceAssignedWarehouseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Cairo Central Warehouse' })
  name!: string;

  @ApiProperty({ example: 30.0444 })
  gpsLat!: number;

  @ApiProperty({ example: 31.2357 })
  gpsLng!: number;
}

export class AttendanceMeRecordResponseDto implements AttendanceRecordDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'date' })
  workDate!: string;

  @ApiProperty({ format: 'date-time' })
  checkInAt!: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  checkOutAt!: string | null;

  @ApiProperty({ example: 12.5 })
  checkInDistanceM!: number;

  @ApiProperty({ type: Number, nullable: true })
  hoursWorked!: number | null;

  @ApiProperty({ enum: ATTENDANCE_STATUSES })
  status!: AttendanceStatus;

  @ApiProperty({ type: String, nullable: true })
  overrideReason!: string | null;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  overriddenBy!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  overriddenAt!: string | null;
}

export class AttendanceMeHistoryResponseDto {
  @ApiProperty({ type: [AttendanceMeRecordResponseDto] })
  items!: AttendanceMeRecordResponseDto[];

  @ApiProperty({ type: 'integer' })
  total!: number;

  @ApiProperty({ type: 'integer' })
  page!: number;

  @ApiProperty({ type: 'integer' })
  pageSize!: number;
}

export class AttendanceMeResponseDto implements SharedAttendanceMeResponseDto {
  @ApiProperty({ type: () => AttendanceMeRecordResponseDto, nullable: true })
  today!: AttendanceMeRecordResponseDto | null;

  @ApiProperty({ type: () => AttendanceAssignedWarehouseResponseDto, nullable: true })
  assignedWarehouse!: AttendanceAssignedWarehouseResponseDto | null;

  @ApiProperty({ type: () => AttendanceMeHistoryResponseDto })
  history!: AttendanceMeHistoryResponseDto;
}
