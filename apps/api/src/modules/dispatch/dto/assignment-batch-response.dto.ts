import { ApiProperty, ApiPropertyOptional, getSchemaPath } from '@nestjs/swagger';
import {
  ASSIGNMENT_BATCH_STATUSES,
  ASSIGNMENT_BATCH_TYPES,
  ASSIGNMENT_SUGGESTION_STATUSES,
  type AssignmentBatchDto,
  type AssignmentBatchStatus,
  type AssignmentBatchType,
  type AssignmentSuggestionDto,
  type AssignmentSuggestionScoreDetailsDto,
  type AssignmentSuggestionStatus,
  type TechnicianBatchSnapshotDto,
} from '@alfahd/types';

export class TechnicianBatchSnapshotResponseDto implements TechnicianBatchSnapshotDto {
  @ApiProperty({ type: 'integer', example: 2 })
  monthlyCompletedInstalls!: number;

  @ApiProperty({ type: 'integer', example: 1 })
  activeLoadAtRun!: number;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  warehouseId!: string | null;
}

export class AssignmentSuggestionScoreDetailsResponseDto implements AssignmentSuggestionScoreDetailsDto {
  @ApiProperty({ example: 'EQUITY_LOAD_PROXIMITY' })
  rule!: string;

  @ApiProperty({ type: 'integer', example: 2 })
  monthlyInstalls!: number;

  @ApiProperty({ type: 'integer', example: 1 })
  activeLoad!: number;

  @ApiProperty({ type: Number, nullable: true, example: 3.4 })
  distanceKm!: number | null;

  @ApiProperty({ example: false })
  warehouseFallback!: boolean;
}

export class AssignmentSuggestionResponseDto implements AssignmentSuggestionDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  batchId!: string;

  @ApiProperty({ format: 'uuid' })
  ticketId!: string;

  @ApiProperty({ format: 'uuid' })
  suggestedTechnicianId!: string;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  confirmedTechnicianId!: string | null;

  @ApiProperty({ enum: ASSIGNMENT_SUGGESTION_STATUSES })
  status!: AssignmentSuggestionStatus;

  @ApiProperty({ type: () => AssignmentSuggestionScoreDetailsResponseDto })
  scoreDetails!: AssignmentSuggestionScoreDetailsResponseDto;

  @ApiProperty({ type: String, nullable: true })
  overrideReason!: string | null;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  decidedBy!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  decidedAt!: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}

export class AssignmentBatchResponseDto implements AssignmentBatchDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: ASSIGNMENT_BATCH_TYPES })
  type!: AssignmentBatchType;

  @ApiProperty({ enum: ASSIGNMENT_BATCH_STATUSES })
  status!: AssignmentBatchStatus;

  @ApiProperty({ format: 'date', example: '2026-12-25' })
  runDate!: string;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  triggeredBy!: string | null;

  @ApiProperty({
    type: 'object',
    additionalProperties: { $ref: getSchemaPath(TechnicianBatchSnapshotResponseDto) },
  })
  technicianSnapshots!: Record<string, TechnicianBatchSnapshotDto>;

  @ApiProperty({ type: 'array', items: { type: 'string', format: 'uuid' } })
  unplacedTicketIds!: string[];

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;

  @ApiPropertyOptional({ type: () => [AssignmentSuggestionResponseDto] })
  suggestions?: AssignmentSuggestionResponseDto[];
}

export class AssignmentBatchListResponseDto {
  @ApiProperty({ type: () => [AssignmentBatchResponseDto] })
  items!: AssignmentBatchResponseDto[];

  @ApiProperty({ type: 'integer', example: 1 })
  total!: number;
}
