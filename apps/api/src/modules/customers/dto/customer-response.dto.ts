import { ApiProperty } from '@nestjs/swagger';
import { CUSTOMER_STATUSES, type CustomerDto, type CustomerStatus } from '@alfahd/types';

export class CustomerResponseDto implements CustomerDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Ahmed Hassan' })
  name!: string;

  @ApiProperty({ example: '+201001234567' })
  phone!: string;

  @ApiProperty({ example: '15 Tahrir St, Cairo' })
  address!: string;

  @ApiProperty({ type: String, example: null, nullable: true })
  nationalId!: string | null;

  @ApiProperty({ type: String, example: null, nullable: true })
  subscriptionPlan!: string | null;

  @ApiProperty({ type: Number, example: 30.0444, nullable: true })
  gpsLat!: number | null;

  @ApiProperty({ type: Number, example: 31.2357, nullable: true })
  gpsLng!: number | null;

  @ApiProperty({ enum: CUSTOMER_STATUSES, example: 'ACTIVE' })
  status!: CustomerStatus;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;
}

export class CustomerListResponseDto {
  @ApiProperty({ type: () => [CustomerResponseDto] })
  items!: CustomerResponseDto[];

  @ApiProperty({ type: 'integer', example: 1 })
  total!: number;
}
