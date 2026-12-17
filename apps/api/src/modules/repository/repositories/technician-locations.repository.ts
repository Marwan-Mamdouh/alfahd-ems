import { Inject, Injectable } from '@nestjs/common';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { desc, eq, inArray } from 'drizzle-orm';
import * as schema from '../../../database/schema/index.js';
import { technicianLocations, type TechnicianLocation } from '../../../database/schema/index.js';
import { DRIZZLE } from '../../../database/database.module.js';

export interface UpsertTechnicianLocationInput {
  technicianId: string;
  lat: number;
  lng: number;
  accuracyM?: number | null;
  activeTicketId?: string | null;
  updatedAt?: Date;
}

@Injectable()
export class TechnicianLocationsRepository {
  constructor(@Inject(DRIZZLE) private readonly db: NodePgDatabase<typeof schema>) {}

  private getClient(tx?: NodePgDatabase<typeof schema>): NodePgDatabase<typeof schema> {
    return tx ?? this.db;
  }

  async upsert(
    data: UpsertTechnicianLocationInput,
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<TechnicianLocation> {
    const client = this.getClient(tx);
    const updatedAt = data.updatedAt ?? new Date();
    const accuracyM = data.accuracyM ?? null;
    const activeTicketId = data.activeTicketId ?? null;

    const [row] = await client
      .insert(technicianLocations)
      .values({
        technicianId: data.technicianId,
        lat: data.lat,
        lng: data.lng,
        accuracyM,
        activeTicketId,
        updatedAt,
      })
      .onConflictDoUpdate({
        target: technicianLocations.technicianId,
        set: {
          lat: data.lat,
          lng: data.lng,
          accuracyM,
          activeTicketId,
          updatedAt,
        },
      })
      .returning();

    return row;
  }

  async findByTechnicianId(
    technicianId: string,
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<TechnicianLocation | null> {
    const client = this.getClient(tx);
    const [row] = await client
      .select()
      .from(technicianLocations)
      .where(eq(technicianLocations.technicianId, technicianId))
      .limit(1);

    return row ?? null;
  }

  async findByTechnicianIds(
    technicianIds: string[],
    tx?: NodePgDatabase<typeof schema>,
  ): Promise<TechnicianLocation[]> {
    if (technicianIds.length === 0) {
      return [];
    }

    const client = this.getClient(tx);
    return client
      .select()
      .from(technicianLocations)
      .where(inArray(technicianLocations.technicianId, technicianIds));
  }

  async findAll(tx?: NodePgDatabase<typeof schema>): Promise<TechnicianLocation[]> {
    const client = this.getClient(tx);
    return client.select().from(technicianLocations).orderBy(desc(technicianLocations.updatedAt));
  }
}
