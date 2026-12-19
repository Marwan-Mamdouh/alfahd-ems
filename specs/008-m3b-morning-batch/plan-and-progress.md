# M3b Dispatch & Equity — Implementation Plan & Progress Tracker

- **Parent Issue:** `#141` (`[Phase 3] Operations Backend & Web UI (M3a, M3b, M3c)`)
- **Lane / Owner:** `WS-C` (`@Hamadaae`) — paired with `@Marwan-Mamdouh` on **B2 (`#151`)**
- **Spec:** [spec.md](./spec.md)
- **Contract:** `docs/contracts/suggestion-contract.md`, `docs/adr/0001-assignment-is-suggest-then-confirm.md`
- **Prerequisites (Already Merged on `master` at `4416480`):**
  - [x] `#142` `[P1]` Frozen `@alfahd/types` tuples & DTOs (`MorningBatchSettingsDto`, `AssignmentBatchDto`, `AssignmentSuggestionDto`, etc.)
  - [x] `#143` `[P2]` M3b schema migrations (`system_settings`, `system_setting_history`, `assignment_batches`, `assignment_suggestions` + partial unique index on `PROPOSED`)
  - [x] `#149` `[D1]` Tracking schemas & Redis-cached `AttendanceService.isCheckedIn()` helper

---

## Dependency Graph & Stacked PR Branching

```text
master (#142, #143, #149 already merged)
  └── B1 (#150) B1/m3b-settings-schema       [UNBLOCKED NOW]
        └── B2 (#151) B2/m3b-morning-algo    [Stacked on B1]
              └── B3 (#152) B3/m3b-confirm-redistribute  [Stacked on B2; needs M3a TicketsService.assign()]

(Wave 5 — after M3c #153 + M3a A2 merge)
master
  └── B4 (#156) B4/m3b-intraday
```

---

## Progress Checklist

| Task | Issue | Branch | PR Base | Status | Notes |
| --- | --- | --- | --- | --- | --- |
| **B1** | `#150` System settings, BullMQ scheduler & batch/suggestion repo | `B1/m3b-settings-schema` | `master` | In Progress | Implemented; verify tests & open PR |
| **B2** | `#151` Morning batch 4-rule suggestion algorithm (paired) | `B2/m3b-morning-algo` | `B1/m3b-settings-schema` | Pending | Zero push, zero auto-confirm |
| **B3** | `#152` CS batch review/confirm & bulk redistribution | `B3/m3b-confirm-redistribute` | `B2/m3b-morning-algo` | Pending | Needs M3a `assign()` + `AttendanceService.isCheckedIn()` |
| **B4** | `#156` Intraday nearest+load-aware suggestion (Wave 5) | `B4/m3b-intraday` | `master` | Blocked | Wait for M3c `#153` live pings |

---

## Rebasing Reminder (Stacked PRs)
Always use `git rebase` (never `git merge origin/master`):

```powershell
git fetch origin
git rebase --onto origin/master <parent-branch> <child-branch>
git push --force-with-lease origin <child-branch>
```
