import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import type { CancelTicketDto as SharedCancelTicketDto } from '@alfahd/types';

export class CancelTicketDto implements SharedCancelTicketDto {
  @ApiProperty({ example: 'Customer postponed installation', maxLength: 1000 })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  reason!: string;
}
