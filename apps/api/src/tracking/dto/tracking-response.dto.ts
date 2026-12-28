import { ApiProperty } from '@nestjs/swagger';
import type { LiveTechnicianLocationDto, TicketRoutePointDto } from '@alfahd/types';

export class LiveTechnicianLocationResponseDto implements LiveTechnicianLocationDto {
  @ApiProperty({ format: 'uuid' })
  technicianId!: string;

  @ApiProperty({ type: String })
  name!: string;

  @ApiProperty({ type: Number })
  lat!: number;

  @ApiProperty({ type: Number })
  lng!: number;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  activeTicketId!: string | null;

  @ApiProperty({ type: String, nullable: true })
  activeTicketNumber!: string | null;

  @ApiProperty({ type: Boolean })
  isOnline!: boolean;

  @ApiProperty({ type: Boolean })
  isCheckedIn!: boolean;

  @ApiProperty({ type: String, format: 'date-time' })
  lastUpdatedAt!: string;
}

export class TicketRoutePointResponseDto implements TicketRoutePointDto {
  @ApiProperty({ type: Number })
  lat!: number;

  @ApiProperty({ type: Number })
  lng!: number;

  @ApiProperty({ type: String, format: 'date-time' })
  recordedAt!: string;
}
