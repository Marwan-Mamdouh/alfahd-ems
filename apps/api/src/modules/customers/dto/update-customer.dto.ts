import { ApiPropertyOptional, PickType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsNotEmpty, IsString, MaxLength, ValidateIf } from 'class-validator';
import {
  CUSTOMER_STATUSES,
  type CustomerStatus,
  type UpdateCustomerDto as SharedUpdateCustomerDto,
} from '@alfahd/types';
import { CreateCustomerDto, trimString } from './create-customer.dto.js';

export class UpdateCustomerDto
  extends PickType(CreateCustomerDto, ['gpsLat', 'gpsLng'] as const)
  implements SharedUpdateCustomerDto
{
  @ApiPropertyOptional({ example: 'Ahmed Hassan', maxLength: 255 })
  @ValidateIf((_, value) => value !== undefined)
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name?: string;

  @ApiPropertyOptional({ example: '+201001234567', maxLength: 50 })
  @ValidateIf((_, value) => value !== undefined)
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  phone?: string;

  @ApiPropertyOptional({ example: '15 Tahrir St, Cairo', maxLength: 255 })
  @ValidateIf((_, value) => value !== undefined)
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  address?: string;

  @ApiPropertyOptional({ enum: CUSTOMER_STATUSES, example: 'ACTIVE' })
  @ValidateIf((_, value) => value !== undefined)
  @IsIn(CUSTOMER_STATUSES)
  status?: CustomerStatus;
}
