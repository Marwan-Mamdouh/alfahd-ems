import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import {
  TicketStatus,
  type LiveTechnicianLocationDto,
  type LocationPingPayloadDto,
} from '@alfahd/types';
import { AttendanceService } from '../attendance/attendance.service.js';
import { ClockService } from '../common/services/clock.service.js';
import { DRIZZLE, type Db } from '../database/database.module.js';
import { technicianLocations, ticketRoutes, tickets, users } from '../database/schema/index.js';

export type IngestPingResult =
  | {
      ok: true;
      serverReceivedAt: string;
      broadcast: LiveTechnicianLocationDto;
    }
  | {
      ok: false;
      code: 'NOT_CHECKED_IN';
    };

@Injectable()
export class TrackingService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    private readonly attendanceService: AttendanceService,
    private readonly clock: ClockService,
  ) {}

  async ingestPing(userId: string, payload: LocationPingPayloadDto): Promise<IngestPingResult> {
    const isCheckedIn = await this.attendanceService.isCheckedIn(userId);
    if (!isCheckedIn) {
      return { ok: false, code: 'NOT_CHECKED_IN' };
    }

    const serverTimestamp = this.clock.now();

    const [activeTicket] = await this.db
      .select({
        id: tickets.id,
        ticketNumber: tickets.ticketNumber,
      })
      .from(tickets)
      .where(
        and(eq(tickets.assignedTechnicianId, userId), eq(tickets.status, TicketStatus.IN_PROGRESS)),
      )
      .orderBy(desc(tickets.startedAt), desc(tickets.updatedAt))
      .limit(1);

    const [tech] = await this.db
      .select({ name: users.name })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    const locationFields = {
      lat: payload.lat,
      lng: payload.lng,
      accuracyM: payload.accuracyM ?? null,
      activeTicketId: activeTicket?.id ?? null,
      updatedAt: serverTimestamp,
    };

    await this.db.transaction(async (tx) => {
      await tx
        .insert(technicianLocations)
        .values({
          technicianId: userId,
          ...locationFields,
        })
        .onConflictDoUpdate({
          target: technicianLocations.technicianId,
          set: locationFields,
        });

      await tx.insert(ticketRoutes).values({
        technicianId: userId,
        ticketId: activeTicket?.id ?? null,
        lat: payload.lat,
        lng: payload.lng,
        recordedAt: serverTimestamp,
      });
    });

    const lastUpdatedAt = serverTimestamp.toISOString();

    return {
      ok: true,
      serverReceivedAt: lastUpdatedAt,
      broadcast: {
        technicianId: userId,
        name: tech?.name ?? '',
        lat: payload.lat,
        lng: payload.lng,
        activeTicketId: activeTicket?.id ?? null,
        activeTicketNumber: activeTicket?.ticketNumber ?? null,
        isOnline: true,
        isCheckedIn: true,
        lastUpdatedAt,
      },
    };
  }
}
