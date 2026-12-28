# Feature Specification: Milestone M3c — Live GPS Tracking & Push Notifications

**Feature Directory**: `specs/009-m3c-tracking-notifications`  
**Stream & Wave**: `WS-D` (Marwan) · Wave 4 (schemas + check-in seam) & Wave 5 (gateway, live map, FCM)  
**Created**: 2026-12-11  
**Status**: Approved (Locked by `PLAN.md` + `docs/contracts/ping-schema.md` + `docs/contracts/push-payload.md`)  
**Source of Truth**: `PLAN.md` §1, §2a, §3 M3c, §4; `docs/adr/0002-single-node-runtime-for-low-scale.md`; `docs/contracts/phase-3-4-openapi-conventions.md`; `docs/contracts/ping-schema.md`; `docs/contracts/push-payload.md`

---

## Clarifications

### Session 2026-12-11
- Q: How is check-in gating checked without overloading Postgres on every ping? → A: `AttendanceService.isCheckedIn(userId)` is a direct indexed Postgres lookup on `(user_id, work_date)` with `check_out_at IS NULL` (`ClockService` + `APP_TIMEZONE` for `workDate`). No Redis cache: at <100 users/day the read costs a few indexed lookups per second and avoids midnight-TTL/invalidation drift (ADR 0002, epic #176 / #183).
- Q: How is online/offline status computed? → A: `isOnline = isCheckedIn && (now - lastUpdatedAt) <= GPS_OFFLINE_THRESHOLD_SEC` (default `180`s). Mobile client emits every `GPS_PING_INTERVAL_SEC` (provisional `30`s per OI-10).
- Q: How do local dev and CI run without Firebase credentials? → A: `PUSH_PROVIDER=fcm|noop` (`noop` allowed in dev/test; `fcm` + `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, and `FIREBASE_PRIVATE_KEY` required when `PUSH_PROVIDER=fcm` or `NODE_ENV=production`).
- Q: How does `ticket_routes` retention align with Constitution Principle IV? → A: Constitution v2.3.0 adds an explicit telemetry retention exception allowing scheduled BullMQ `DELETE` on `ticket_routes` older than `GPS_RETENTION_DAYS` (locked at `90` days per OI-12; applies only to raw GPS breadcrumb trails, never customers or ticket history).

---

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Authenticated Socket.io Gateway & Check-In Gated GPS Ingestion (Priority: P1)

As a checked-in field technician, my device sends periodic GPS pings over an authenticated Socket.io connection so live positions and per-ticket routes are recorded securely. The gateway is single-node by default (ADR 0002); `@socket.io/redis-adapter` is an opt-in config path only when running more than one API replica (which also requires sticky sessions at the load balancer).

**Why this priority**: P1 foundational realtime backbone required for live dispatch visibility, route history, and M3b intraday scoring.

**Independent Test**: Connect to `/tracking` with valid vs invalid JWTs, send `location:ping` while checked in vs not checked in (and after `AttendanceService.override()`), and verify `technician_locations`, `ticket_routes`, and `live-map:update` broadcasts.

**Acceptance Scenarios**:
1. **Given** a client connecting to `/tracking` without a valid JWT in handshake auth, **Then** the gateway immediately disconnects the socket.
2. **Given** an authenticated `TECHNICIAN` sending `location:ping` with a spoofed `technicianId` in payload, **Then** the server ignores the payload ID and uses `socket.data.user.userId` exclusively.
3. **Given** a `TECHNICIAN` who is **not** checked in today (or already checked out), **When** sending `location:ping`, **Then** the server returns `{ ok: false, code: 'NOT_CHECKED_IN' }` and persists nothing to `technician_locations` or `ticket_routes`.
4. **Given** a checked-in `TECHNICIAN` with an active `IN_PROGRESS` ticket, **When** sending valid `{ lat, lng }`, **Then** `technician_locations` is upserted, `ticket_routes` records a point stamped with the server timestamp and `ticketId`, and `live-map:update` is broadcast to the `live-map` room (single-node by default per ADR 0002; across instances via opt-in `@socket.io/redis-adapter` only when running `>1` API replica).

---

### User Story 2 - Live Map Snapshot, Route History & 90-Day Retention Cleanup (Priority: P1)

As CS or Admin, I view all technicians' live online/offline locations and inspect the route trail of any ticket, while old route data is bounded by a retention cleanup job.

**Why this priority**: P1 operational visibility and bounded telemetry storage (OI-12).

**Independent Test**: Query `GET /tracking/live` and `GET /tracking/tickets/:id/route` across `ADMIN`/`CS` vs `TECHNICIAN` roles, and run the `tracking-cleanup` BullMQ job against rows older than `GPS_RETENTION_DAYS`.

**Acceptance Scenarios**:
1. **Given** `ADMIN` or `CS` calling `GET /tracking/live`, **Then** each technician entry includes `technicianId, name, lat, lng, activeTicketId, activeTicketNumber, isOnline, isCheckedIn, lastUpdatedAt`, where `isOnline` is false if the last ping is older than `GPS_OFFLINE_THRESHOLD_SEC` (180s) or the technician checked out.
2. **Given** a `TECHNICIAN` trying to join the `live-map` WebSocket room or call `GET /tracking/live` or `GET /tracking/tickets/:id/route`, **Then** access is denied (`403` / `FORBIDDEN`).
3. **Given** `ticket_routes` rows older than `GPS_RETENTION_DAYS` (locked at `90` days per OI-12 for raw GPS breadcrumbs only; customers and ticket history are never deleted), **When** the daily BullMQ `upsertJobScheduler` cleanup job executes (under Constitution Principle IV's telemetry exception), **Then** expired rows are pruned cleanly in batches.

---

### User Story 3 - FCM Device Token Upsert & BullMQ Push Notifications (Priority: P1)

As a Technician, my Android device registers its FCM token idempotently so I receive background push notifications with deep links when my morning batch is confirmed, when an urgent ticket is assigned, or when a ticket is reassigned to/from me.

**Why this priority**: P1 field communication channel consumed by M3a reassignments and M3b batch confirmations.

**Independent Test**: Call `POST /notifications/device-tokens` and `DELETE /notifications/device-tokens/:deviceId`, verify upsert + soft-deactivation, enqueue >500 tokens, and verify FCM chunking and stale-token deactivation under mocked `firebase-admin` and `NoopPushProvider`.

**Acceptance Scenarios**:
1. **Given** an authenticated user calling `POST /notifications/device-tokens` twice with the same `(userId, deviceId)` and a rotated token, **Then** the existing `device_tokens` row is updated (`isActive = true`) with zero duplicate rows.
2. **Given** `NotificationsService.enqueuePush(...)` called on batch confirmation, urgent assign, or reassignment, **Then** jobs are enqueued on the BullMQ `notifications` queue (never blocking the HTTP request thread).
3. **Given** the notification worker running with `PUSH_PROVIDER=fcm` and `> 500` target tokens, **Then** it chunks calls to `sendEachForMulticast` at `<= 500` tokens per call and marks any token returning `messaging/registration-token-not-registered` or `messaging/invalid-registration-token` as `isActive = false`.
4. **Given** `PUSH_PROVIDER=noop` in local dev/CI tests, **Then** the worker completes without external network calls and logs the notification payload.

---

### Edge Cases

- An admin calls `AttendanceService.override()` to set `checkOutAt` or shift `workDate` for today: the change is visible immediately because `isCheckedIn` reads `attendance_records` directly, so subsequent pings return `NOT_CHECKED_IN` with no cache to invalidate.
- `location:ping` carries out-of-range `lat`/`lng` or missing credentials: socket rejects/disconnects without database writes.
- FCM multicast returns partial failures (`messaging/registration-token-not-registered` or `messaging/invalid-registration-token`): only failed tokens are deactivated (`isActive = false`), while valid deliveries succeed.

---

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST authenticate `/tracking` Socket.io handshakes via JWT, derive `technicianId` solely from `socket.data.user.userId`, run single-node by default (`@socket.io/redis-adapter` opt-in via config for >1 API replica only), and gate `location:ping` via `AttendanceService.isCheckedIn()` (direct indexed Postgres lookup; no Redis cache).
- **FR-002**: System MUST expose `GET /tracking/live` (`GPS_OFFLINE_THRESHOLD_SEC=180`), `GET /tracking/tickets/:ticketId/route`, and a daily BullMQ `tracking-cleanup` retention job (`GPS_RETENTION_DAYS=90`, OI-12 locked — raw `ticket_routes` breadcrumbs only, Constitution §IV telemetry exception) per [ping-schema.md](../../docs/contracts/ping-schema.md). REST endpoints use global `APP_GUARD` JWT authentication (`#178`) and explicit Swagger decorators per [phase-3-4-openapi-conventions.md](../../docs/contracts/phase-3-4-openapi-conventions.md) (`#180`). The `tracking-cleanup` worker MUST register via `workerProviders()` and shut down via `closeWorkerSafely()` (`apps/api/src/jobs/worker-providers.ts`, `#190`).
- **FR-003**: System MUST provide idempotent `POST /notifications/device-tokens` upsert, soft-deactivate `DELETE /notifications/device-tokens/:deviceId`, and BullMQ `notifications` worker (`PUSH_PROVIDER=fcm|noop`, chunked at `<= 500`, string `data` values) per [push-payload.md](../../docs/contracts/push-payload.md). REST endpoints use global `APP_GUARD` (`#178`) and follow [phase-3-4-openapi-conventions.md](../../docs/contracts/phase-3-4-openapi-conventions.md) (`#180`). The `notifications` worker MUST register via `workerProviders()` and shut down via `closeWorkerSafely()` (`apps/api/src/jobs/worker-providers.ts`, `#190`).

### Key Entities

- **Technician Location**: Latest coordinate snapshot per technician (`technician_locations`, upserted on valid ping).
- **Ticket Route**: Append-only telemetry trail (`ticket_routes`, tagged with active `IN_PROGRESS` `ticketId`, subject to 90-day retention cleanup; customers and ticket history are unaffected).
- **Device Token**: Soft-deactivated FCM registration per `(userId, deviceId)`.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% of unauthenticated handshakes and non-checked-in `location:ping` events are rejected with zero rows written to `technician_locations` or `ticket_routes`.
- **SC-002**: Single-node Socket.io broadcasts, the adapter-selection default (no Redis adapter unless the opt-in flag is set) and >500-token FCM batching execute cleanly in automated tests on the PGLite harness (#177) without external Redis/Firebase services required in CI.

---

## Bad Shape — Reject If

- `technicianId` trusted from WebSocket payload instead of JWT handshake identity.
- `@socket.io/redis-adapter` made mandatory or enabled by default on a single node, or a Redis check-in cache reintroduced (ADR 0002).
- GPS pings persisted when the technician is not actively checked in.
- Unbounded `ticket_routes` growth with no retention cleanup scheduler.
- Duplicate `device_tokens` rows per `(userId, deviceId)`, or bulk pushes sent synchronously on the HTTP thread.
