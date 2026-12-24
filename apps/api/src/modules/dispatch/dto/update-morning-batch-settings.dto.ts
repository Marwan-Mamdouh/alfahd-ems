import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import type { UpdateMorningBatchSettingsDto as SharedUpdateMorningBatchSettingsDto } from '@alfahd/types';

export class UpdateMorningBatchSettingsDto implements SharedUpdateMorningBatchSettingsDto {
  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @ApiPropertyOptional({
    example: '08:00',
    description: '24-hour HH:mm time in Africa/Cairo timezone',
  })
  @IsOptional()
  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, {
    message: 'cronTime must be in HH:mm 24-hour format',
  })
  cronTime?: string;

  @ApiPropertyOptional({
    type: 'array',
    items: { type: 'integer', minimum: 0, maximum: 6 },
    minItems: 1,
    example: [0, 1, 2, 3, 4],
    description: 'Weekday numbers (0 = Sunday .. 6 = Saturday)',
  })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(6, { each: true })
  weekdays?: number[];

  @ApiPropertyOptional({ type: 'integer', example: 8, minimum: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  dailyCap?: number;

  @ApiPropertyOptional({ example: 3, minimum: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  loadPenaltyKm?: number;

  @ApiProperty({ example: 'Shift morning batch start to 08:30 during Ramadan' })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  reason!: string;
}
