import { Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { asc, and, desc, eq, inArray, lt } from 'drizzle-orm';
import {
  TicketStatus,
  type LiveTechnicianLocationDto,
  type LocationPingPayloadDto,
  type TicketRoutePointDto,
} from '@alfahd/types';
import { AttendanceService } from '../attendance/attendance.service.js';
import { ClockService } from '../common/services/clock.service.js';
import { DRIZZLE, type Db } from '../database/database.module.js';
import { technicianLocations, ticketRoutes, tickets, users } from '../database/schema/index.js';

export const DEFAULT_GPS_OFFLINE_THRESHOLD_SEC = 180;
// Locked at 90 days per OI-12 (PLAN.md §2b, docs/contracts/ping-schema.md §6,
// specs/009-m3c-tracking-notifications/spec.md FR-002). Prunes raw ticket_routes
// GPS breadcrumbs only — never deletes customers, tickets, or ticket history.
export const DEFAULT_GPS_RETENTION_DAYS = 90;
export const DEFAULT_PRUNE_BATCH_SIZE = 1000;
const DAY_MS = 86_400_000;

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

export interface PruneRoutesResult {
  deletedCount: number;
  batches: number;
}

@Injectable()
export class TrackingService {
  private readonly offlineThresholdSec: number;
  private readonly retentionDays: number;

  constructor(
    @Inject(DRIZZLE) private readonly db: Db,
    private readonly attendanceService: AttendanceService,
    private readonly clock: ClockService,
    @Optional() private readonly configService?: ConfigService,
  ) {
    this.offlineThresholdSec =
      this.configService?.get<number>('GPS_OFFLINE_THRESHOLD_SEC') ??
      DEFAULT_GPS_OFFLINE_THRESHOLD_SEC;
    this.retentionDays =
      this.configService?.get<number>('GPS_RETENTION_DAYS') ?? DEFAULT_GPS_RETENTION_DAYS;
  }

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

  async getLiveTechnicians(): Promise<LiveTechnicianLocationDto[]> {
    const nowMs = this.clock.now().getTime();
    const thresholdMs = this.offlineThresholdSec * 1000;

    const rows = await this.db
      .select({
        technicianId: technicianLocations.technicianId,
        name: users.name,
        lat: technicianLocations.lat,
        lng: technicianLocations.lng,
        activeTicketId: technicianLocations.activeTicketId,
        activeTicketNumber: tickets.ticketNumber,
        updatedAt: technicianLocations.updatedAt,
      })
      .from(technicianLocations)
      .innerJoin(users, eq(technicianLocations.technicianId, users.id))
      .leftJoin(tickets, eq(technicianLocations.activeTicketId, tickets.id))
      .orderBy(desc(technicianLocations.updatedAt), asc(users.name));

    const results: LiveTechnicianLocationDto[] = [];
    for (const row of rows) {
      const isCheckedIn = await this.attendanceService.isCheckedIn(row.technicianId);
      const isOnline = isCheckedIn && nowMs - row.updatedAt.getTime() <= thresholdMs;

      results.push({
        technicianId: row.technicianId,
        name: row.name,
        lat: row.lat,
        lng: row.lng,
        activeTicketId: row.activeTicketId,
        activeTicketNumber: row.activeTicketNumber ?? null,
        isOnline,
        isCheckedIn,
        lastUpdatedAt: row.updatedAt.toISOString(),
      });
    }

    return results;
  }

  async getTicketRoute(ticketId: string): Promise<TicketRoutePointDto[]> {
    const [existingTicket] = await this.db
      .select({ id: tickets.id })
      .from(tickets)
      .where(eq(tickets.id, ticketId))
      .limit(1);

    if (!existingTicket) {
      throw new NotFoundException(`Ticket ${ticketId} not found`);
    }

    const points = await this.db
      .select({
        lat: ticketRoutes.lat,
        lng: ticketRoutes.lng,
        recordedAt: ticketRoutes.recordedAt,
      })
      .from(ticketRoutes)
      .where(eq(ticketRoutes.ticketId, ticketId))
      .orderBy(asc(ticketRoutes.recordedAt), asc(ticketRoutes.id));

    return points.map((point) => ({
      lat: point.lat,
      lng: point.lng,
      recordedAt: point.recordedAt.toISOString(),
    }));
  }

  /**
   * Deletes `ticket_routes` rows older than `retentionDays` in bounded batches.
   * Explicitly permitted under Constitution Principle IV's telemetry retention
   * exception (OI-12: locked at 90 days for raw GPS breadcrumbs only).
   */
  async pruneExpiredRoutes(options?: {
    retentionDays?: number;
    batchSize?: number;
  }): Promise<PruneRoutesResult> {
    const retentionDays = options?.retentionDays ?? this.retentionDays;
    const batchSize = options?.batchSize ?? DEFAULT_PRUNE_BATCH_SIZE;
    const cutoff = new Date(this.clock.now().getTime() - retentionDays * DAY_MS);

    let deletedCount = 0;
    let batches = 0;

    while (true) {
      const expiredRows = await this.db
        .select({ id: ticketRoutes.id })
        .from(ticketRoutes)
        .where(lt(ticketRoutes.recordedAt, cutoff))
        .orderBy(asc(ticketRoutes.recordedAt), asc(ticketRoutes.id))
        .limit(batchSize);

      if (expiredRows.length === 0) {
        break;
      }

      const ids = expiredRows.map((row) => row.id);
      const deleted = await this.db
        .delete(ticketRoutes)
        .where(inArray(ticketRoutes.id, ids))
        .returning({ id: ticketRoutes.id });

      deletedCount += deleted.length;
      batches += 1;

      if (expiredRows.length < batchSize) {
        break;
      }
    }

    return { deletedCount, batches };
  }
}
