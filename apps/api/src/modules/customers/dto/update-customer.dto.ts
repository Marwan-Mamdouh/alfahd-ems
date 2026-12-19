import { ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import {
  CUSTOMER_STATUSES,
  type CustomerStatus,
  type UpdateCustomerDto as SharedUpdateCustomerDto,
} from '@alfahd/types';
import { CreateCustomerDto } from './create-customer.dto.js';

export class UpdateCustomerDto
  extends PartialType(CreateCustomerDto)
  implements SharedUpdateCustomerDto
{
  @ApiPropertyOptional({ enum: CUSTOMER_STATUSES, example: 'ACTIVE' })
  @IsOptional()
  @IsIn(CUSTOMER_STATUSES)
  status?: CustomerStatus;
}
