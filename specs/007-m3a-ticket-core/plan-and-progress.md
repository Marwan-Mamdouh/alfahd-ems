# M3a Ticket Core — Implementation Plan & Progress Tracker

- **Parent Issue:** `#141` (`[Phase 3] Operations Backend & Web UI (M3a, M3b, M3c)`)
- **Lane / Owner:** `WS-C` (`@Hamadaae`)
- **Reviewer:** `WS-P` (`@Marwan-Mamdouh`)
- **Spec:** [spec.md](./spec.md)
- **Contract:** `docs/contracts/m3a-ticket-core-implementation.md`
- **Prerequisites (Already Merged on `master` at `4416480`):**
  - [x] `#142` `[P1]` Frozen `@alfahd/types` tuples & DTOs (`CUSTOMER_STATUSES`, `CustomerDto`, `TicketDto`, etc.)
  - [x] `#143` `[P2]` Ordered Phase 3 schema migrations (`customers`, `tickets`, `ticket_status_history`, `ticket_photos`, bare nullable `router_assignments.customer_id`)

---

## Stacked PR Branching Workflow (Reminder)

We use **Stacked PRs** so each issue has its own small PR without waiting for reviews to finish:

1. **A1 (`#144`)** — Branch `A1/m3a-customers` from `master`. PR base: **`master`**.
2. **A2 (`#145`)** — Branch `A2/m3a-tickets` from `A1/m3a-customers`. PR base: **`A1/m3a-customers`**.
3. **A3 (`#146`)** — Branch `A3/m3a-photos` from `A2/m3a-tickets`. PR base: **`A2/m3a-tickets`**.
4. **A4 (`#147`)** — Branch `A4/m3a-allocate-ip` from `A2/m3a-tickets` *(parallel with A3)*. PR base: **`A2/m3a-tickets`**.
5. **A5 (`#148`)** — Wait until both A3 and A4 are merged into `master`, then branch `A5/m3a-install-close` from **`master`**. PR base: **`master`**.

### Rebasing After a Parent PR Merges
Always use `git rebase` (never `git merge origin/master`, per `AGENTS.md`):

```powershell
git fetch origin
git rebase --onto origin/master <parent-branch> <child-branch>
git push --force-with-lease origin <child-branch>
```

Then switch the child PR's base branch on GitHub to `master`.

**Example (after A1 merges into `master`):**
```powershell
git fetch origin
git rebase --onto origin/master A1/m3a-customers A2/m3a-tickets
git push --force-with-lease origin A2/m3a-tickets
```

---

## Dependency Graph

```text
master (#142, #143 merged)
  └── A1 (#144) A1/m3a-customers
        └── A2 (#145) A2/m3a-tickets
              ├── A3 (#146) A3/m3a-photos
              └── A4 (#147) A4/m3a-allocate-ip
                    └── (after A3 + A4 merge) A5 (#148) A5/m3a-install-close
```

---

## Progress Checklist

| Task | Issue | Branch | PR Base | Status | Notes |
| --- | --- | --- | --- | --- | --- |
| **A1** | `#144` Customer stub repository & minimal CRUD | `A1/m3a-customers` | `master` | Done | Unit + E2E passing (275/275) |
| **A2** | `#145` Ticket CRUD, numbering, status machine & `IN_PROGRESS` reassign | `A2/m3a-tickets` | `A1/m3a-customers` | Next | Depends on A1 (`CustomersRepository`) |
| **A3** | `#146` Ticket completion photos & centralized `INSTALLATION` guard | `A3/m3a-photos` | `A2/m3a-tickets` | Pending | Depends on A2 (`TicketsService.complete()`) |
| **A4** | `#147` Technician idempotent `allocate-ip` & cancel auto-release | `A4/m3a-allocate-ip` | `A2/m3a-tickets` | Pending | Parallel with A3; depends on A2 |
| **A5** | `#148` Transactional installation close & CS rating | `A5/m3a-install-close` | `master` | Pending | Wait for A3 + A4 merge |

---

## A1 (`#144`) — Scope & Acceptance Criteria

- **Repository:** `CustomersRepository` registered in `RepositoryModule` and exposed on `RepositoryService.customers`.
  - Methods (`tx`-aware): `findById`, `create`, `updateCustomer`, `findManyWithPagination` (`status` exact + `search` `ilike` on `name` or `phone`).
- **Routes (`routes.customers`):**
  - `POST /customers` (`ADMIN`, `CS`) -> `201 Created`
  - `GET /customers` (`ADMIN`, `CS`, `TECHNICIAN`) -> `200 OK` (`{ items, total }`)
  - `GET /customers/:id` (`ADMIN`, `CS`, `TECHNICIAN`) -> `200 OK` / `404`
  - `PATCH /customers/:id` (`ADMIN`, `CS`) -> `200 OK` / `404`
  - **No `DELETE` route** (soft status `ACTIVE | INACTIVE | SUSPENDED` only).
- **Bad-shape rejection:** Zero M4 CRM fields (`national_id`, `subscription_plan`, `billing_account_id`, `contract_start`, pricing).
- **Tests:**
  - `apps/api/src/modules/customers/customers.service.spec.ts`
  - `apps/api/test/customers.e2e-spec.ts` (mocked repo, zero Docker required)

---

## Verification Commands (Per PR)

```powershell
pnpm --filter @alfahd/types build
pnpm typecheck
pnpm --filter @alfahd/api lint
pnpm --filter @alfahd/api test
pnpm --filter @alfahd/api test:e2e
```
