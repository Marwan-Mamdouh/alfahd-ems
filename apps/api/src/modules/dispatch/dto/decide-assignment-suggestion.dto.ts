import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import type { DecideAssignmentSuggestionDto } from '@alfahd/types';

export class DecideAssignmentSuggestionRequestDto implements DecideAssignmentSuggestionDto {
  @ApiProperty({
    enum: ['CONFIRMED', 'REJECTED'],
    example: 'CONFIRMED',
    description: 'Decision for the proposed assignment suggestion',
  })
  @IsIn(['CONFIRMED', 'REJECTED'])
  decision!: 'CONFIRMED' | 'REJECTED';

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Optional replacement technician ID when overriding the suggested technician',
  })
  @IsOptional()
  @IsUUID()
  overrideTechnicianId?: string;

  @ApiPropertyOptional({
    maxLength: 500,
    description: 'Mandatory non-blank audit reason when overrideTechnicianId is provided',
    example: 'Technician closer to customer site',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  overrideReason?: string;
}
