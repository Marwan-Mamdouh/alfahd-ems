import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  TICKET_TYPES,
  type TicketDto,
  type TicketPhotoDto,
  type TicketPriority,
  type TicketStatus,
  type TicketStatusHistoryDto,
  type TicketType,
} from '@alfahd/types';

export class TicketCustomerSummaryResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Ahmed Hassan' })
  name!: string;

  @ApiProperty({ example: '+201001234567' })
  phone!: string;

  @ApiProperty({ example: '15 Tahrir St, Cairo' })
  address!: string;

  @ApiProperty({ type: Number, nullable: true, example: 30.0444 })
  gpsLat!: number | null;

  @ApiProperty({ type: Number, nullable: true, example: 31.2357 })
  gpsLng!: number | null;
}

export class TicketStatusHistoryResponseDto implements TicketStatusHistoryDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  ticketId!: string;

  @ApiProperty({ enum: TICKET_STATUSES })
  fromStatus!: TicketStatus;

  @ApiProperty({ enum: TICKET_STATUSES })
  toStatus!: TicketStatus;

  @ApiProperty({ format: 'uuid' })
  changedBy!: string;

  @ApiProperty({ type: String, nullable: true })
  reason!: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}

export class TicketPhotoSummaryResponseDto implements TicketPhotoDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  ticketId!: string;

  @ApiProperty({ example: 'https://cdn.example.com/tickets/photo.png' })
  photoUrl!: string;

  @ApiProperty({ example: 'tickets/123/photos/abc' })
  storageKey!: string;

  @ApiProperty({ type: String, nullable: true, example: 'image/jpeg' })
  mimeType!: string | null;

  @ApiProperty({ type: 'integer', nullable: true, example: 1024 })
  sizeBytes!: number | null;

  @ApiProperty({ format: 'uuid' })
  uploadedBy!: string;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}

export class TicketResponseDto implements TicketDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'TCK-20261222-0001' })
  ticketNumber!: string;

  @ApiProperty({ format: 'uuid' })
  customerId!: string;

  @ApiProperty({ enum: TICKET_TYPES })
  type!: TicketType;

  @ApiProperty({ enum: TICKET_PRIORITIES })
  priority!: TicketPriority;

  @ApiProperty({ enum: TICKET_STATUSES })
  status!: TicketStatus;

  @ApiProperty({ example: 'Install fiber router' })
  description!: string;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  assignedTechnicianId!: string | null;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  assignedRouterId!: string | null;

  @ApiProperty({ type: String, nullable: true, readOnly: true, example: 'SN-RT-001' })
  assignedRouterSerial!: string | null;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  assignedIpId!: string | null;

  @ApiProperty({ type: String, nullable: true, readOnly: true, example: '10.99.0.10' })
  assignedIpAddress!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  assignedAt!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  startedAt!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  completedAt!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  cancelledAt!: string | null;

  @ApiProperty({ type: String, nullable: true })
  cancellationReason!: string | null;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  cancelledBy!: string | null;

  @ApiProperty({ type: 'integer', nullable: true })
  customerRating!: number | null;

  @ApiProperty({ type: String, nullable: true })
  ratingFeedback!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  ratedAt!: string | null;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  ratedBy!: string | null;

  @ApiProperty({ format: 'uuid' })
  createdByUserId!: string;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;

  @ApiPropertyOptional({ type: () => TicketCustomerSummaryResponseDto, nullable: true })
  customer?: TicketCustomerSummaryResponseDto | null;

  @ApiPropertyOptional({ type: () => [TicketStatusHistoryResponseDto] })
  statusHistory?: TicketStatusHistoryResponseDto[];

  @ApiPropertyOptional({ type: () => [TicketPhotoSummaryResponseDto] })
  photos?: TicketPhotoSummaryResponseDto[];
}

export class TicketListResponseDto {
  @ApiProperty({ type: () => [TicketResponseDto] })
  items!: TicketResponseDto[];

  @ApiProperty({ type: 'integer', example: 1 })
  total!: number;
}
