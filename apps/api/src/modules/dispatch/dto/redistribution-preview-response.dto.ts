import { ApiProperty } from '@nestjs/swagger';
import type { RedistributionPreviewResponseDto as RedistributionPreviewResponseContract } from '@alfahd/types';
import { AssignmentBatchResponseDto } from './assignment-batch-response.dto.js';

export class RedistributionPreviewResponseDto implements RedistributionPreviewResponseContract {
  @ApiProperty({
    format: 'uuid',
    description: 'Original technician whose open tickets are redistributed',
  })
  sourceTechnicianId!: string;

  @ApiProperty({ type: () => AssignmentBatchResponseDto })
  batch!: AssignmentBatchResponseDto;
}
