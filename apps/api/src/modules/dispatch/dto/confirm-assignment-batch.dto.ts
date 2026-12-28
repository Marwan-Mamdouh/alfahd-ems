import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsUUID, ValidateNested } from 'class-validator';
import type { BatchSuggestionDecisionDto, ConfirmAssignmentBatchDto } from '@alfahd/types';
import { DecideAssignmentSuggestionRequestDto } from './decide-assignment-suggestion.dto.js';

export class BatchSuggestionDecisionRequestDto
  extends DecideAssignmentSuggestionRequestDto
  implements BatchSuggestionDecisionDto
{
  @ApiProperty({ format: 'uuid', description: 'ID of the suggestion inside the batch' })
  @IsUUID()
  suggestionId!: string;
}

export class ConfirmAssignmentBatchRequestDto implements ConfirmAssignmentBatchDto {
  @ApiProperty({
    type: () => [BatchSuggestionDecisionRequestDto],
    description: 'List of per-suggestion decisions (CONFIRMED, override, or REJECTED)',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => BatchSuggestionDecisionRequestDto)
  decisions!: BatchSuggestionDecisionRequestDto[];
}
