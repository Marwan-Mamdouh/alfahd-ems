# Feature Specification: Milestone M3c — Live GPS Tracking & Push Notifications

**Feature Directory**: `specs/009-m3c-tracking-notifications`  
**Stream & Wave**: `WS-D` (Marwan) · Wave 4 (schemas + check-in seam) & Wave 5 (gateway, live map, FCM)  
**Created**: 2026-12-11  
**Status**: Approved (Locked by `PLAN.md` + `docs/contracts/ping-schema.md` + `docs/contracts/push-payload.md`)  
**Source of Truth**: `PLAN.md` §1, §2a, §3 M3c, §4; `docs/contracts/ping-schema.md`; `docs/contracts/push-payload.md`

---

## Clarifications

### Session 2026-12-11
- Q: How is check-in gating checked without overloading Postgres on every ping? → A: `AttendanceService.isCheckedIn(userId)` backed by a Redis key invalidated on `checkIn()` and `checkOut()`.
- Q: How is online/offline status computed? → A: `isOnline = isCheckedIn && (now - lastUpdatedAt) <= GPS_OFFLINE_THRESHOLD_SEC` (default `180`s).
- Q: How do local dev and CI run without Firebase credentials? → A: `PUSH_PROVIDER=fcm|noop` (`noop` allowed in dev/test; `fcm` + service account credentials required when `NODE_ENV=production`).

---

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Authenticated Socket.io Gateway & Check-In Gated GPS Ingestion (Priority: P1)

As a checked-in field technician, my device sends periodic GPS pings over an authenticated Socket.io connection using the Redis adapter so live positions and per-ticket routes are recorded securely across API instances.

**Acceptance Scenarios**:
1. **Given** a client connecting to `/tracking` without a valid JWT in handshake auth, **Then** the gateway immediately disconnects the socket.
2. **Given** an authenticated `TECHNICIAN` sending `location:ping` with a spoofed `technicianId` in payload, **Then** the server ignores the payload ID and uses `socket.data.user.userId` exclusively.
3. **Given** a `TECHNICIAN` who is **not** checked in today (or already checked out), **When** sending `location:ping`, **Then** the server returns `{ ok: false, code: 'NOT_CHECKED_IN' }` and persists nothing to `technician_locations` or `ticket_routes`.
4. **Given** a checked-in `TECHNICIAN` with an active `IN_PROGRESS` ticket, **When** sending valid `{ lat, lng }`, **Then** `technician_locations` is upserted, `ticket_routes` records a point stamped with the server timestamp and `ticketId`, and `live-map:update` is broadcast to the `live-map` room across instances via `@socket.io/redis-adapter`.

---

### User Story 2 - Live Map Snapshot, Route History & 90-Day Retention Cleanup (Priority: P1)

As CS or Admin, I view all technicians' live online/offline locations and inspect the route trail of any ticket, while old route data is bounded by a retention cleanup job.

**Acceptance Scenarios**:
1. **Given** `ADMIN` or `CS` calling `GET /tracking/live`, **Then** each technician entry includes `technicianId, name, lat, lng, activeTicketId, activeTicketNumber, isOnline, isCheckedIn, lastUpdatedAt`, where `isOnline` is false if the last ping is older than `GPS_OFFLINE_THRESHOLD_SEC` (180s) or the technician checked out.
2. **Given** a `TECHNICIAN` trying to join the `live-map` WebSocket room or call `GET /tracking/live` or `GET /tracking/tickets/:id/route`, **Then** access is denied (`403` / `FORBIDDEN`).
3. **Given** `ticket_routes` rows older than `GPS_RETENTION_DAYS` (provisional `90` days, OI-12), **When** the daily BullMQ `upsertJobScheduler` cleanup job executes, **Then** expired rows are deleted cleanly in batches.

---

### User Story 3 - FCM Device Token Upsert & BullMQ Push Notifications (Priority: P1)

As a Technician, my Android device registers its FCM token idempotently so I receive background push notifications with deep links when my morning batch is confirmed, when an urgent ticket is assigned, or when a ticket is reassigned to/from me.

**Acceptance Scenarios**:
1. **Given** an authenticated user calling `POST /notifications/device-tokens` twice with the same `(userId, deviceId)` and a rotated token, **Then** the existing `device_tokens` row is updated (`isActive = true`) with zero duplicate rows.
2. **Given** `NotificationsService.enqueuePush(...)` called on batch confirmation, urgent assign, or reassignment, **Then** jobs are enqueued on the BullMQ `notifications` queue (never blocking the HTTP request thread).
3. **Given** the notification worker running with `PUSH_PROVIDER=fcm` and `> 500` target tokens, **Then** it chunks calls to `sendEachForMulticast` at `<= 500` tokens per call and marks any token returning `messaging/registration-token-not-registered` or `messaging/invalid-registration-token` as `isActive = false`.
4. **Given** `PUSH_PROVIDER=noop` in local dev/CI tests, **Then** the worker completes without external network calls and logs the notification payload.

---

## Bad Shape — Reject If

- `technicianId` trusted from WebSocket payload instead of JWT handshake identity.
- Socket.io configured without `@socket.io/redis-adapter`.
- GPS pings persisted when the technician is not actively checked in.
- Unbounded `ticket_routes` growth with no retention cleanup scheduler.
- Duplicate `device_tokens` rows per `(userId, deviceId)`, or bulk pushes sent synchronously on the HTTP thread.
