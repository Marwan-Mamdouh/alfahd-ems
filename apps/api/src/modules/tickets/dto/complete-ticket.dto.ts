import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import type { CompleteTicketDto as SharedCompleteTicketDto } from '@alfahd/types';

export class CompleteTicketDto implements SharedCompleteTicketDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Router UUID (required for INSTALLATION completion)',
  })
  @IsOptional()
  @IsUUID()
  routerId?: string;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}
