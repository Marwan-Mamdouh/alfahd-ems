# Feature Specification: Milestone M3b — Morning Batch, Intraday & Redistribution Dispatch

**Feature Directory**: `specs/008-m3b-morning-batch`  
**Stream & Wave**: `WS-C` (Ahmed) + `WS-P` (Marwan, algorithm pair & contract freeze) · Wave 4 (morning/redistribution) & Wave 5 (intraday)  
**Created**: 2026-12-11  
**Status**: Approved (Locked by `PLAN.md`, `ADR 0001`, `docs/contracts/suggestion-contract.md`)  
**Source of Truth**: `PLAN.md` §3 M3b, §4; `docs/adr/0001-assignment-is-suggest-then-confirm.md`; `docs/contracts/suggestion-contract.md`; `docs/contracts/phase-3-4-openapi-conventions.md`; `GLOSSARY.md`

---

## Clarifications

### Session 2026-12-11
- Q: How is installation bonus fairness measured? → A: By cumulative `COMPLETED` `INSTALLATION` tickets in the current `Africa/Cairo` calendar month (equal weight per installation). Bonus/payroll calculation is out of scope; batch records monthly counts and reports/audit trails cover overrides.
- Q: Which days and time does the morning batch run? → A: Configurable weekdays (`dispatch.morning_batch` in `system_settings`, default Sun–Thu `08:00` `Africa/Cairo`, editable by `ADMIN` via web UI and audited). Runs on all open `PENDING` tickets regardless of creation date.
- Q: Why does morning eligibility exclude check-in while intraday/redistribution require check-in? → A: Morning batch runs while technicians are at warehouses before check-in (cutoff 09:00); intraday and mid-day redistribution run during active field hours. Technicians missing `assignedWarehouseId` or warehouse GPS are excluded like `ON_LEAVE`.
- Q: How do multi-warehouse territories and cluster centroids work? → A: Nearest-warehouse-first with spillover (match customer to nearest active warehouse with >= 1 eligible technician under `dailyCap`, spilling over only if full); cluster anchor uses `assignedWarehouse` GPS only at 0 batch tickets and **ticket-only** centroid once >= 1 batch ticket is assigned.
- Q: How are intraday tickets handled? → A: Behind `ENABLE_INTRADAY_SUGGESTIONS`, after M3c ping ingestion (`WORK_HOURS_START=09:00` to `WORK_HOURS_END=17:00` in `APP_TIMEZONE=Africa/Cairo`): compute `distanceKm + activeLoad * loadPenaltyKm` (default `3` km/ticket) from live GPS (<=180s, warehouse fallback) for checked-in eligible technicians, creating one `PROPOSED` suggestion for CS confirmation.

---

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Configurable Weekday Morning Batch Scheduler & Settings (Priority: P1)

As an Admin, I configure the morning batch run time, active weekdays, enabled flag, daily ticket cap, and load penalty from the admin settings API/UI so dispatch aligns with company workdays without code changes.

**Why this priority**: P1 foundational configuration (`system_settings` + BullMQ `upsertJobScheduler`) required before automated or manual batch runs execute.

**Independent Test**: Call `GET /dispatch/settings/morning-batch` and `PATCH /dispatch/settings/morning-batch` as `ADMIN` vs `CS`/`TECHNICIAN`, verifying `system_setting_history` rows and BullMQ scheduler re-upsert.

**Acceptance Scenarios**:
1. **Given** an authenticated `ADMIN`, **When** updating `PATCH /dispatch/settings/morning-batch` with `{ cronTime: "08:15", weekdays: [0,1,2,3,4], enabled: true, dailyCap: 8, loadPenaltyKm: 3, reason: "..." }`, **Then** `system_settings` updates, `system_setting_history` logs the change, and BullMQ `upsertJobScheduler` updates the recurring schedule (`tz: 'Africa/Cairo'`).
2. **Given** a non-`ADMIN` (`CS` or `TECHNICIAN`), **When** calling `PATCH /dispatch/settings/morning-batch`, **Then** `403 Forbidden` is returned.

---

### User Story 2 - 4-Rule Morning Batch Suggestion Algorithm (Priority: P1)

As CS, I review a daily morning batch of assignment suggestions that fairly distributes installations for bonus equity, balances overall ticket load, and clusters each technician's route geographically—without notifying anyone until I confirm.

**Why this priority**: P1 core dispatch engine protecting monthly installation bonus fairness and route efficiency.

**Independent Test**: Seed technicians across warehouses with differing monthly completed installation counts, load, and missing-warehouse edge cases, trigger `POST /dispatch/batches/morning/run`, and assert suggestions, `unplacedTicketIds`, `technicianSnapshots`, and zero `enqueuePush` calls.

**Acceptance Scenarios**:
1. **Given** 2 eligible `ACTIVE` technicians at the customer's nearest warehouse (Tech A with 2 completed installations this month, Tech B with 5) and 2 `PENDING` `INSTALLATION` tickets with customer GPS, **When** the morning batch runs (`cron` or `POST /dispatch/batches/morning/run`), **Then** Tech A receives priority for the installation tickets until monthly installation counts equalize, before total load and ticket-only cluster centroid distance break ties.
2. **Given** a technician with `status = ON_LEAVE` or `INACTIVE`, missing `assignedWarehouseId`/warehouse GPS, or already at `dailyCap`, **When** the morning batch runs, **Then** they receive zero suggestions.
3. **Given** all eligible technicians at the customer's nearest warehouse are at `dailyCap` or unavailable, **When** the morning batch runs, **Then** the ticket spills over to eligible technicians at the next nearest active warehouse with valid GPS.
4. **Given** a `PENDING` ticket whose customer has no `gpsLat`/`gpsLng`, **When** the morning batch runs, **Then** the ticket stays `PENDING` and appears in `batch.unplacedTicketIds`.
5. **Given** a freshly generated `assignment_batches` run, **Then** **zero** push notifications are sent (`NotificationsService.enqueuePush` is NOT called), and `technicianSnapshots` persists every eligible technician's monthly completed installation count and active load at run time.

---

### User Story 3 - CS Review, Confirm, Override & Manual Superseding (Priority: P1)

As CS, I confirm, override (with a mandatory reason), or reject suggested assignments, and manually assign/reassign at any time so technicians receive work and pushes only after human sign-off.

**Why this priority**: P1 enforcement of `ADR 0001` (suggest-then-confirm, never auto-assign).

**Independent Test**: Confirm, override (with and without `overrideReason`), reject, and directly assign/cancel tickets with open `PROPOSED` suggestions to verify `CONFIRMED`/`REJECTED`/`SUPERSEDED` transitions and BullMQ push enqueueing.

**Acceptance Scenarios**:
1. **Given** a `PROPOSED` batch, **When** CS calls `POST /dispatch/batches/:id/confirm`, **Then** confirmed suggestions call M3a assignment atomically, mark suggestions `CONFIRMED`, and enqueue `BATCH_CONFIRMED` (plus `URGENT_ASSIGNED` if `URGENT`) push jobs via BullMQ.
2. **Given** CS overriding a suggestion to a different technician without `overrideReason`, **Then** `400 Bad Request` is returned.
3. **Given** a ticket with an open `PROPOSED` suggestion, **When** CS manually assigns or cancels it directly via M3a (`POST /tickets/:id/assign` or `/cancel`), **Then** the open suggestion is marked `SUPERSEDED` in the same transaction.
4. **Given** open suggestions left unconfirmed for hours/days, **Then** no background job ever auto-confirms or expires them by timeout.

---

### User Story 4 - Bulk Mid-Day Technician Redistribution (Priority: P1)

As CS or Admin, when a technician cannot continue working mid-day and is marked `ON_LEAVE`, I preview redistribution suggestions for their open tickets across checked-in working technicians and confirm them.

**Why this priority**: P1 operational continuity when field staff become unavailable mid-shift.

**Independent Test**: Call `POST /dispatch/redistribute/:technicianId/preview` and `POST /dispatch/batches/:id/confirm`, verifying tickets remain untouched on preview and transition (`IN_PROGRESS → ASSIGNED`, `startedAt` cleared, IP preserved, both technicians notified) on confirm.

**Acceptance Scenarios**:
1. **Given** Tech A has 2 `ASSIGNED` and 1 `IN_PROGRESS` tickets and is marked `ON_LEAVE`, **When** calling `POST /dispatch/redistribute/:technicianId/preview`, **Then** a `REDISTRIBUTION` batch is created proposing checked-in eligible replacements without mutating the tickets yet.
2. **Given** CS confirms the redistribution batch, **Then** each ticket transitions via M3a reassign (`IN_PROGRESS → ASSIGNED` with `startedAt` cleared, IP preserved) and both Tech A (`TICKET_REASSIGNED_OUT`) and the new technicians (`TICKET_REASSIGNED_IN`) are notified.

---

### User Story 5 - Intraday Nearest + Load-Aware Suggestion (Priority: P2, Wave 5 Post-M3c)

As CS, when a ticket is created during active work hours (`WORK_HOURS_START`–`WORK_HOURS_END`, default `09:00`–`17:00` `Africa/Cairo`), I see a one-click suggestion for the best checked-in technician balancing proximity and load.

**Why this priority**: P2 Wave 5 enhancement gated on M3c live GPS ping ingestion.

**Independent Test**: Create a `PENDING` ticket with `ENABLE_INTRADAY_SUGGESTIONS=true` inside vs outside work hours with checked-in technicians having fresh vs stale GPS pings.

**Acceptance Scenarios**:
1. **Given** `ENABLE_INTRADAY_SUGGESTIONS=true`, current time within work hours, and customer GPS present, **When** a `PENDING` ticket is created, **Then** the system scores checked-in eligible technicians using `distanceKm + activeLoad * loadPenaltyKm` (from live ping ≤180s, else warehouse) and creates 1 `PROPOSED` `INTRADAY` suggestion without notifying anyone.
2. **Given** creation outside work hours, missing customer GPS, or no checked-in technician under cap, **Then** no suggestion is created and the ticket stays `PENDING`.

---

### Edge Cases

- Technician has `assignedWarehouseId = null` or warehouse has `gpsLat/gpsLng = null`: excluded from morning, intraday, and redistribution batches just like `ON_LEAVE`.
- Ticket already has a `PROPOSED` suggestion when CS calls `POST /tickets/:id/assign` or `/cancel`: open suggestion transitions to `SUPERSEDED` in the same transaction; partial unique index prevents >1 `PROPOSED` suggestion per ticket.
- All technicians at all active warehouses are at `dailyCap` or `ON_LEAVE`: excess tickets remain `PENDING` and appear in `batch.unplacedTicketIds`.

---

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST persist `dispatch.morning_batch` in `system_settings`, log updates in `system_setting_history`, and update the BullMQ `upsertJobScheduler` (`tz: APP_TIMEZONE`). The morning-batch BullMQ worker MUST register via `workerProviders()` and shut down via `closeWorkerSafely()` (`apps/api/src/jobs/worker-providers.ts`, `#190`). Endpoints rely on global `APP_GUARD` JWT authentication (`#178`) and explicit Swagger decorators per [phase-3-4-openapi-conventions.md](../../docs/contracts/phase-3-4-openapi-conventions.md) (`#180`).
- **FR-002**: System MUST run the 4-rule morning batch across all open `PENDING` tickets per [suggestion-contract.md](../../docs/contracts/suggestion-contract.md) §3A (nearest-warehouse-first with spillover, monthly installation equity, overall load balance, ticket-only centroid after first ticket) without notifying technicians. Technician account + warehouse eligibility MUST use the canonical `isEligibleTechnician(user, { requireWarehouse: true })` predicate (`apps/api/src/users/user-eligibility.ts`, `#182`), layered with warehouse GPS, `dailyCap`, and (for intraday/redistribution) `AttendanceService.isCheckedIn()`.
- **FR-003**: System MUST enforce `ADR 0001` suggest-then-confirm across morning, intraday, and redistribution flows (`CONFIRMED`, `REJECTED`, `SUPERSEDED`, mandatory `overrideReason`, zero timeout auto-confirm), dispatching `BATCH_CONFIRMED`, `URGENT_ASSIGNED`, and `TICKET_REASSIGNED_*` pushes only upon CS confirmation.
- **FR-004**: System MUST provide bulk `REDISTRIBUTION` preview/confirm and feature-flagged `INTRADAY` suggestions (`ENABLE_INTRADAY_SUGGESTIONS`, `WORK_HOURS_START=09:00`, `WORK_HOURS_END=17:00`).

### Key Entities

- **System Settings & History**: Dynamic dispatch config (`dispatch.morning_batch`) and immutable audit log.
- **Assignment Batch**: Run snapshot (`MORNING | INTRADAY | REDISTRIBUTION`), technician monthly install counts, and `unplacedTicketIds`.
- **Assignment Suggestion**: Proposed `(ticket -> technician)` pairing (`PROPOSED | CONFIRMED | REJECTED | SUPERSEDED`) with score metadata and override audit.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Morning batch equalizes monthly `COMPLETED` `INSTALLATION` counts across eligible technicians within the nearest warehouse before load and proximity tie-breakers apply.
- **SC-002**: Zero `NotificationsService.enqueuePush` calls occur during batch generation, intraday scoring, or redistribution preview.
- **SC-003**: Manual assignment or cancellation supersedes any open `PROPOSED` suggestion atomically in 100% of test cases.
- **SC-004**: Automated unit and E2E dispatch tests run on the shared in-memory PGLite harness (`#177`) with real Drizzle migrations and zero Docker dependency.

---

## Bad Shape — Reject If

- An undefined balancing heuristic, or daily ticket count used alone without monthly installation equity.
- Any push notification fired when generating morning, intraday, or redistribution suggestions.
- Cron schedule hardcoded as settled instead of read from `system_settings` / OI-05 config.
- Suggestions auto-confirmed after a timeout (violates SoW §6 and ADR 0001).
- Reassignment notifies only the new technician.
- `RepositoryService` / `BaseRepository` facade reintroduced or ad-hoc technician eligibility checks duplicating `apps/api/src/users/user-eligibility.ts`.
