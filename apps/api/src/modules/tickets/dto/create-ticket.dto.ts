import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import {
  TICKET_PRIORITIES,
  TICKET_TYPES,
  type CreateTicketDto as SharedCreateTicketDto,
  type TicketPriority,
  type TicketType,
} from '@alfahd/types';

export const trimString = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class CreateTicketDto implements SharedCreateTicketDto {
  @ApiProperty({ format: 'uuid', description: 'Customer stub UUID' })
  @IsUUID()
  customerId!: string;

  @ApiProperty({ enum: TICKET_TYPES, example: 'INSTALLATION' })
  @IsIn(TICKET_TYPES)
  type!: TicketType;

  @ApiPropertyOptional({
    enum: TICKET_PRIORITIES,
    description:
      'Optional priority. When omitted: TECHNICAL_ISSUE/MAINTENANCE default to HIGH; INSTALLATION/COMPLAINT default to MEDIUM.',
  })
  @IsOptional()
  @IsIn(TICKET_PRIORITIES)
  priority?: TicketPriority;

  @ApiProperty({ example: 'New fiber router installation at 15 Tahrir St', maxLength: 2000 })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  description!: string;
}
