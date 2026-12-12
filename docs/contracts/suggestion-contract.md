# Contract Card: `suggestion-contract` — Morning Batch, Intraday & Redistribution Suggestions

- **Status:** Proposed — ready for WS-P freeze
- **Owner:** WS-P / WS-C
- **Consumers:** M3b (`DispatchModule`), Web dashboard (`apps/web`), M3a (`TicketsService` superseding & reassignment hooks)
- **Governing docs:** [ADR 0001](../adr/0001-assignment-is-suggest-then-confirm.md), [PLAN.md](../../PLAN.md) §3 M3b, [GLOSSARY.md](../../GLOSSARY.md)

---

## 1. Shared Enums (`packages/types/src/index.ts`)

```ts
export const ASSIGNMENT_BATCH_TYPES = [
  "MORNING",
  "INTRADAY",
  "REDISTRIBUTION",
] as const;
export type AssignmentBatchType = (typeof ASSIGNMENT_BATCH_TYPES)[number];

export const ASSIGNMENT_BATCH_STATUSES = [
  "DRAFT",
  "PARTIAL",
  "COMPLETED",
] as const;
export type AssignmentBatchStatus = (typeof ASSIGNMENT_BATCH_STATUSES)[number];

export const ASSIGNMENT_SUGGESTION_STATUSES = [
  "PROPOSED",
  "CONFIRMED",
  "REJECTED",
  "SUPERSEDED",
] as const;
export type AssignmentSuggestionStatus =
  (typeof ASSIGNMENT_SUGGESTION_STATUSES)[number];
```

## 2. Database Schema (`M3b`)

- **`system_settings`** (created M3b, extended M4b):
  - `id` (uuid PK), `key` (`varchar(100)` unique notNull), `value` (`jsonb` notNull), `updatedBy` (`uuid` FK → `users.id`), `updatedAt` (`timestamptz`).
  - `system_setting_history`: `id`, `settingKey`, `previousValue` (`jsonb`), `newValue` (`jsonb`), `changedBy` (`uuid` FK → `users.id`), `reason` (`text`), `createdAt`.
  - M3b setting key `dispatch.morning_batch`:
    ```ts
    export interface MorningBatchSettingsDto {
      enabled: boolean; // default true
      cronTime: string; // HH:mm in Africa/Cairo, default '08:00' (provisional, OI-05)
      weekdays: number[]; // 0=Sun..6=Sat; default [0,1,2,3,4] (Sun-Thu Egypt workweek, configurable)
      dailyCap: number; // default 8 (provisional)
      loadPenaltyKm: number; // default 3 (provisional, used by intraday score)
    }
    ```
- **`assignment_batches`**:
  - `id` (uuid PK), `type` (`assignment_batch_type`), `status` (`assignment_batch_status`), `runDate` (`date` notNull), `triggeredBy` (`uuid` nullable FK → `users.id`, null = cron), `technicianSnapshots` (`jsonb` — `{ [techId]: { monthlyCompletedInstalls, activeLoadAtRun, warehouseId } }`), `unplacedTicketIds` (`jsonb` `string[]`), `createdAt`, `updatedAt`.
- **`assignment_suggestions`**:
  - `id` (uuid PK), `batchId` (`uuid` FK → `assignment_batches.id` cascade), `ticketId` (`uuid` FK → `tickets.id`), `suggestedTechnicianId` (`uuid` FK → `users.id`), `confirmedTechnicianId` (`uuid` nullable FK → `users.id`), `status` (`assignment_suggestion_status`, default `'PROPOSED'`), `scoreDetails` (`jsonb`: `{ rule, monthlyInstalls, activeLoad, distanceKm, warehouseFallback }`), `overrideReason` (`text` nullable), `decidedBy` (`uuid` nullable FK → `users.id`), `decidedAt` (`timestamptz` nullable), `createdAt`.
  - Partial unique index: at most one `PROPOSED` suggestion per `ticket_id` (`WHERE status = 'PROPOSED'`).

## 3. Algorithms

### A. Morning Batch (`type = 'MORNING'`)

1. **Ticket scope:** all open `tickets.status = 'PENDING'` regardless of creation date, ordered by `priority` (`URGENT > HIGH > MEDIUM > LOW`), then `type === 'INSTALLATION'` first (so equity runs before generic fills), then `createdAt ASC`. Tickets whose customer lacks `gpsLat`/`gpsLng` are placed in `unplacedTicketIds` and stay `PENDING`.
2. **Rule 1 — Eligibility & Warehouse Zone Scoping:**
   - Eligible technician: `role = 'TECHNICIAN'`, `status = 'ACTIVE'`, `isActive = true`, `(activeTicketsCount + batchAssignedCount) < settings.dailyCap`, AND has a non-null `assignedWarehouseId` whose warehouse (`warehouses.gpsLat`, `warehouses.gpsLng`) has non-null coordinates. Technicians missing `assignedWarehouseId` or warehouse GPS are excluded from batches just like `ON_LEAVE`. **Check-in is NOT required** (batch runs before check-in).
   - **Nearest-warehouse-first with spillover:** For each ticket (with customer GPS), rank active warehouses that have valid `(gpsLat, gpsLng)` by Haversine distance to the customer. Restrict candidate technicians to the **nearest warehouse** that has `>= 1` eligible technician under `dailyCap`; spill over to the next nearest warehouse only if all eligible technicians at the nearer warehouse are unavailable or at `dailyCap`.
3. **Rule 2 — Monthly Installation Equity (for `INSTALLATION` tickets, within the scoped warehouse):** pick from candidate technicians minimizing `(monthlyCompletedInstalls + batchInstallCount)`, where `monthlyCompletedInstalls` counts `COMPLETED` `INSTALLATION` tickets for that technician in the current `APP_TIMEZONE` (`Africa/Cairo`) calendar month. Equal weight per installation.
4. **Rule 3 — Overall Load Balance:** among candidates tied on Rule 2 (or for non-installation tickets), minimize `(activeTicketsCount + batchTotalCount)` where active = `ASSIGNED` + `IN_PROGRESS`.
5. **Rule 4 — Proximity Clustering:** among candidates still tied, minimize Haversine distance (km) from the technician's cluster anchor:
   - **0 batch tickets assigned so far:** use the technician's `assignedWarehouse` coordinates `(warehouses.gpsLat, warehouses.gpsLng)`.
   - **>= 1 batch tickets assigned so far:** use the **ticket-only** arithmetic mean `(avgLat, avgLng)` of the tickets already suggested to that technician in this batch (excluding the warehouse coordinate so distant neighborhoods stay tightly clustered).
6. **Zero notifications:** creating `PROPOSED` suggestions notifies **nobody**.

### B. Intraday Suggestion (`type = 'INTRADAY'`, behind `ENABLE_INTRADAY_SUGGESTIONS=true`)

- Env vars (`apps/api/src/config/env.validation.ts`): `ENABLE_INTRADAY_SUGGESTIONS` (`'true' | 'false'`, default `'false'`), `WORK_HOURS_START` (`HH:mm`, default `'09:00'`), `WORK_HOURS_END` (`HH:mm`, default `'17:00'`), evaluated in `APP_TIMEZONE` (`Africa/Cairo`).
- Triggered when a `PENDING` ticket is created during `[WORK_HOURS_START, WORK_HOURS_END]` and has customer GPS.
- **Eligibility:** `ACTIVE`, `isActive = true`, **checked in today** (`AttendanceService.isCheckedIn`), `activeTicketsCount < dailyCap`, and non-null `assignedWarehouseId` with valid `(gpsLat, gpsLng)`.
- **Distance:** Haversine from technician's last live ping (`technician_locations` with `updatedAt` within `GPS_OFFLINE_THRESHOLD_SEC = 180`), falling back to `assignedWarehouse` `(gpsLat, gpsLng)` if stale/missing.
- **Composite score:** `score = distanceKm + activeLoad * loadPenaltyKm` (default `loadPenaltyKm = 3`). Lowest score wins; creates 1 `PROPOSED` suggestion (notifies nobody).

### C. Bulk Technician Redistribution (`type = 'REDISTRIBUTION'`)

- Triggered when CS/Admin previews redistribution for a technician marked `ON_LEAVE` or unavailable.
- Collects technician's open `ASSIGNED` and `IN_PROGRESS` tickets; proposes checked-in eligible replacements (preferring installation equity for `INSTALLATION` tickets, then lowest composite score).
- On CS confirm: each confirmed ticket calls the M3a assign/reassign seam (`IN_PROGRESS → ASSIGNED`, `startedAt` cleared, IP preserved, both original and new technician notified via `push-payload`).

## 4. Endpoints (`DispatchController`, base `/dispatch`)

| Method  | Path                                           | Roles         | Purpose                                                                                                                                                                                         |
| :------ | :--------------------------------------------- | :------------ | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`   | `/dispatch/settings/morning-batch`             | `ADMIN`, `CS` | Read current morning batch config                                                                                                                                                               |
| `PATCH` | `/dispatch/settings/morning-batch`             | `ADMIN`       | Update config + audit + re-upsert BullMQ `upsertJobScheduler`                                                                                                                                   |
| `POST`  | `/dispatch/batches/morning/run`                | `ADMIN`, `CS` | Manually trigger a morning batch run (`201`)                                                                                                                                                    |
| `GET`   | `/dispatch/batches`                            | `ADMIN`, `CS` | List batches (filter `type`, `status`, `runDate`)                                                                                                                                               |
| `GET`   | `/dispatch/batches/:id`                        | `ADMIN`, `CS` | Batch detail with suggestions, technician snapshots, and `unplacedTicketIds`                                                                                                                    |
| `POST`  | `/dispatch/batches/:id/confirm`                | `ADMIN`, `CS` | Confirm/override/reject batch suggestions; enqueues `BATCH_CONFIRMED` (+ `URGENT_ASSIGNED` for `URGENT` tickets; `TICKET_REASSIGNED_OUT` + `TICKET_REASSIGNED_IN` for `REDISTRIBUTION` batches) |
| `POST`  | `/dispatch/suggestions/:id/decision`           | `ADMIN`, `CS` | Confirm (`CONFIRMED`, optional `overrideTechnicianId` + mandatory `overrideReason`) or `REJECTED` single suggestion (used for intraday/morning)                                                 |
| `POST`  | `/dispatch/redistribute/:technicianId/preview` | `ADMIN`, `CS` | Create `REDISTRIBUTION` batch preview for a technician's open tickets                                                                                                                           |

## 5. Superseding Invariant

Whenever `TicketsService.assign()` or `TicketsService.cancel()` runs directly on a ticket that has a `PROPOSED` suggestion, it marks that suggestion `SUPERSEDED` inside the same transaction. Suggestions **never** expire by timeout.
