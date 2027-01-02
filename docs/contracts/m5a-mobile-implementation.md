# M5a Mobile Implementation Contract

- **Recorded:** 2026-12-31
- **Status:** Frozen — M5a planning
- **Owner:** WS-F (mobile client) / WS-P (backend-readiness PR & contract freeze)
- **Consumers:** `apps/mobile` (`@alfahd/mobile`), `apps/api` (backend-readiness PR), `packages/types` (`@alfahd/types`), Hostinger VPS staging QA
- **Governing docs:** [PLAN.md](../../PLAN.md) §1, §2a, §3 M5a; [GLOSSARY.md](../../GLOSSARY.md); [ADR 0004](../adr/0004-mobile-expo-architecture.md); [ping-schema.md](ping-schema.md); [push-payload.md](push-payload.md); [allocate-ip.md](allocate-ip.md); [m3a-ticket-core-implementation.md](m3a-ticket-core-implementation.md); [m4b-crm-implementation.md](m4b-crm-implementation.md)

---

## 1. Locked Scope & Decisions (Q1–Q15)

| Decision | Locked Rule |
| :--- | :--- |
| Target role (Q1) | **Technician-only** app. Non-`TECHNICIAN` logins (`ADMIN`, `CS`, `WAREHOUSE_STAFF`) are rejected on-device: tokens are discarded, no device token is registered, and a localized message directs the user to the web dashboard. |
| Stack (Q2) | **Android-only**, **Expo managed workflow with Expo Development Builds (EAS)** (not Expo Go), **Expo Router**, **TanStack Query**, typed **`StyleSheet` design-token theme** (Cairo font + teal palette matching `apps/web`), consuming `@alfahd/types` directly via Metro workspace resolution. |
| Language & RTL (Q3, Q11) | **Bilingual Arabic-first (`ar`, RTL) + English (`en`, LTR)** matching `apps/web`. User choice persisted locally; toggling triggers a clean app reload for `I18nManager.forceRTL`. |
| Backend readiness (Q4, Q7) | One small, backward-compatible, non-breaking PR adding `GET /attendance/me`, automatic **Custody** scoping on `GET /routers` for `TECHNICIAN`, and read-only `assignedRouterSerial` / `assignedIpAddress` on `TicketResponseDto`. |
| Installation completion (Q5) | Match `apps/api` transactional flow: read-only **Customer** details, technician-triggered **IP allocation** (`POST /tickets/:id/allocate-ip` → read-only **RESERVED IP**), Camera-only completion proof photo (≥ 1 required), pick one serviceable **Router asset** from technician's own **Custody**, then `POST /tickets/:id/complete` with `{ routerId }`. Once `COMPLETED`, router serial and IP are strictly read-only. |
| Non-installation completion (Q13) | For `TECHNICAL_ISSUE`, `COMPLAINT`, `MAINTENANCE`: hide IP allocation and router selection sections completely; show optional Camera-only photo capture; allow completing with zero photos after a confirmation dialog. |
| Live GPS tracking (Q6, Q10) | **Android Foreground Service** (`expo-location` background task with persistent notification while checked in) emitting `location:ping` over Socket.io `/tracking` at a configurable default of **`30s`** (`OI-10`). Graceful foreground-only fallback with a persistent warning banner if `ACCESS_BACKGROUND_LOCATION` is denied. |
| Offline boundary (Q7) | **`M5a` is strictly online-only.** `POST /attendance/check-in` stays untouched in `M5a`; offline `idempotencyKey`, local check-in queue, and sync engine are deferred to **`M5b`**. |
| Navigation (Q8) | **4-tab bottom bar**: Home, My Tasks (`Assigned` / `In Progress` / `Completed`), Attendance, Profile — plus **Task Detail** stack screen. |
| Completion photos (Q9) | **Camera-only** capture (no gallery picker) with client-side JPEG resize/compression before uploading to `POST /tickets/:id/photos` (API cap 5 MB). |
| Push & deep links (Q11) | Handle `alfahd://tickets` and `alfahd://tickets/:id` per [push-payload.md](push-payload.md). Foreground: tappable in-app banner + invalidate TanStack Query `tickets` cache. Background/killed: queue target deep link until auth/session restore finishes. |
| Session & device token (Q12) | `refreshToken` stored strictly in `expo-secure-store` (never `AsyncStorage`); `accessToken` in memory only; single-flight refresh queue; stable per-install `deviceId` UUID in `expo-secure-store`; Forgot Password on mobile (reset link handled by web). |
| Testing & CI (Q14) | `typecheck`, `lint` (`no-explicit-any` + `no-restricted-syntax` on TS `enum`), `jest-expo` + `@testing-library/react-native`; path-scoped `mobile` CI job in `.github/workflows/ci.yml` (gated by `ci-gate`), `apps/mobile/.lintstagedrc.json`, and `WORKSPACE_TYPECHECK_MAP` in `scripts/pre-push.mjs`. |

---

## 2. M5a Backend-Readiness PR Contract (Non-Breaking Additive)

All changes in this PR are additive and backward-compatible. `docs/contracts/nest-openapi.snapshot.json` MUST be regenerated in the same PR.

### 2.1 `GET /attendance/me`

- **Auth & RBAC:** global JWT guard + `@Roles(Role.TECHNICIAN)`
- **Query Params:** `page` (optional int ≥ 1, default `1`), `pageSize` (optional int 1–50, default `20`).
- **Date Resolution:** uses `ClockService` + `APP_TIMEZONE` (`Africa/Cairo`) to resolve `today` (`workDate`).
- **Response (`200 OK`, wrapped in standard `{ data }` envelope):**

```ts
export interface AttendanceAssignedWarehouseDto {
  id: string;
  name: string;
  gpsLat: number;
  gpsLng: number;
}

export interface AttendanceMeResponseDto {
  today: AttendanceRecordDto | null;
  assignedWarehouse: AttendanceAssignedWarehouseDto | null;
  history: {
    items: AttendanceRecordDto[];
    total: number;
    page: number;
    pageSize: number;
  };
}
```

- `today`: technician's attendance record for the current Cairo `workDate` (open or already checked out), or `null` if none exists yet.
- `assignedWarehouse`: technician's `users.assignedWarehouseId` resolved from `warehouses`, or `null` if unassigned.
- `history`: paginated list of the authenticated technician's own `attendance_records` ordered by `workDate DESC, checkInAt DESC`.

### 2.2 Automatic Custody Scoping on `GET /routers`

- **Endpoint:** existing `GET /routers` (`@Roles(Role.ADMIN, Role.WAREHOUSE_STAFF, Role.CS, Role.TECHNICIAN)`).
- **Behavior when `currentUser.role === Role.TECHNICIAN`:** automatically filter results to **Router assets** currently in that technician's own **Custody**:
  - `router_assignments.released_at IS NULL`
  - `router_assignments.holder_type = 'TECHNICIAN'`
  - `router_assignments.technician_id = currentUser.userId`
- All existing query filters (`status`, `physicalCondition`, `search`, `page`, `limit`) continue to compose cleanly within that scoped set.
- `ADMIN`, `WAREHOUSE_STAFF`, and `CS` behavior is unchanged.
- Mobile Task Detail queries `GET /routers?status=ASSIGNED_TO_TECHNICIAN&physicalCondition=SERVICEABLE&limit=100` to list selectable serviceable **Router assets** in the technician's **Custody**.

### 2.3 `TicketResponseDto` Read-Only Display Enrichment

Add two nullable read-only fields to `TicketDto` (`packages/types`) and `TicketResponseDto` (`apps/api`):

```ts
assignedRouterSerial: string | null;
assignedIpAddress: string | null;
```

- Populated via `LEFT JOIN` on `routers.serial_number` (when `tickets.assigned_router_id` is non-null) and `ip_addresses.address` (when `tickets.assigned_ip_id` is non-null).
- Returned on `GET /tickets`, `GET /tickets/:id`, and ticket mutation responses built through the shared mapper.
- Allows mobile Task Detail to display the assigned **Router asset** serial number and **RESERVED IP** address read-only without calling restricted admin/warehouse IP endpoints.

---

## 3. Auth, Session & Device Token Lifecycle

- **Base URL:** comes exclusively from Expo config / environment (`EXPO_PUBLIC_API_URL`, never hardcoded).
- **Storage:**
  - `refreshToken`: persisted **only** in `expo-secure-store`. Never written to `AsyncStorage` or logs.
  - `accessToken`: held **in memory only**.
  - `deviceId`: UUID v4 generated once per install and persisted in `expo-secure-store`.
  - `locale`: `'ar' | 'en'` preference persisted locally (default `'ar'`).
- **Technician-only Login Gate:**
  1. Submit `POST /auth/login` with `{ email, password }`.
  2. Decode/inspect `user.role` (from login response). If `user.role !== 'TECHNICIAN'`, immediately clear in-memory `accessToken`, do **not** save `refreshToken` to `expo-secure-store`, do **not** register a device token, and display a localized message directing the user to the web dashboard.
- **Single-Flight Token Refresh:**
  - On any `401` response from a protected request (except `/auth/login` and `/auth/refresh`), enqueue callers behind a single in-flight `POST /auth/refresh` request sending `{ refreshToken }` in the body.
  - On success: update in-memory `accessToken`, overwrite `refreshToken` in `expo-secure-store`, replay queued requests once.
  - On failure (`401`): stop GPS tracking service, clear tokens, reset auth state, and navigate to Login.
- **Device Token Registration:**
  - After successful Technician login (or session restore), request `POST_NOTIFICATIONS` on Android 13+, obtain FCM token, and call `POST /notifications/device-tokens` with `{ deviceId, token, platform: 'ANDROID' }`.
  - On Logout: stop GPS tracking service, call `DELETE /notifications/device-tokens/:deviceId` (best-effort, non-blocking on network error), call `POST /auth/logout` (best-effort), wipe `refreshToken` from `expo-secure-store`, clear in-memory `accessToken` and TanStack Query cache, and route to Login.
- **Forgot Password:**
  - Mobile provides Forgot Password screen calling `POST /auth/forgot-password` with `{ email }`.
  - Reset password link opens on the web dashboard (`/auth/reset-password`); no duplicate reset screen on mobile.

---

## 4. Navigation, Screens & Ticket Completion Rules

### 4.1 Authenticated 4-Tab Bar + Task Detail

| Route | Purpose | Key Endpoints |
| :--- | :--- | :--- |
| `Home` | Shift status banner + quick Check-In/Out, today's task summary counts, direct card for active `IN_PROGRESS` ticket, permission warning banners | `GET /attendance/me`, `GET /tickets` |
| `My Tasks` | Segmented tabs (`Assigned` / `In Progress` / `Completed`), priority badges, pull-to-refresh | `GET /tickets?status=...` |
| `Attendance` | Check-In / Check-Out action, assigned warehouse name & live distance preview, paginated own attendance history | `GET /attendance/me`, `POST /attendance/check-in`, `POST /attendance/check-out` |
| `Profile` | Read-only employee info, assigned warehouse, `العربية / English` toggle, Change Password, Logout | `GET /employees/:id`, `PATCH /auth/change-password`, `POST /auth/logout` |
| `Task Detail` (stack) | Full ticket view, **Customer** read-only info (tap-to-call `tel:` + open-in-maps `geo:`), status history, completion flow | `GET /tickets/:id`, `POST /tickets/:id/start`, `POST /tickets/:id/allocate-ip`, `POST /tickets/:id/photos`, `GET /routers`, `POST /tickets/:id/complete` |

### 4.2 Completion Flow Rules

- **`ASSIGNED` ticket:** shows **Start Work** button (`POST /tickets/:id/start` → `IN_PROGRESS`).
- **`IN_PROGRESS` + `INSTALLATION` ticket:**
  1. **Customer** details are read-only (with tap-to-call and open-in-maps shortcuts).
  2. **IP Allocation:** button **Allocate IP** calls `POST /tickets/:id/allocate-ip`; displays the allocated **RESERVED IP** address read-only (`alreadyAllocated` handled idempotently).
  3. **Completion Proof Photos:** **Camera-only** button (`expo-image-picker` `launchCameraAsync`, no gallery picker) → client-side JPEG resize/compression (`expo-image-manipulator`, ensuring ≤ 5 MB) → multipart upload to `POST /tickets/:id/photos`. At least 1 photo required to enable Complete.
  4. **Router Asset Selection:** picker listing serviceable **Router assets** in the technician's own **Custody** (`GET /routers?status=ASSIGNED_TO_TECHNICIAN&physicalCondition=SERVICEABLE&limit=100`). Shows serial number, product model, and condition.
  5. **Complete:** sends `POST /tickets/:id/complete` with `{ routerId }`. Server remains the sole authority; any `400`/`409` error (e.g. `PHOTO_REQUIRED_FOR_INSTALLATION`, `IP_REQUIRED_FOR_INSTALLATION`, `ROUTER_CUSTODY_MISMATCH`) is displayed cleanly in the user's locale.
- **`IN_PROGRESS` + non-installation (`TECHNICAL_ISSUE`, `COMPLAINT`, `MAINTENANCE`):**
  - Hide **IP Allocation** and **Router Asset Selection** sections entirely.
  - Show optional **Take Photo** (Camera-only, same JPEG compression).
  - Allow tapping **Complete** with zero photos after a confirmation dialog.
- **`COMPLETED` / `CANCELLED` ticket:**
  - Fully read-only, including `assignedRouterSerial` and `assignedIpAddress` when present.

---

## 5. Live GPS Tracking, Permissions & Push Deep Links

### 5.1 Live GPS Tracking (`/tracking`)

Per [ping-schema.md](ping-schema.md):
- Connect Socket.io client to `${API_URL}/tracking` with `auth: { token: accessToken }` (never pass `technicianId` in payload).
- While checked in (`today !== null && today.checkOutAt === null`), emit `location:ping` with `{ lat, lng, accuracyM?, speedMps?, recordedAt? }` at `GPS_PING_INTERVAL_MS` (default `30_000`, configurable constant per `OI-10`).
- **Auto-stop** immediately on:
  - Successful `POST /attendance/check-out`
  - Logout / session revocation
  - Server error `NOT_CHECKED_IN` or `401` from `/tracking`

### 5.2 Android Permission Matrix

| Permission | When Requested | If Granted | If Denied |
| :--- | :--- | :--- | :--- |
| `ACCESS_FINE_LOCATION` | Before Check In (or live distance preview) | Enables Check In & GPS ping | **Block Check In**; show explanation + **Open App Settings** button |
| `ACCESS_BACKGROUND_LOCATION` | After successful Check In | Starts Android Foreground Service (`expo-location` background task) with persistent *"On Shift — Location Tracking Active"* notification | **Do NOT block Check In**; fall back to foreground-only `location:ping` + persistent warning banner prompting *"Allow all the time"* |
| `POST_NOTIFICATIONS` (Android 13+) | After first Technician login | Registers FCM token & displays push notifications | App continues normally; show subtle non-blocking banner on Home & Profile |
| `CAMERA` | When tapping Take Photo | Opens native camera for proof photo | Show explanation + **Open App Settings** button |

### 5.3 Push Notification Deep Linking

Per [push-payload.md](push-payload.md):
- Supported deep links: `alfahd://tickets` and `alfahd://tickets/:ticketId`.
- **Foreground:** show tappable in-app banner/toast and invalidate TanStack Query `["tickets"]` cache (and `["tickets", ticketId]` when present).
- **Background / killed launch:** capture the initial/response deep link URL in memory; once auth/session restore succeeds as a `TECHNICIAN`, navigate directly to the target screen (or clear it if unauthenticated / non-technician).

---

## 6. Workspace, Testing & CI Integration

- Package directory: `apps/mobile` (`name: "@alfahd/mobile"`), automatically matched by existing `pnpm-workspace.yaml` `apps/*`.
- Shared types: depends on `"@alfahd/types": "workspace:*"` (built `dist/` resolved via Metro workspace configuration).
- Package scripts:
  - `typecheck`: `tsc --noEmit`
  - `lint`: ESLint flat config (Expo + `@typescript-eslint/no-explicit-any: error` + `no-restricted-syntax` blocking `TSEnumDeclaration`)
  - `test`: `jest-expo` + `@testing-library/react-native`
- Root integration:
  - `.github/workflows/ci.yml`: add path-scoped `mobile` job (`apps/mobile/**`, `packages/types/**`, root lock/config) running `@alfahd/types build` → `@alfahd/mobile typecheck` → `lint` → `test`, wired into `ci-gate`.
  - `apps/mobile/.lintstagedrc.json` (lint-staged pre-commit hook) and `WORKSPACE_TYPECHECK_MAP` entry in `scripts/pre-push.mjs` (scoped pre-push typecheck).
