import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import type { SubmitTicketRatingDto as SharedSubmitTicketRatingDto } from '@alfahd/types';
import { trimString } from './create-ticket.dto.js';

export class SubmitTicketRatingDto implements SharedSubmitTicketRatingDto {
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 5, example: 5 })
  @IsInt()
  @Min(1)
  @Max(5)
  rating!: number;

  @ApiPropertyOptional({ maxLength: 1000, example: 'Fast and clean installation' })
  @Transform(trimString)
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  feedback?: string;
}
