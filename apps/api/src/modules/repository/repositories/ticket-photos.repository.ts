import { Inject, Injectable } from '@nestjs/common';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { asc, count, eq } from 'drizzle-orm';
import * as schema from '../../../database/schema/index.js';
import {
  ticketPhotos,
  type NewTicketPhoto,
  type TicketPhoto,
} from '../../../database/schema/index.js';
import { DRIZZLE } from '../../../database/database.module.js';
import { BaseRepository } from './base.repository.js';

@Injectable()
export class TicketPhotosRepository extends BaseRepository<
  TicketPhoto,
  NewTicketPhoto,
  typeof ticketPhotos,
  typeof schema
> {
  constructor(@Inject(DRIZZLE) protected override readonly db: NodePgDatabase<typeof schema>) {
    super(db, ticketPhotos);
  }

  /** Returns the caller-supplied transaction client when present, otherwise the default database handle. */
  private getClient(tx?: NodePgDatabase<typeof schema>): NodePgDatabase<typeof schema> {
    return tx ?? this.db;
  }

  /** Inserts a completion photo metadata row inside an optional transaction. */
  override async create(
    data: Omit<NewTicketPhoto, 'id'> & Partial<Pick<NewTicketPhoto, 'id'>>,
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<TicketPhoto> {
    const client = this.getClient(tx);
    const [row] = await client.insert(schema.ticketPhotos).values(data).returning();
    return row;
  }

  /** Lists completion photo metadata rows for a ticket in chronological order. */
  async findByTicketId(
    ticketId: string,
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<TicketPhoto[]> {
    const client = this.getClient(tx);
    return client
      .select()
      .from(schema.ticketPhotos)
      .where(eq(schema.ticketPhotos.ticketId, ticketId))
      .orderBy(asc(schema.ticketPhotos.createdAt));
  }

  /** Counts completion photos attached to a ticket within an optional caller transaction. */
  async countByTicketId(ticketId: string, tx?: NodePgDatabase<typeof schema>): Promise<number> {
    const client = this.getClient(tx);
    const [{ total }] = await client
      .select({ total: count() })
      .from(schema.ticketPhotos)
      .where(eq(schema.ticketPhotos.ticketId, ticketId));

    return Number(total);
  }
}
