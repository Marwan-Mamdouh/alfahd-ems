# Contract Card: `ping-schema` — Live GPS Tracking & Route History

- **Status:** Proposed — ready for WS-P freeze
- **Owner:** WS-D (co-designed with WS-A and WS-C)
- **Consumers:** M3c (`TrackingModule`), M3b intraday (`DispatchModule`), Web Live Map (`apps/web`), M5 mobile client
- **Governing docs:** [PLAN.md](../../PLAN.md) §2a, §3 M3c, OI-10, OI-12

---

## 1. Transport & Authentication

- **Framework:** `@nestjs/websockets` + `@nestjs/platform-socket.io` + `@socket.io/redis-adapter` using `ioredis` pub/sub clients.
- **Namespace:** `/tracking`
- **Authentication:** Socket.io handshake middleware verifies JWT from `socket.handshake.auth.token` (or `Authorization: Bearer <token>` header) using `JwtService` and attaches `{ userId, role }` to `socket.data.user`.
  - Unauthenticated or invalid JWT → disconnect immediately.
  - `technicianId` is **always** read from `socket.data.user.userId`, never from event payloads.
- **Rooms:**
  - `live-map`: join allowed only for `role === 'ADMIN' || role === 'CS'`. Technicians attempting to subscribe receive `ws_error` (`FORBIDDEN`).

## 2. Check-In Gating Seam (`WS-A`)

- `AttendanceService.isCheckedIn(userId: string): Promise<boolean>`
  - `AttendanceModule` imports `RedisModule` and resolves `workDate` via `ClockService` + `APP_TIMEZONE` (default `'Africa/Cairo'`).
  - Checks Redis key `attendance:checked-in:{userId}:{workDate}`.
  - Cache miss queries `attendance_records` for `(userId, workDate)` with `checkOutAt IS NULL` and caches result with TTL until end of local day (or short TTL e.g. 5 min if `false`).
  - `AttendanceService.checkIn()` sets key to `'1'`; `AttendanceService.checkOut()` deletes/updates key to `'0'`; **`AttendanceService.override()`** also invalidates/updates the key when modifying `checkOutAt` or `workDate` on today's record so manual overrides never leave stale cache state.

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
3. Look up technician's active `IN_PROGRESS` ticket (if any) via `TicketsRepository.findActiveInProgressForTechnician(userId)`.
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
- `GPS_RETENTION_DAYS` (provisional default `365` / 1 year, marked provisional per OI-12).
- Daily BullMQ `upsertJobScheduler` job on `tracking-cleanup` queue deletes `ticket_routes WHERE recorded_at < now() - interval '<GPS_RETENTION_DAYS> days'` (explicitly permitted under Constitution Principle IV's telemetry retention exception).
