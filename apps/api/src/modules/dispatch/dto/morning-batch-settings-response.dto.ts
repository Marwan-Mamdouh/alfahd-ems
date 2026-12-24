import { ApiProperty } from '@nestjs/swagger';
import type { MorningBatchSettingsDto } from '@alfahd/types';

export class MorningBatchSettingsResponseDto implements MorningBatchSettingsDto {
  @ApiProperty({ example: true })
  enabled!: boolean;

  @ApiProperty({ example: '08:00', description: '24-hour HH:mm time' })
  cronTime!: string;

  @ApiProperty({
    type: 'array',
    items: { type: 'integer', minimum: 0, maximum: 6 },
    minItems: 1,
    example: [0, 1, 2, 3, 4],
  })
  weekdays!: number[];

  @ApiProperty({ type: 'integer', example: 8, minimum: 1 })
  dailyCap!: number;

  @ApiProperty({ example: 3, minimum: 0 })
  loadPenaltyKm!: number;
}
