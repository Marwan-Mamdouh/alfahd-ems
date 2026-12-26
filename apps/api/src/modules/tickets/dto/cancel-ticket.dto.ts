import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import type { CancelTicketDto as SharedCancelTicketDto } from '@alfahd/types';
import { trimString } from './create-ticket.dto.js';

export class CancelTicketDto implements SharedCancelTicketDto {
  @ApiProperty({ example: 'Customer postponed installation', maxLength: 1000 })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  reason!: string;
}
