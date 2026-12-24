import { ApiProperty } from '@nestjs/swagger';
import type { TicketPhotoDto } from '@alfahd/types';

export class TicketPhotoResponseDto implements TicketPhotoDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  ticketId!: string;

  @ApiProperty({ example: 'https://cdn.example.com/tickets/photo.png' })
  photoUrl!: string;

  @ApiProperty({ example: 'tickets/123/photos/abc' })
  storageKey!: string;

  @ApiProperty({ enum: ['image/jpeg', 'image/png'] })
  mimeType!: 'image/jpeg' | 'image/png';

  @ApiProperty({ type: 'integer', example: 1024 })
  sizeBytes!: number;

  @ApiProperty({ format: 'uuid' })
  uploadedBy!: string;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}
