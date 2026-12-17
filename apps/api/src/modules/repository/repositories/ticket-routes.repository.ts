import { Inject, Injectable } from '@nestjs/common';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { asc, eq, inArray, lt } from 'drizzle-orm';
import * as schema from '../../../database/schema/index.js';
import { ticketRoutes, type TicketRoute } from '../../../database/schema/index.js';
import { DRIZZLE } from '../../../database/database.module.js';

export interface AppendTicketRoutePointInput {
  technicianId: string;
  ticketId?: string | null;
  lat: number;
  lng: number;
  recordedAt?: Date;
}

@Injectable()
export class TicketRoutesRepository {
  constructor(@Inject(DRIZZLE) private readonly db: NodePgDatabase<typeof schema>) {}

  private getClient(tx?: NodePgDatabase<typeof schema>): NodePgDatabase<typeof schema> {
    return tx ?? this.db;
  }

  async appendPoint(
    data: AppendTicketRoutePointInput,
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<TicketRoute> {
    const client = this.getClient(tx);
    const [row] = await client
      .insert(ticketRoutes)
      .values({
        technicianId: data.technicianId,
        ticketId: data.ticketId ?? null,
        lat: data.lat,
        lng: data.lng,
        recordedAt: data.recordedAt ?? new Date(),
      })
      .returning();

    return row;
  }

  async findByTicketId(
    ticketId: string,
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<TicketRoute[]> {
    const client = this.getClient(tx);
    return client
      .select()
      .from(ticketRoutes)
      .where(eq(ticketRoutes.ticketId, ticketId))
      .orderBy(asc(ticketRoutes.recordedAt), asc(ticketRoutes.id));
  }

  async deleteOlderThan(
    cutoff: Date,
    batchSize = 1000,
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<number> {
    if (batchSize <= 0) {
      return 0;
    }

    const client = this.getClient(tx);
    const staleRows = client
      .select({ id: ticketRoutes.id })
      .from(ticketRoutes)
      .where(lt(ticketRoutes.recordedAt, cutoff))
      .limit(batchSize);

    const deleted = await client
      .delete(ticketRoutes)
      .where(inArray(ticketRoutes.id, staleRows))
      .returning({ id: ticketRoutes.id });

    return deleted.length;
  }
}
