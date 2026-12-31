# M4a Customer Data Reconciliation Contract

- **Recorded:** 2026-12-20
- **Updated & Frozen:** 2026-12-31
- **Status:** Frozen — Phase 4 planning
- **Owner:** WS-P (gate & constraint migration) with WS-C owner on audit review
- **Consumers:** M4b CRM, M4b Reports & Dashboard, M5 Mobile client
- **Governing docs:** [`PLAN.md`](../../PLAN.md) §1 (Constitution), §3 M4a, §4 (Schema Ownership), §6b (Parallelism Rules); [`m3a-ticket-core-implementation.md`](m3a-ticket-core-implementation.md); [`docs/adr/0002-single-node-runtime-for-low-scale.md`](../adr/0002-single-node-runtime-for-low-scale.md); [`docs/adr/0003-self-hosted-vps-deployment.md`](../adr/0003-self-hosted-vps-deployment.md)

---

## 1. Scope & Gate Rule

M4a is a **data-integrity gate**, not a feature milestone (3 issues). Its sole purpose is to make the deferred foreign keys on `tickets.customer_id`, `ip_addresses.customer_id`, and `router_assignments.customer_id` — plus the `ACTIVE` customer GPS requirement — safe to enforce at the PostgreSQL level.

- **Never fold M4a into M4b.** M4a must land on `master` as its own reviewed, auditable migration PR before any M4b issue that assumes database-enforced `customer_id` FKs or non-null `ACTIVE` GPS coordinates begins implementation.
- **Prerequisites:**
  1. Phase 3 (`customers` stub, `tickets`, `ticket_status_history`, `ticket_photos`, M3b, M3c) is merged on `master` (verified in [`docs/phase-3-acceptance-evidence.md`](../phase-3-acceptance-evidence.md) / `#160`).
  2. Deploy Gate runs as a parallel WS-P track (Hostinger VPS staging with Caddy edge and isolated Compose stacks per [ADR 0003](../adr/0003-self-hosted-vps-deployment.md); latest allowed slip before M5a). It does not block local M4a PRs, but staging must replay the exact M4a audit + migration sequence before M5a.
- **Explicitly excluded from M4a:** Customer CRUD enhancements, search, ticket history endpoints, IP auto-release on deactivation, report jobs, dashboard KPIs, and OpenAPI freeze (all belong to M4b).

---

## 2. Full `customers` Schema Extension

Extend the existing `customers` table in `apps/api/src/database/schema/index.ts` without breaking any M3a column or constraint:

| Column              | Type / Drizzle Definition                                     | Nullability | Constraint / Index                                                           | Notes                                                                                                    |
| :------------------ | :------------------------------------------------------------ | :---------- | :--------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------- |
| `national_id`       | `varchar('national_id', { length: 30 })`                      | Nullable    | Partial unique index `idx_customers_national_id_unique` `WHERE national_id IS NOT NULL` | Nullable to safely migrate M3a stub rows and non-individual accounts; uniqueness enforced when supplied. |
| `subscription_plan` | `varchar('subscription_plan', { length: 100 })`               | Nullable    | —                                                                            | **OI-08 plain label only.** No pricing, bandwidth, contract, or billing logic.                           |
| `gps_lat`           | `doublePrecision('gps_lat')` (existing)                       | Nullable    | Existing `customers_gps_lat_range` (`-90..90`) + new active-GPS check below  | Required when `status = 'ACTIVE'`.                                                                       |
| `gps_lng`           | `doublePrecision('gps_lng')` (existing)                       | Nullable    | Existing `customers_gps_lng_range` (`-180..180`) + new active-GPS check below | Required when `status = 'ACTIVE'`.                                                                       |

```typescript
// Additions inside pgTable('customers', { ... }, (table) => [ ... ])
nationalId: varchar('national_id', { length: 30 }),
subscriptionPlan: varchar('subscription_plan', { length: 100 }),

// New indexes & checks in the table callback:
uniqueIndex('idx_customers_national_id_unique')
  .on(table.nationalId)
  .where(sql`${table.nationalId} IS NOT NULL`),
check(
  'customers_active_requires_gps',
  sql`${table.status} != 'ACTIVE' OR (${table.gpsLat} IS NOT NULL AND ${table.gpsLng} IS NOT NULL)`,
),
```

**Note on existing constraints:** Keep `idx_customers_status`, `idx_customers_phone`, `customers_gps_lat_range`, and `customers_gps_lng_range` unchanged.

---

## 3. Pre-Constraint Audit Report (Mandatory Gate)

Before the M4a constraint migration runs in any environment (local, staging, or production), run a deterministic, read-only audit script (e.g. `apps/api/src/database/scripts/audit-m4a-customers.ts`).

### 3.1 What the Audit Must Inspect

1. **Orphan `tickets.customer_id` rows:** rows in `tickets` where `customer_id` has no matching `customers.id`.
2. **Orphan `ip_addresses.customer_id` rows:** rows in `ip_addresses` where `customer_id IS NOT NULL` and has no matching `customers.id`.
3. **Orphan `router_assignments.customer_id` rows:** rows in `router_assignments` where `customer_id IS NOT NULL` and has no matching `customers.id`.
4. **Missing GPS on `ACTIVE` customers:** rows in `customers` where `status = 'ACTIVE' AND (gps_lat IS NULL OR gps_lng IS NULL)`.
5. **Duplicate non-null `national_id` values:** any non-null `national_id` appearing more than once (guards `idx_customers_national_id_unique`).

### 3.2 Output Format & Remediation Policy

The script outputs both:
- A structured JSON report (machine-readable counts + offending row IDs, zero sensitive PII beyond IDs/reference keys), and
- A human-readable Markdown summary reviewed and signed off by **WS-P** before the constraint migration runs.

Every flagged row must receive an explicit, recorded disposition:

| Finding                                       | Allowed Dispositions                                                                 |
| :-------------------------------------------- | :----------------------------------------------------------------------------------- |
| Orphan `tickets.customer_id`                  | `backfilled` (linked to verified customer stub/record) or `flagged` (blocks FK run)  |
| Orphan `ip_addresses.customer_id`             | `backfilled`, `nulled` (with accompanying `ip_history` row), or `flagged`            |
| Orphan `router_assignments.customer_id`       | `backfilled`, `nulled` (if historical/released), or `flagged`                        |
| `ACTIVE` customer with null `gps_lat`/`gps_lng` | `backfilled` (coordinates verified by CS/Ops), `set INACTIVE` (with recorded reason), or `flagged` |
| Duplicate `national_id`                       | `corrected` (deduplicated against source records) or `flagged`                       |

**Gate rule:** The constraint migration may **not** run while any row remains `flagged`. Orphans are **never** silently nulled or deleted.

---

## 4. Constraint Migration (Serial, WS-P Gated)

After the audit report is reviewed and all remediation dispositions are applied and verified (re-running the audit shows `0` unresolved findings), apply a single serial migration adding:

1. **`customers` extensions & check:**
   - `ADD COLUMN national_id varchar(30)`
   - `ADD COLUMN subscription_plan varchar(100)`
   - `CREATE UNIQUE INDEX idx_customers_national_id_unique ON customers (national_id) WHERE national_id IS NOT NULL`
   - `ADD CONSTRAINT customers_active_requires_gps CHECK (status != 'ACTIVE' OR (gps_lat IS NOT NULL AND gps_lng IS NOT NULL))`
2. **Deferred foreign keys (`ON DELETE RESTRICT` — preserves no-hard-delete invariant):**
   - `tickets.customer_id` → `customers.id` (`ON DELETE RESTRICT`)
   - `ip_addresses.customer_id` → `customers.id` (`ON DELETE RESTRICT`)
   - `router_assignments.customer_id` → `customers.id` (`ON DELETE RESTRICT`)

### Migration Hygiene (`PLAN.md` §6b Rule 10 & [ADR 0003](../adr/0003-self-hosted-vps-deployment.md))

- One migration PR at a time; rebase on `origin/master`, never hand-edit `drizzle/meta/_journal.json` or snapshots.
- Delete branch-local generated migration/snapshot and regenerate with:
  `pnpm --filter @alfahd/api db:generate -- --name m4a_customer_reconciliation`
- Verify fresh-DB replay before merge:
  `docker compose down -v && docker compose up -d && pnpm db:setup`
- On Hostinger VPS **staging** and **production**, take a pre-deploy `pg_dump` backup (stored off-server in Cloudflare R2 per [ADR 0003](../adr/0003-self-hosted-vps-deployment.md)) **and** run + archive the signed-off read-only audit report **before** `migrate.cli.js` executes on deploy.

---

## 5. Bad Shape — Reject If

- Any FK constraint is added with no prior reviewed audit report.
- M4a is folded into an M4b CRM feature PR instead of merging as its own gate.
- Orphan `customer_id` rows are silently nulled or hard-deleted without a recorded disposition.
- `ACTIVE` customers with null GPS are bypassed by leaving `customers_active_requires_gps` out of the database.
- `subscription_plan` introduces pricing, billing, invoice, or bandwidth-enforcement tables/columns (violates OI-08).
- `ON DELETE CASCADE` is used on `tickets.customer_id`, `ip_addresses.customer_id`, or `router_assignments.customer_id`.

## 6. Verification Checklist

- [ ] Read-only audit script exists, runs against both seeded local DB and staging copy, and produces JSON + Markdown output.
- [ ] Re-running the audit after remediation reports `0` orphan FKs, `0` null-GPS `ACTIVE` customers, and `0` duplicate `national_id` values.
- [ ] Migration applies cleanly on a fresh DB replay (`docker compose down -v && docker compose up -d && pnpm db:setup`).
- [ ] Inserting an `ACTIVE` customer with `gps_lat = NULL` or `gps_lng = NULL` fails at the DB level with `customers_active_requires_gps`.
- [ ] Inserting a `tickets`, `ip_addresses`, or `router_assignments` row with a non-existent `customer_id` fails with a FK violation.
- [ ] PGLite schema/migration tests, `pnpm --filter @alfahd/api typecheck`, and `pnpm --filter @alfahd/api test` pass.
