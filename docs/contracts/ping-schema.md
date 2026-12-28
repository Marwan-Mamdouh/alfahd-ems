# Contract Card: `ping-schema` — Live GPS Tracking & Route History

- **Status:** Frozen — WS-P (#142)
- **Owner:** WS-D (co-designed with WS-A and WS-C)
- **Consumers:** M3c (`TrackingModule`), M3b intraday (`DispatchModule`), Web Live Map (`apps/web`), M5 mobile client
- **Governing docs:** [PLAN.md](../../PLAN.md) §2a, §3 M3c, OI-10, OI-12

---

## 1. Transport & Authentication

- **Framework:** `@nestjs/websockets` + `@nestjs/platform-socket.io` (single-node default per [ADR 0002](../adr/0002-single-node-runtime-for-low-scale.md); `@socket.io/redis-adapter` using `ioredis` pub/sub clients is opt-in via config only when running `>1` API replica).
- **Namespace:** `/tracking`
- **Authentication:** Socket.io handshake middleware verifies JWT from `socket.handshake.auth.token` (or `Authorization: Bearer <token>` header) using `JwtService` and attaches `{ userId, role }` to `socket.data.user`.
  - Unauthenticated or invalid JWT → disconnect immediately.
  - `technicianId` is **always** read from `socket.data.user.userId`, never from event payloads.
- **Rooms:**
  - `live-map`: join allowed only for `role === 'ADMIN' || role === 'CS'`. Technicians attempting to subscribe receive `ws_error` (`FORBIDDEN`).

## 2. Check-In Gating Seam (`WS-A`)

- `AttendanceService.isCheckedIn(userId: string): Promise<boolean>`
  - `AttendanceModule` resolves `workDate` via `ClockService` + `APP_TIMEZONE` (default `'Africa/Cairo'`).
  - Queries `attendance_records` directly via the unique index on `(user_id, work_date)` where `check_out_at IS NULL` (no Redis read-through cache, per [ADR 0002](../adr/0002-single-node-runtime-for-low-scale.md)).
  - `checkIn()`, `checkOut()`, and `override()` mutate `attendance_records` directly with zero cache-invalidation state to keep in sync.

## 3. Socket.io Events

### Client → Server (`TECHNICIAN` only): `location:ping`

```ts
export interface LocationPingPayloadDto {
  lat: number; // -90..90
  lng: number; // -180..180
  accuracyM?: number; // optional >= 0
  speedMps?: number; // optional >= 0
  recordedAt?: string; // informational only; server stamps serverReceivedAt
}
```

Server validation & processing:

1. Reject non-`TECHNICIAN` or invalid `lat`/`lng`.
2. Call `AttendanceService.isCheckedIn(userId)`. If `false`, reject with ack `{ ok: false, code: 'NOT_CHECKED_IN' }` and persist **nothing**.
3. Look up technician's active `IN_PROGRESS` ticket (if any) via a direct Drizzle query in the tracking/tickets module (e.g. `TicketsService.findActiveInProgressForTechnician(userId)`); no repository class (epic #176).
4. Stamp `serverTimestamp = new Date()`.
5. Upsert `technician_locations` (one current-location row per technician) and insert into `ticket_routes` (with `ticketId: activeTicket?.id ?? null`, `recordedAt: serverTimestamp`).
6. Broadcast `live-map:update` to the `live-map` room.

### Server → `live-map` Room (`ADMIN` / `CS`): `live-map:update`

```ts
export interface LiveTechnicianLocationDto {
  technicianId: string;
  name: string;
  lat: number;
  lng: number;
  activeTicketId: string | null;
  activeTicketNumber: string | null;
  isOnline: boolean; // checked in AND (now - updatedAt) <= GPS_OFFLINE_THRESHOLD_SEC (180s)
  isCheckedIn: boolean;
  lastUpdatedAt: string; // ISO 8601
}
```

## 4. Database Tables (`M3c`)

- **`technician_locations`**: `technicianId` (`uuid` PK FK → `users.id`), `lat` (`doublePrecision`), `lng` (`doublePrecision`), `accuracyM` (`doublePrecision` nullable), `activeTicketId` (`uuid` nullable), `updatedAt` (`timestamptz`).
- **`ticket_routes`**: `id` (`uuid` PK), `technicianId` (`uuid` FK → `users.id`), `ticketId` (`uuid` nullable FK → `tickets.id`), `lat` (`doublePrecision`), `lng` (`doublePrecision`), `recordedAt` (`timestamptz`). Indexes on `(ticketId, recordedAt)` and `(technicianId, recordedAt)` and `(recordedAt)`.

## 5. REST Endpoints (`TrackingController`, base `/tracking`)

| Method | Path                                | Roles         | Purpose                                                                                                            |
| :----- | :---------------------------------- | :------------ | :----------------------------------------------------------------------------------------------------------------- |
| `GET`  | `/tracking/live`                    | `ADMIN`, `CS` | Initial snapshot of `LiveTechnicianLocationDto[]` (evaluates `isOnline` against `GPS_OFFLINE_THRESHOLD_SEC = 180`) |
| `GET`  | `/tracking/tickets/:ticketId/route` | `ADMIN`, `CS` | Ordered `ticket_routes` points `{ lat, lng, recordedAt }[]` for a ticket                                           |

## 6. Retention & Config (OI-10 / OI-12)

- `GPS_PING_INTERVAL_SEC` (provisional default `30`, client-side emit interval per OI-10).
- `GPS_OFFLINE_THRESHOLD_SEC` (provisional default `180`).
- `GPS_RETENTION_DAYS` (locked default `90` days per OI-12 — **only** prunes raw `ticket_routes` GPS breadcrumb points used for route replay; customers, tickets, and ticket history are never deleted, so 365 days is unnecessary).
- Daily BullMQ `upsertJobScheduler` job on `tracking-cleanup` queue deletes `ticket_routes WHERE recorded_at < now() - interval '<GPS_RETENTION_DAYS> days'` (explicitly permitted under Constitution Principle IV's telemetry retention exception).
