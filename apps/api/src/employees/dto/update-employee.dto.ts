import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { DEPARTMENTS, type Department, type UpdateEmployeeDto } from '@alfahd/types';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class UpdateEmployeeRequestDto implements UpdateEmployeeDto {
  // users.name is varchar(255) — mirror the create DTO so an over-long update
  // cannot trigger `value too long for type character varying(255)` (500).
  @IsOptional()
  @IsString()
  @MaxLength(255)
  name?: string;

  @IsOptional()
  @IsIn(DEPARTMENTS)
  department?: Department;

  // users.phone is varchar(30) — mirror the create DTO so an over-long update
  // cannot trigger `value too long for type character varying(30)` (500).
  // Accepts `null` to clear an existing phone number.
  @IsOptional()
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsString()
  @MaxLength(30)
  phone?: string | null;

  // Accepts `null` to clear an existing warehouse assignment (non-technicians).
  @IsOptional()
  @ApiPropertyOptional({ type: String, nullable: true, format: 'uuid' })
  @IsUUID('4')
  assignedWarehouseId?: string | null;
}
