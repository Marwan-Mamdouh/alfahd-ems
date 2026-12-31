# M4b Reports, Dashboard & System Config Contract

- **Recorded:** 2026-12-20
- **Updated & Frozen:** 2026-12-31
- **Status:** Frozen — Phase 4 planning
- **Owner:** Backend feature owner (`report_jobs`, reports, dashboard, config) · WS-P (OpenAPI freeze & review)
- **Consumers:** Web dashboard (`apps/web` Reports hub via `useAsyncJob`, Dashboard KPIs, Admin Settings), M5 Mobile (read-only settings where applicable)
- **Governing docs:** [`PLAN.md`](../../PLAN.md) §1 (Constitution), §2a (Avg response time), §3 M4b, §7; [`report-pipeline.md`](report-pipeline.md); [`phase-3-4-openapi-conventions.md`](phase-3-4-openapi-conventions.md); [`docs/adr/0002-single-node-runtime-for-low-scale.md`](../adr/0002-single-node-runtime-for-low-scale.md); [`docs/adr/0003-self-hosted-vps-deployment.md`](../adr/0003-self-hosted-vps-deployment.md)

---

## 1. Shared Types (`packages/types/src/index.ts`)

Add runtime-light `as const` tuples and derived union types (no TypeScript `enum` keyword):

```ts
export const REPORT_JOB_TYPES = [
  'ATTENDANCE_SUMMARY',
  'ROUTER_INVENTORY_REPORT',
  'IP_POOL_REPORT',
  'TECHNICIAN_PERFORMANCE',
  'TICKET_SUMMARY',
] as const;
export type ReportJobType = (typeof REPORT_JOB_TYPES)[number];

export const REPORT_FORMATS = ['XLSX', 'PDF'] as const;
export type ReportFormat = (typeof REPORT_FORMATS)[number];

export const REPORT_JOB_STATUSES = [
  'QUEUED',
  'RUNNING',
  'COMPLETED',
  'FAILED',
] as const;
export type ReportJobStatus = (typeof REPORT_JOB_STATUSES)[number];

export interface ReportJobDto {
  id: string;
  type: ReportJobType;
  format: ReportFormat;
  status: ReportJobStatus;
  params: Record<string, unknown>;
  requestedBy: string;
  downloadUrl: string | null;
  totalRows: number | null;
  error: string | null; // generic user-safe message only; never raw stack/DB errors
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
  expiresAt: string | null;
}

export interface DashboardSummaryDto {
  generatedAt: string;
  // Role-scoped sections: null when caller's role is not authorized for that domain
  tickets: {
    byStatus: Record<TicketStatus, number>;
    urgentOpen: number;
    createdToday: number;
    completedToday: number;
    avgResponseMinutes30d: number | null;
    avgRating30d: number | null;
  } | null;
  attendance: {
    checkedInToday: number;
    lateToday: number;
    onLeaveTechnicians: number;
  } | null;
  supply: {
    lowStockProducts: number;
    routersByStatus: Record<RouterStatus, number>;
    ipsFree: number;
    ipsReserved: number;
  } | null;
  customers: {
    active: number;
    suspended: number;
    inactive: number;
  } | null;
}

export interface SystemSettingDto<T = Record<string, unknown>> {
  key: string;
  value: T;
  source: 'database' | 'env_default';
  updatedBy: string | null;
  updatedAt: string | null;
}

export interface UpdateSystemSettingDto<T = Record<string, unknown>> {
  value: T;
  reason: string;
}
```

---

## 2. `report_jobs` Persistence Table & Pipeline Migration

All reports run on the existing single-queue BullMQ `reports` pipeline owned by `JobsModule` (`apps/api/src/jobs/reports.worker.ts`) — **no second report mechanism and no synchronous report endpoints**.

### 2.1 Drizzle Schema (`apps/api/src/database/schema/index.ts`)

```typescript
export const reportJobTypeEnum = pgEnum('report_job_type', REPORT_JOB_TYPES);
export const reportFormatEnum = pgEnum('report_format', REPORT_FORMATS);
export const reportJobStatusEnum = pgEnum('report_job_status', REPORT_JOB_STATUSES);

export const reportJobs = pgTable(
  'report_jobs',
  {
    id: uuid('id').primaryKey(), // matches BullMQ jobId
    type: reportJobTypeEnum('type').notNull(),
    format: reportFormatEnum('format').notNull(),
    status: reportJobStatusEnum('status').default('QUEUED').notNull(),
    params: jsonb('params').$type<Record<string, unknown>>().default(sql`'{}'::jsonb`).notNull(),
    requestedBy: uuid('requested_by')
      .references(() => users.id)
      .notNull(),
    downloadUrl: text('download_url'),
    storageKey: text('storage_key'),
    totalRows: integer('total_rows'),
    // Server-side diagnostics only. NEVER returned in API responses.
    errorInternal: text('error_internal'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
  },
  (table) => [
    index('idx_report_jobs_requested_by_created').on(table.requestedBy, table.createdAt),
    index('idx_report_jobs_status_created').on(table.status, table.createdAt),
  ],
);
```

### 2.2 Lifecycle & Backward Compatibility

1. **Enqueue:** Insert `report_jobs` row (`status = 'QUEUED'`, `id = jobId`) before/alongside adding the job to the BullMQ `reports` queue. Return `{ jobId }` (`202 Accepted` or existing route status).
2. **Worker (`ReportsWorker`):**
   - On start: update `status = 'RUNNING'`, `startedAt = now()`.
   - On success: upload actual downloadable bytes via `StorageService` (Cloudinary primary per [ADR 0003](../adr/0003-self-hosted-vps-deployment.md); explicitly configured local disk fallback per M2b decision), then update `status = 'COMPLETED'`, `downloadUrl`, `storageKey`, `totalRows`, `completedAt = now()`.
   - On failure: log full error server-side, store sanitized diagnostic in `errorInternal`, update `status = 'FAILED'`, `completedAt = now()`.
   - Unknown job type: throw `UnrecoverableError` (existing #190 invariant).
3. **Polling & History:**
   - `GET /jobs/:id` and `GET /jobs/:id/download`: preserve existing ownership masking (`404` for both missing and other users' jobs for non-`ADMIN`) and `GENERIC_JOB_ERROR`. When a job has been evicted from Redis TTL, fall back to `report_jobs` in Postgres so historical report links remain inspectable.
   - `GET /reports/jobs` (`ADMIN` sees all; other roles see only `requestedBy = currentUser.userId`): paginated history filtered by `type`, `status`, `format`, ordered `createdAt DESC`.
4. **Storage:** Always use `StorageService` — never hardcode R2-only or fake URLs. Local report files continue downloading through `GET /jobs/:id/download`.

---

## 3. Report Definitions (All Async via `reports` Queue)

`TECHNICIAN` receives **`403 Forbidden`** on all report endpoints.

| Report Type | Format(s) | Roles | Filters | Library |
| :--- | :--- | :--- | :--- | :--- |
| `ATTENDANCE_SUMMARY` | `XLSX` | `ADMIN` | `from`, `to`, `department`, `employee_id` | `exceljs` (migrated onto `report_jobs`) |
| `ROUTER_INVENTORY_REPORT` | `XLSX` | `ADMIN`, `WAREHOUSE_STAFF` | `warehouseId`, `status`, `physicalCondition` | `exceljs` (migrated onto `report_jobs` & finalized) |
| `IP_POOL_REPORT` | `XLSX` | `ADMIN`, `WAREHOUSE_STAFF` | `status` (`FREE` \| `RESERVED`), `isArchived`, `customerId` | `exceljs` |
| `TECHNICIAN_PERFORMANCE` | `XLSX` | `ADMIN` | `from`, `to`, `warehouseId`, `technicianId` | `exceljs` |
| `TICKET_SUMMARY` | `XLSX`, `PDF` | `ADMIN`, `CS` | `from`, `to`, `status`, `type`, `priority`, `technicianId`, `warehouseId` | `exceljs` (`XLSX`), **`pdfkit`** (`PDF`) |

### 3.1 Technician Performance Metric Definitions (SoW §3 & `PLAN.md` §2a)

Computed server-side in SQL/Drizzle per technician over the requested date range (`APP_TIMEZONE = 'Africa/Cairo'`):

- **`avgResponseTimeMinutes`:** `AVG(EXTRACT(EPOCH FROM (tickets.started_at - tickets.created_at)) / 60)` — measured from **ticket creation** to **first transition to `IN_PROGRESS`** (arrival). Excludes tickets without `started_at`.
- **`avgCompletionTimeMinutes`:** `AVG(EXTRACT(EPOCH FROM (tickets.completed_at - tickets.started_at)) / 60)` — completed tickets only.
- **`completedTickets`:** count of `COMPLETED` tickets in range.
- **`completedInstallations`:** count of `COMPLETED` tickets where `type = 'INSTALLATION'`.
- **`cancelledTickets`:** count of `CANCELLED` tickets assigned to the technician.
- **`avgCustomerRating`** / **`ratedTicketCount`:** average and count of non-null `customer_rating` on `COMPLETED` tickets.

### 3.2 PDF Generation (`pdfkit`)

- Use **`pdfkit`** (pure Node.js, zero headless Chromium/Puppeteer overhead, fits single-container [ADR 0002](../adr/0002-single-node-runtime-for-low-scale.md) and NFR-02 `< 60 s` on 12 months).
- Use `pdfkit`'s built-in `doc.table()` API for tabular ticket summaries.
- Bundle an open-source Arabic-capable TrueType font (e.g. **Noto Sans Arabic `.ttf`**) under `apps/api/assets/fonts/` and register it via `doc.registerFont()` so Arabic customer names, technician names, addresses, and notes render cleanly without missing glyphs. Ensure the font assets are copied into the production Docker image runner stage.
- Stream PDF chunks into an in-memory `Buffer` and upload via `StorageService`. Never write uncleaned temp files to disk.

---

## 4. Dashboard Summary Endpoint (`DashboardController`, base `/dashboard`)

- `GET /dashboard/summary` — `@Roles(Role.ADMIN, Role.CS, Role.WAREHOUSE_STAFF)` (`TECHNICIAN` receives `403`).
- Role-scoped section visibility (unauthorized sections are returned as `null` — never queried or leaked):
  - **`ADMIN`:** `tickets`, `attendance`, `supply`, `customers` (all populated).
  - **`CS`:** `tickets`, `customers` populated; `attendance` and `supply` returned as `null`.
  - **`WAREHOUSE_STAFF`:** `supply` populated; `tickets`, `attendance`, and `customers` returned as `null`.
  - **`TECHNICIAN`:** `403 Forbidden`.
- Returns `DashboardSummaryDto` computed via aggregated Drizzle queries (avoid loading raw entity rows into Node memory):
  - **Tickets:** counts grouped by `status`, `urgentOpen` (`priority = 'URGENT'` and status not terminal), `createdToday` / `completedToday` (in `APP_TIMEZONE`), 30-day rolling `avgResponseMinutes30d` (same SoW §3 formula as §3.1) and `avgRating30d`.
  - **Attendance:** `checkedInToday`, `lateToday`, `onLeaveTechnicians` (`role = 'TECHNICIAN' AND status = 'ON_LEAVE' AND is_active = true`).
  - **Supply:** `lowStockProducts` (active products whose total stock ≤ `low_stock_threshold`), `routersByStatus`, `ipsFree` / `ipsReserved` (non-archived).
  - **Customers:** counts by `status` (`active`, `suspended`, `inactive`).

---

## 5. System Config Endpoints (`SettingsController`, base `/settings`)

Reuses M3b's existing `system_settings` and `system_setting_history` tables in `apps/api/src/database/schema/index.ts` — **no new migration required**.

### 5.1 Precedence Rule (Locked)

**Database overrides environment variables.** When a key exists in `system_settings`, its validated JSON value wins; otherwise the service falls back to the corresponding env var (or hardcoded default).

| Key | Zod Value Schema | Fallback Env Var / Default | Owning Feature |
| :--- | :--- | :--- | :--- |
| `attendance.shift_cutoff` | `{ cutoffTime: string }` (`HH:MM`, 24-hour) | `ATTENDANCE_CUTOFF_TIME` (`'09:00'`) | Check-in `LATE` evaluation |
| `attendance.gps_radius_m` | `{ radiusMeters: number }` (`> 0`, integer) | `ATTENDANCE_RADIUS_M` (`150`) | Check-in Haversine geofence |
| `inventory.low_stock_threshold` | `{ defaultThreshold: number }` (`>= 0`, integer) | Default `10` | Default threshold for new products / dashboard |
| `dispatch.morning_batch` | `MorningBatchSettingsDto` (see [`suggestion-contract.md`](suggestion-contract.md)) | Provisional M3b defaults | M3b morning batch scheduler |

### 5.2 Endpoints & RBAC

| Method | Path | Roles | Behavior |
| :--- | :--- | :--- | :--- |
| `GET` | `/settings` | `ADMIN` | List all known settings with `source: 'database' \| 'env_default'`. |
| `GET` | `/settings/:key` | `ADMIN` | Read one setting by key (`404` for unknown key). |
| `PATCH` | `/settings/:key` | `ADMIN` | Validate `value` against the key's Zod schema (`400` on invalid value or unknown key). Requires non-empty `reason`. Upserts `system_settings` and inserts `system_setting_history` in a **single DB transaction (`tx`)**. If key is `dispatch.morning_batch`, triggers the M3b BullMQ scheduler re-upsert hook. |

---

## 6. Phase 4 OpenAPI Freeze & Parallel Execution Order

- **Snapshot command:** `pnpm --filter @alfahd/api build && pnpm --filter @alfahd/api openapi:generate` (writes `docs/contracts/nest-openapi.snapshot.json`).
- **Phase 2 snapshot stays frozen:** Never edit `docs/contracts/phase-2-openapi.json`, `generate-phase-2-openapi.mjs`, or `phase-2-openapi.test.mjs`.
- **Safe parallel sequence (Phase 3 is merged on `master` per `#160`):**
  1. **Immediate (zero conflict):** Deploy Gate (Hostinger VPS staging, [ADR 0003](../adr/0003-self-hosted-vps-deployment.md) — parallel WS-P track), `SettingsController` (reuses M3b `system_settings`), `report_jobs` schema/service design, and WS-E frontend scaffolds/mocks against these contract cards.
  2. **Gate 1 (serial, WS-P — unblocked now):** M4a audit report → remediation → constraint migration ([`m4a-reconciliation-implementation.md`](m4a-reconciliation-implementation.md)).
  3. **Parallel Wave after M4a:**
     - **Lane A:** M4b CRM ([`m4b-crm-implementation.md`](m4b-crm-implementation.md))
     - **Lane B:** `report_jobs` migration + `IP_POOL_REPORT`, `ROUTER_INVENTORY_REPORT`, `ATTENDANCE_SUMMARY` migration + `TECHNICIAN_PERFORMANCE` + `TICKET_SUMMARY` (`XLSX` + `PDF`)
     - **Lane C:** `DashboardController` KPIs (role-scoped)
     - **Lane D (WS-E):** Web UI modules as each OpenAPI snapshot freezes (`customers`, `reports`, `dashboard`, `settings`)

---

## 7. Bad Shape — Reject If

- Any report endpoint generates Excel or PDF synchronously on the request thread.
- A second queue or report mechanism is built alongside `JobsModule`'s `reports` queue.
- `report_jobs.error_internal` or raw BullMQ `job.failedReason` is exposed in any API response.
- Non-`ADMIN` users can view or download another user's report job (must return `404`), or access a report/dashboard section outside their role scope (`403` on reports, `null` on unauthorized dashboard sections).
- `avgResponseTimeMinutes` measures `assigned_at → started_at` instead of `created_at → started_at` (violates SoW §3 / `PLAN.md` §2a).
- Headless Chromium/Puppeteer is added for PDF generation instead of `pdfkit`.
- `PATCH /settings/:key` skips writing `system_setting_history` or omits `reason`.
- A `system_settings` update fails to take precedence over env vars.
- Phase 2's frozen `docs/contracts/phase-2-openapi.json` is modified.
