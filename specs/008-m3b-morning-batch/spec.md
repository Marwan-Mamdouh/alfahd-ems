# Feature Specification: Milestone M3b — Morning Batch, Intraday & Redistribution Dispatch

**Feature Directory**: `specs/008-m3b-morning-batch`  
**Stream & Wave**: `WS-C` (Ahmed) + `WS-P` (Marwan, algorithm pair & contract freeze) · Wave 4 (morning/redistribution) & Wave 5 (intraday)  
**Created**: 2026-12-11  
**Status**: Approved (Locked by `PLAN.md`, `ADR 0001`, `docs/contracts/suggestion-contract.md`)  
**Source of Truth**: `PLAN.md` §3 M3b, §4; `docs/adr/0001-assignment-is-suggest-then-confirm.md`; `docs/contracts/suggestion-contract.md`; `GLOSSARY.md`

---

## Clarifications

### Session 2026-12-11
- Q: How is installation bonus fairness measured? → A: By cumulative `COMPLETED` `INSTALLATION` tickets in the current `Africa/Cairo` calendar month (equal weight per installation). Bonus/payroll calculation is out of scope; batch records monthly counts and reports/audit trails cover overrides.
- Q: Which days and time does the morning batch run? → A: Configurable weekdays (`dispatch.morning_batch` in `system_settings`, default Sun–Thu `08:00` `Africa/Cairo`, editable by `ADMIN` via web UI and audited). Runs on pending tickets created yesterday or still open.
- Q: Why does morning eligibility exclude check-in while intraday/redistribution require check-in? → A: Morning batch runs while technicians are at warehouses before check-in (cutoff 09:00); intraday and mid-day redistribution run during active field hours.
- Q: How are intraday tickets handled? → A: Behind `ENABLE_INTRADAY_SUGGESTIONS`, after M3c ping ingestion: compute `distanceKm + activeLoad * loadPenaltyKm` (default `3` km/ticket) from live GPS (≤180s, warehouse fallback) for checked-in eligible technicians, creating one `PROPOSED` suggestion for CS confirmation.

---

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Configurable Weekday Morning Batch Scheduler & Settings (Priority: P1)

As an Admin, I configure the morning batch run time, active weekdays, enabled flag, daily ticket cap, and load penalty from the admin settings API/UI so dispatch aligns with company workdays without code changes.

**Acceptance Scenarios**:
1. **Given** an authenticated `ADMIN`, **When** updating `PATCH /dispatch/settings/morning-batch` with `{ cronTime: "08:15", weekdays: [0,1,2,3,4], enabled: true, dailyCap: 8, loadPenaltyKm: 3, reason: "..." }`, **Then** `system_settings` updates, `system_setting_history` logs the change, and BullMQ `upsertJobScheduler` updates the recurring schedule (`tz: 'Africa/Cairo'`).
2. **Given** a non-`ADMIN` (`CS` or `TECHNICIAN`), **When** calling `PATCH /dispatch/settings/morning-batch`, **Then** `403 Forbidden` is returned.

---

### User Story 2 - 4-Rule Morning Batch Suggestion Algorithm (Priority: P1)

As CS, I review a daily morning batch of assignment suggestions that fairly distributes installations for bonus equity, balances overall ticket load, and clusters each technician's route geographically—without notifying anyone until I confirm.

**Acceptance Scenarios**:
1. **Given** 2 eligible `ACTIVE` technicians (Tech A with 2 completed installations this month, Tech B with 5) and 2 `PENDING` `INSTALLATION` tickets with customer GPS, **When** the morning batch runs (`cron` or `POST /dispatch/batches/morning/run`), **Then** Tech A receives priority for the installation tickets until monthly installation counts equalize, before total load and cluster centroid distance break ties.
2. **Given** a technician with `status = ON_LEAVE` or `INACTIVE`, or already at `dailyCap`, **When** the morning batch runs, **Then** they receive zero suggestions.
3. **Given** a `PENDING` ticket whose customer has no `gpsLat`/`gpsLng`, **When** the morning batch runs, **Then** the ticket stays `PENDING` and appears in `batch.unplacedTicketIds`.
4. **Given** a freshly generated `assignment_batches` run, **Then** **zero** push notifications are sent (`NotificationsService.enqueuePush` is NOT called).
5. **Given** each batch run, **Then** `technicianSnapshots` persists every eligible technician's monthly completed installation count and active load at run time.

---

### User Story 3 - CS Review, Confirm, Override & Manual Superseding (Priority: P1)

As CS, I confirm, override (with a mandatory reason), or reject suggested assignments, and manually assign/reassign at any time so technicians receive work and pushes only after human sign-off.

**Acceptance Scenarios**:
1. **Given** a `PROPOSED` batch, **When** CS calls `POST /dispatch/batches/:id/confirm`, **Then** confirmed suggestions call M3a assignment atomically, mark suggestions `CONFIRMED`, and enqueue `BATCH_CONFIRMED` (plus `URGENT_ASSIGNED` if `URGENT`) push jobs via BullMQ.
2. **Given** CS overriding a suggestion to a different technician without `overrideReason`, **Then** `400 Bad Request` is returned.
3. **Given** a ticket with an open `PROPOSED` suggestion, **When** CS manually assigns or cancels it directly via M3a (`POST /tickets/:id/assign` or `/cancel`), **Then** the open suggestion is marked `SUPERSEDED` in the same transaction.
4. **Given** open suggestions left unconfirmed for hours/days, **Then** no background job ever auto-confirms or expires them by timeout.

---

### User Story 4 - Bulk Mid-Day Technician Redistribution (Priority: P1)

As CS or Admin, when a technician cannot continue working mid-day and is marked `ON_LEAVE`, I preview redistribution suggestions for their open tickets across checked-in working technicians and confirm them.

**Acceptance Scenarios**:
1. **Given** Tech A has 2 `ASSIGNED` and 1 `IN_PROGRESS` tickets and is marked `ON_LEAVE`, **When** calling `POST /dispatch/redistribute/:technicianId/preview`, **Then** a `REDISTRIBUTION` batch is created proposing checked-in eligible replacements without mutating the tickets yet.
2. **Given** CS confirms the redistribution batch, **Then** each ticket transitions via M3a reassign (`IN_PROGRESS → ASSIGNED` with `startedAt` cleared, IP preserved) and both Tech A (`TICKET_REASSIGNED_OUT`) and the new technicians (`TICKET_REASSIGNED_IN`) are notified.

---

### User Story 5 - Intraday Nearest + Load-Aware Suggestion (Priority: P2, Wave 5 Post-M3c)

As CS, when a ticket is created during active work hours (`WORK_HOURS_START`–`WORK_HOURS_END`), I see a one-click suggestion for the best checked-in technician balancing proximity and load.

**Acceptance Scenarios**:
1. **Given** `ENABLE_INTRADAY_SUGGESTIONS=true`, current time within work hours, and customer GPS present, **When** a `PENDING` ticket is created, **Then** the system scores checked-in eligible technicians using `distanceKm + activeLoad * loadPenaltyKm` (from live ping ≤180s, else warehouse) and creates 1 `PROPOSED` `INTRADAY` suggestion without notifying anyone.
2. **Given** creation outside work hours, missing customer GPS, or no checked-in technician under cap, **Then** no suggestion is created and the ticket stays `PENDING`.

---

## Bad Shape — Reject If

- An undefined balancing heuristic, or daily ticket count used alone without monthly installation equity.
- Any push notification fired when generating morning, intraday, or redistribution suggestions.
- Cron schedule hardcoded as settled instead of read from `system_settings` / OI-05 config.
- Suggestions auto-confirmed after a timeout (violates SoW §6 and ADR 0001).
- Reassignment notifies only the new technician.
