import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import type { AssignTicketDto as SharedAssignTicketDto } from '@alfahd/types';

export class AssignTicketDto implements SharedAssignTicketDto {
  @ApiProperty({ format: 'uuid', description: 'Target ACTIVE TECHNICIAN user UUID' })
  @IsUUID()
  technicianId!: string;

  @ApiPropertyOptional({
    maxLength: 500,
    description: 'Optional reason for assignment/reassignment',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
