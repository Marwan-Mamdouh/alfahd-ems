# Feature Specification: M5a — Mobile Screens & Core Flows

**Feature Branch**: `011-m5a-mobile-core`

**Created**: 2026-12-31

**Status**: Draft

**Input**: M5a (Mobile Screens + Core Flows) locked via `/grill-with-docs` (Q1–Q15), [ADR 0004](../../docs/adr/0004-mobile-expo-architecture.md), and [m5a-mobile-implementation.md](../../docs/contracts/m5a-mobile-implementation.md).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Technician Authentication, Secure Session Refresh & Forgot Password (Priority: P1)

A field technician signs in to the Android app using their Alfahd EMS credentials, stays signed in seamlessly across app restarts via secure refresh token rotation, and can request a password reset email if locked out. Non-technician roles (`ADMIN`, `CS`, `WAREHOUSE_STAFF`) are blocked from entering the mobile app and directed to the web dashboard.

**Why this priority**: Every mobile workflow depends on authenticated technician identity and safe session handling.

**Independent Test**: Sign in as a `TECHNICIAN`, close and reopen the app to verify session restore, trigger concurrent authenticated requests with an expired access token to verify single-flight refresh, test login as `ADMIN` to verify rejection and token discard, and submit Forgot Password.

**Acceptance Scenarios**:

1. **Given** a valid `TECHNICIAN` account, **When** the user submits email and password on Login, **Then** the access token is held in memory, the refresh token is saved in `expo-secure-store`, the app registers the device token (`POST /notifications/device-tokens`), and navigates to the Home tab.
2. **Given** a valid `ADMIN`, `CS`, or `WAREHOUSE_STAFF` account, **When** the user attempts to sign in, **Then** the app discards the returned tokens, does not store the refresh token, does not register a device token, and displays a localized message directing them to the web dashboard.
3. **Given** an expired access token and multiple simultaneous API calls, **When** all receive `401`, **Then** only one `POST /auth/refresh` request is sent, all queued requests retry once with the new token, and the rotated refresh token replaces the old one in `expo-secure-store`.
4. **Given** a revoked or expired refresh token, **When** session refresh fails with `401`, **Then** GPS tracking stops, local tokens are wiped, and the user is returned to Login.
5. **Given** a user on the Forgot Password screen, **When** they submit an email address, **Then** `POST /auth/forgot-password` is called and a generic confirmation message is shown (directing them to complete reset via the emailed web link).

---

### User Story 2 - GPS Shift Check-In/Out, Attendance History & Live Background Tracking (Priority: P1)

A technician checks in at their assigned warehouse using GPS, checks out at the end of their shift, reviews their own attendance history, and streams live location pings while checked in — continuing in the background via an Android Foreground Service when navigating or making calls.

**Why this priority**: Shift attendance and live GPS tracking are core daily field operations required by dispatch and the live map.

**Independent Test**: Open the Attendance tab, verify assigned warehouse details and distance preview, check in within 150 m (and verify rejection message > 150 m), verify Socket.io `/tracking` emits `location:ping` every 30 s while checked in (both foreground and backgrounded when granted), verify foreground-only fallback banner when background location is denied, and check out to confirm tracking stops.

**Acceptance Scenarios**:

1. **Given** a technician who has not checked in today, **When** they open the Attendance tab, **Then** `GET /attendance/me` displays today's status as not checked in, their assigned warehouse name and live distance preview, and their paginated attendance history.
2. **Given** `ACCESS_FINE_LOCATION` is denied, **When** the technician taps Check In, **Then** check-in is blocked and an explanation with an **Open App Settings** button is shown.
3. **Given** `ACCESS_FINE_LOCATION` is granted and the technician is within 150 m of their assigned warehouse, **When** they tap Check In, **Then** `POST /attendance/check-in` succeeds, the app requests `ACCESS_BACKGROUND_LOCATION`, and live GPS pings start over `/tracking`.
4. **Given** `ACCESS_FINE_LOCATION` is granted and the technician is more than 150 m from the assigned warehouse, **When** they tap Check In, **Then** the server returns `400` with the computed distance and the app surfaces that error cleanly.
5. **Given** `ACCESS_BACKGROUND_LOCATION` is denied after Check In, **When** the technician returns to the app, **Then** Check In remains active, pings run in foreground-only mode, and a persistent warning banner prompts them to enable *"Allow all the time"*.
6. **Given** a technician is checked in with background location granted, **When** they switch to Google Maps or lock their screen, **Then** the Android Foreground Service keeps a persistent *"On Shift — Location Tracking Active"* notification and continues emitting `location:ping` at the configured interval (default `30s`).
7. **Given** a checked-in technician taps Check Out (or logs out, or receives `NOT_CHECKED_IN` / `401` from `/tracking`), **When** that event occurs, **Then** the foreground tracking service stops immediately and no further pings are sent.

---

### User Story 3 - My Tasks & Installation Ticket Completion (Priority: P1)

A technician browses their assigned tickets organized by status (`Assigned`, `In Progress`, `Completed`), opens a Task Detail screen, starts an `INSTALLATION` ticket, reads **Customer** info (with call/map shortcuts), performs **IP allocation**, takes at least one Camera-only completion proof photo, picks a serviceable **Router asset** from their own **Custody**, and completes the ticket.

**Why this priority**: Completing installation tickets end-to-end is the primary revenue-generating field technician workflow.

**Independent Test**: Open My Tasks, verify tabs filter correctly, open an `ASSIGNED` `INSTALLATION` ticket, tap Start Work, tap Allocate IP and verify read-only **RESERVED IP**, capture a proof photo via camera (confirming no gallery option exists), select a serviceable **Router asset** from custody, tap Complete, and verify `COMPLETED` state displays customer, router serial, and IP read-only.

**Acceptance Scenarios**:

1. **Given** the technician opens My Tasks, **When** switching between `Assigned`, `In Progress`, and `Completed` tabs, **Then** only the technician's own tickets matching that status appear with priority badges and pull-to-refresh.
2. **Given** an `ASSIGNED` ticket, **When** the technician taps **Start Work**, **Then** `POST /tickets/:id/start` transitions it to `IN_PROGRESS` and unlocks the completion steps.
3. **Given** an `IN_PROGRESS` `INSTALLATION` ticket, **When** the technician views Task Detail, **Then** **Customer** details are displayed read-only with tap-to-call (`tel:`) and open-in-maps (`geo:`) shortcuts.
4. **Given** an `IN_PROGRESS` `INSTALLATION` ticket with no allocated IP, **When** the technician taps **Allocate IP**, **Then** `POST /tickets/:id/allocate-ip` reserves a **FREE IP** and displays the resulting **RESERVED IP** address read-only.
5. **Given** an `IN_PROGRESS` `INSTALLATION` ticket, **When** the technician taps **Take Photo**, **Then** the device camera opens directly (no gallery picker), compresses/resizes the photo as JPEG under 5 MB, and uploads it via `POST /tickets/:id/photos`.
6. **Given** an `IN_PROGRESS` `INSTALLATION` ticket, **When** the technician opens the **Router asset** selector, **Then** `GET /routers?status=ASSIGNED_TO_TECHNICIAN&physicalCondition=SERVICEABLE&limit=100` returns only serviceable routers currently in that technician's own **Custody**.
7. **Given** an `IN_PROGRESS` `INSTALLATION` ticket with ≥ 1 photo, an allocated **RESERVED IP**, and a selected **Router asset**, **When** the technician taps **Complete**, **Then** `POST /tickets/:id/complete` submits `{ routerId }`, and the refreshed `COMPLETED` view displays `assignedRouterSerial` and `assignedIpAddress` read-only.
8. **Given** an `IN_PROGRESS` `INSTALLATION` ticket missing a photo, IP, or router, **When** the technician attempts to complete, **Then** the Complete action is gated in the UI for UX and any server rejection (`400`/`409`) is shown clearly.

---

### User Story 4 - Non-Installation Ticket Completion Flow (Priority: P2)

A technician starts and completes `TECHNICAL_ISSUE`, `COMPLAINT`, or `MAINTENANCE` tickets without seeing irrelevant IP allocation or router selection sections, optionally attaching Camera-only proof photos, and confirming before completing with zero photos.

**Why this priority**: Keeps day-to-day maintenance and complaint tickets fast and uncluttered for technicians.

**Independent Test**: Open an `IN_PROGRESS` `MAINTENANCE` or `TECHNICAL_ISSUE` ticket, confirm IP Allocation and Router Selection are hidden, tap Complete with zero photos, confirm in the dialog, and verify status becomes `COMPLETED`.

**Acceptance Scenarios**:

1. **Given** an `IN_PROGRESS` non-installation ticket, **When** viewing Task Detail, **Then** **IP Allocation** and **Router Asset Selection** sections are completely hidden.
2. **Given** zero uploaded photos on a non-installation ticket, **When** the technician taps **Complete**, **Then** a confirmation dialog appears; confirming calls `POST /tickets/:id/complete` and transitions the ticket to `COMPLETED`.
3. **Given** the technician wants to attach evidence on a non-installation ticket, **When** they tap **Take Photo**, **Then** the same Camera-only JPEG capture/compression flow uploads the photo to `POST /tickets/:id/photos`.

---

### User Story 5 - Technician Home Dashboard (Priority: P2)

When a technician opens the app, the Home tab immediately surfaces whether they are checked in (with quick Check-In/Out), today's task summary counts, a direct card for any active `IN_PROGRESS` ticket, and any active permission degradation banners.

**Why this priority**: Gives technicians a single glanceable starting screen each morning and between jobs.

**Independent Test**: Sign in with an open check-in and one `IN_PROGRESS` ticket; verify Home displays the shift banner, task counts, and active ticket card that navigates to Task Detail.

**Acceptance Scenarios**:

1. **Given** an authenticated technician on Home, **When** the screen loads or refreshes, **Then** shift status reflects `GET /attendance/me.today`, task counts reflect `Assigned` / `In Progress` / `Completed`, and an active `IN_PROGRESS` ticket card links directly to Task Detail.
2. **Given** `ACCESS_BACKGROUND_LOCATION` or `POST_NOTIFICATIONS` is denied, **When** viewing Home, **Then** the appropriate non-blocking warning banner is visible.

---

### User Story 6 - FCM Push Notifications & `alfahd://` Deep Links (Priority: P2)

A technician receives push notifications for `BATCH_CONFIRMED`, `URGENT_ASSIGNED`, `TICKET_REASSIGNED_IN`, and `TICKET_REASSIGNED_OUT`, and tapping a notification opens either the My Tasks list or the specific Task Detail screen reliably from foreground, background, or killed state.

**Why this priority**: Dispatch relies on timely alerts when morning batches are confirmed or urgent tickets are assigned/reassigned.

**Independent Test**: Simulate/deliver each notification payload type in foreground (verify tappable in-app banner + `tickets` query invalidation) and from background/killed state (verify cold-start routing waits for session restore before navigating to `alfahd://tickets/:id`).

**Acceptance Scenarios**:

1. **Given** the app is in the foreground, **When** an FCM notification arrives, **Then** a tappable in-app banner displays and TanStack Query invalidates `["tickets"]` (and the specific ticket cache when `ticketId` is present).
2. **Given** the app is in the background or killed, **When** the technician taps a notification with `deepLink = "alfahd://tickets/:ticketId"`, **Then** the app restores the session first and then navigates directly to that ticket's Task Detail screen.
3. **Given** the technician taps Logout, **When** logout executes, **Then** `DELETE /notifications/device-tokens/:deviceId` is called best-effort before `POST /auth/logout` so the logged-out device stops receiving pushes.

---

### User Story 7 - Technician Profile, Bilingual Arabic/English RTL Switching & Change Password (Priority: P3)

A technician views their read-only employee details and assigned warehouse, switches the app language between Arabic (default, RTL) and English (LTR), changes their password, and logs out cleanly.

**Why this priority**: Supports Arabic-first Egyptian field staff while keeping English available and providing essential self-service account actions.

**Independent Test**: Open Profile, verify read-only employee info, toggle language from Arabic to English (verify clean app reload into LTR and back to Arabic RTL), change password with wrong and right current passwords, and log out.

**Acceptance Scenarios**:

1. **Given** a fresh install, **When** the app launches, **Then** the default locale is Arabic (`ar`) with RTL layout direction and Cairo font.
2. **Given** the technician toggles between `العربية` and `English` in Profile, **When** confirmed, **Then** the choice is persisted locally, `I18nManager.forceRTL` is updated, and the app performs a clean reload into the new layout direction.
3. **Given** the technician submits Change Password with an incorrect current password, **When** `PATCH /auth/change-password` returns `400`, **Then** a localized error is shown; on success, tokens are cleared and the user returns to Login to re-authenticate.

---

### Edge Cases

- **No assigned warehouse:** If `GET /attendance/me` returns `assignedWarehouse: null`, disable Check In and show a clear message instructing the technician to contact an administrator.
- **No serviceable routers in Custody:** If `GET /routers?status=ASSIGNED_TO_TECHNICIAN&physicalCondition=SERVICEABLE&limit=100` returns empty during an `INSTALLATION` ticket, show a clear empty state explaining they must receive a serviceable router from warehouse staff before completing.
- **IP pool exhausted (`409 IP_POOL_EXHAUSTED`):** Display a clear localized message advising the technician to contact CS/Admin; do not allow completing the installation ticket.
- **Ticket reassigned away mid-work:** If `POST /tickets/:id/complete` or `POST /tickets/:id/photos` returns `403` because the ticket was reassigned, show the message, invalidate `["tickets"]`, and return to My Tasks.
- **Camera permission denied:** Show an explanation with an **Open App Settings** button; never fall back to gallery.
- **Large camera photo:** Client-side JPEG resize/compression reduces images below the 5 MB API cap before upload; if compression still exceeds 5 MB, block upload and prompt to retake.
- **Duplicate check-in / no open check-in:** Surface API `409` (already checked in) and `400` (no open check-in on check-out) clearly without corrupting local shift state.
- **Network failure on Logout:** Still stop GPS tracking, wipe `refreshToken` from `expo-secure-store`, clear memory/cache, and navigate to Login.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: `apps/api` MUST expose `GET /attendance/me` (`@Roles(Role.TECHNICIAN)`) returning `{ today, assignedWarehouse, history }` using `ClockService` and `APP_TIMEZONE` (`Africa/Cairo`).
- **FR-002**: `apps/api` MUST auto-scope `GET /routers` for `TECHNICIAN` callers to **Router assets** where `router_assignments.released_at IS NULL AND holder_type = 'TECHNICIAN' AND technician_id = currentUser.userId`.
- **FR-003**: `apps/api` and `@alfahd/types` MUST add nullable read-only `assignedRouterSerial` and `assignedIpAddress` to `TicketDto` / `TicketResponseDto`, and regenerate `docs/contracts/nest-openapi.snapshot.json`.
- **FR-004**: `apps/mobile` MUST target Android only, use Expo Development Builds (EAS), consume `@alfahd/types`, and read the API base URL from environment/config (`EXPO_PUBLIC_API_URL`).
- **FR-005**: `apps/mobile` MUST reject non-`TECHNICIAN` logins, discard tokens, skip device token registration, and direct the user to the web dashboard.
- **FR-006**: `apps/mobile` MUST store `refreshToken` and per-install `deviceId` strictly in `expo-secure-store`, keep `accessToken` in memory only, and implement single-flight token refresh.
- **FR-007**: `apps/mobile` MUST provide a 4-tab bottom bar (Home, My Tasks, Attendance, Profile) plus a Task Detail stack screen and a Forgot Password screen.
- **FR-008**: `apps/mobile` MUST default to Arabic (`ar`, RTL) using Cairo font and teal design tokens matching `apps/web`, with a persistent English (`en`, LTR) toggle that reloads the app cleanly.
- **FR-009**: `apps/mobile` MUST require `ACCESS_FINE_LOCATION` for Check In, gracefully degrade to foreground-only tracking with a persistent banner if `ACCESS_BACKGROUND_LOCATION` is denied, and run an Android Foreground Service emitting `location:ping` over `/tracking` every `30s` (configurable constant) while checked in.
- **FR-010**: `apps/mobile` MUST stop live GPS tracking immediately on Check Out, Logout, or server rejection (`NOT_CHECKED_IN` / `401`).
- **FR-011**: `apps/mobile` MUST capture completion proof photos via **Camera-only** (no gallery picker) with client-side JPEG resize/compression below 5 MB.
- **FR-012**: `apps/mobile` Task Detail MUST implement the full transactional `INSTALLATION` completion flow (read-only **Customer**, **IP allocation**, ≥ 1 Camera photo, pick serviceable **Router asset** from technician's **Custody**, `{ routerId }` on complete) and display `assignedRouterSerial` and `assignedIpAddress` read-only once `COMPLETED`.
- **FR-013**: `apps/mobile` Task Detail MUST hide IP Allocation and Router Selection for non-installation tickets, keep Camera photo optional, and prompt confirmation before completing with zero photos.
- **FR-014**: `apps/mobile` MUST register/deactivate FCM device tokens via `POST /notifications/device-tokens` and `DELETE /notifications/device-tokens/:deviceId` and handle `alfahd://tickets` and `alfahd://tickets/:ticketId` deep links from foreground, background, and killed states.
- **FR-015**: `apps/mobile` MUST remain online-only in M5a; offline check-in caching, `idempotencyKey`, and sync MUST remain deferred to M5b.
- **FR-016**: `apps/mobile` MUST integrate into root pnpm workspace checks (`typecheck`, `lint`, `jest-expo` `test`), `apps/mobile/.lintstagedrc.json`, `scripts/pre-push.mjs` (`WORKSPACE_TYPECHECK_MAP`), and a path-scoped `mobile` job in `.github/workflows/ci.yml` gated by `ci-gate`.

### Key Entities

- **AttendanceRecord**: Technician's daily check-in/check-out entry (`workDate`, `checkInAt`, `checkOutAt`, `status`: `ON_TIME | LATE`).
- **WarehouseSummary**: Technician's assigned warehouse (`id`, `name`, `gpsLat`, `gpsLng`) used for check-in distance preview.
- **Ticket**: Service task assigned to a technician (`type`, `priority`, `status`, read-only **Customer** summary, `assignedRouterId`/`assignedRouterSerial`, `assignedIpId`/`assignedIpAddress`, photos, status history).
- **Router asset**: Physical router identified by `serialNumber` and `physicalCondition`, currently in the technician's **Custody** (`ASSIGNED_TO_TECHNICIAN`).
- **RESERVED IP**: IPv4 address reserved atomically for an `INSTALLATION` ticket via **IP allocation**.
- **DeviceToken**: Stable per-install Android `deviceId` linked to the active FCM registration token.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A `TECHNICIAN` can sign in, check in within 150 m, start an `INSTALLATION` ticket, allocate an IP, capture a Camera proof photo, select a custody router, and complete the ticket end-to-end with 100% server-validated state transitions.
- **SC-002**: Zero tokens are stored in `AsyncStorage`; 100% of refresh tokens and device IDs live in `expo-secure-store`, and concurrent `401` responses trigger exactly 1 refresh request.
- **SC-003**: Background location pings continue at the configured `30s` interval while the app is backgrounded on Android with `ACCESS_BACKGROUND_LOCATION` granted, and stop within 2 seconds of Check Out or Logout.
- **SC-004**: Arabic (RTL) and English (LTR) layouts render every primary screen cleanly with zero clipped text, no untranslated hardcoded strings, and proper RTL icon/layout mirroring.
- **SC-005**: `pnpm --filter @alfahd/types build`, `apps/api` tests (including new backend-readiness unit + e2e specs), `apps/mobile` `typecheck`/`lint`/`test`, and CI `ci-gate` all pass green.

## Assumptions

- `OI-10` GPS polling interval defaults to `30_000 ms` as a single configurable constant in `apps/mobile/src/constants/tracking.ts`.
- On-device Android testing and real FCM delivery require the Hostinger VPS staging environment (Deploy Gate, [ADR 0003](../../docs/adr/0003-self-hosted-vps-deployment.md)) running in parallel.
- Password reset links open in the web dashboard's `/auth/reset-password` route; mobile only sends `POST /auth/forgot-password`.
- `apps/api` remains the sole authority for GPS distance, late cutoff, router custody, IP reservation, and ticket photo rules.
