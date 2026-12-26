import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsDateString, IsIn, IsInt, IsOptional, Matches, Max, Min } from 'class-validator';
import {
  ASSIGNMENT_BATCH_STATUSES,
  ASSIGNMENT_BATCH_TYPES,
  type AssignmentBatchStatus,
  type AssignmentBatchType,
  type QueryAssignmentBatchesDto,
} from '@alfahd/types';
import { CALENDAR_DATE_PATTERN } from '../../../common/utils/date.utils.js';

export class ListAssignmentBatchesQueryDto implements QueryAssignmentBatchesDto {
  @ApiPropertyOptional({ enum: ASSIGNMENT_BATCH_TYPES })
  @IsOptional()
  @IsIn(ASSIGNMENT_BATCH_TYPES)
  type?: AssignmentBatchType;

  @ApiPropertyOptional({ enum: ASSIGNMENT_BATCH_STATUSES })
  @IsOptional()
  @IsIn(ASSIGNMENT_BATCH_STATUSES)
  status?: AssignmentBatchStatus;

  @ApiPropertyOptional({
    format: 'date',
    example: '2026-12-25',
    description: 'Filter by runDate (YYYY-MM-DD)',
  })
  @IsOptional()
  @Matches(CALENDAR_DATE_PATTERN, { message: 'runDate must be in YYYY-MM-DD format' })
  @IsDateString({ strict: true })
  runDate?: string;

  @ApiPropertyOptional({ type: 'integer', default: 1, minimum: 1, maximum: 100000 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100000)
  page?: number = 1;

  @ApiPropertyOptional({ type: 'integer', default: 20, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;
}
