import { ApiProperty } from '@nestjs/swagger';
import type { AllocateTicketIpResponseDto, IpAddressDto, IpStatus } from '@alfahd/types';

export class IpAddressResponseDto implements IpAddressDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: '10.20.30.40' })
  address!: string;

  @ApiProperty({ enum: ['FREE', 'RESERVED'] })
  status!: IpStatus;

  @ApiProperty()
  isArchived!: boolean;

  @ApiProperty({ format: 'uuid', nullable: true })
  customerId!: string | null;

  @ApiProperty({ nullable: true })
  notes!: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;
}

export class AllocateTicketIpResponseSwaggerDto implements AllocateTicketIpResponseDto {
  @ApiProperty({ format: 'uuid' })
  ticketId!: string;

  @ApiProperty({ type: () => IpAddressResponseDto })
  ipAddress!: IpAddressResponseDto;

  @ApiProperty()
  alreadyAllocated!: boolean;
}
