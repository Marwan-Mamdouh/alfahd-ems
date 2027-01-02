# Tasks: M5a — Mobile Screens & Core Flows

**Input**: Design documents from `/specs/011-m5a-mobile-core/` and [m5a-mobile-implementation.md](../../docs/contracts/m5a-mobile-implementation.md).

**Prerequisites**: `plan.md`, `spec.md`, [ADR 0004](../../docs/adr/0004-mobile-expo-architecture.md).

**Organization**: Phase 1 delivers the small, non-breaking M5a backend-readiness PR; Phase 2 scaffolds `apps/mobile` and wires CI/pre-commit; Phases 3–9 implement each user story independently (P1 → P3); Phase 10 handles polish and staging verification.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (`US1`–`US7`)
- Exact repository paths included on every task

---

## Phase 1: M5a Backend-Readiness PR (Non-Breaking Additive)

**Purpose**: Close the 3 API read gaps identified in Q4 & Q7 before mobile screens integrate against live endpoints.

- [ ] T001 Add `AttendanceAssignedWarehouseDto`, `AttendanceMeResponseDto`, and nullable read-only `assignedRouterSerial` / `assignedIpAddress` fields on `TicketDto` in `packages/types/src/index.ts` and build `@alfahd/types`
- [ ] T002 [P] Implement `GET /attendance/me` (`@Roles(Role.TECHNICIAN)`) with Cairo `today` lookup, `assignedWarehouse` summary, and paginated own `history` in `apps/api/src/attendance/dto/attendance-me.dto.ts`, `apps/api/src/attendance/attendance.service.ts`, and `apps/api/src/attendance/attendance.controller.ts`
- [ ] T003 [P] Auto-scope `GET /routers` for `TECHNICIAN` callers to **Router assets** in their own **Custody** (`released_at IS NULL AND holder_type = 'TECHNICIAN' AND technician_id = currentUser.userId`) in `apps/api/src/modules/routers/routers.controller.ts` and `apps/api/src/modules/routers/routers.service.ts`
- [ ] T004 [P] Enrich `TicketResponseDto` and ticket read/mutation mappers via `LEFT JOIN` on `routers.serial_number` and `ip_addresses.address` in `apps/api/src/modules/tickets/dto/ticket-response.dto.ts` and `apps/api/src/modules/tickets/tickets.service.ts`
- [ ] T005 Add unit and e2e tests covering `GET /attendance/me`, `GET /routers` technician custody scoping, and `TicketResponseDto` display fields in `apps/api/src/attendance/`, `apps/api/src/modules/routers/`, `apps/api/src/modules/tickets/`, and `apps/api/test/`
- [ ] T006 Regenerate `docs/contracts/nest-openapi.snapshot.json` and run `@alfahd/types build`, `@alfahd/api typecheck`, `lint`, `test`, and `test:e2e`

**Checkpoint**: Backend-readiness PR passes CI and provides every endpoint/field `apps/mobile` consumes.

---

## Phase 2: Mobile App Scaffold, Theme, i18n, API Client & CI Setup

**Purpose**: Create a clean, type-checked, linted, tested `apps/mobile` foundation wired into pnpm workspaces, pre-commit, and CI.

- [ ] T007 Initialize `apps/mobile` (`@alfahd/mobile`) with Expo SDK, Expo Router, TypeScript strict config, `eas.json` (dev/preview/prod Android profiles), `app.config.ts` (`scheme: "alfahd"`, `EXPO_PUBLIC_API_URL`, Android permissions), and `metro.config.js` resolving `@alfahd/types`
- [ ] T008 [P] Configure ESLint flat config (`no-explicit-any: error`, `no-restricted-syntax` blocking `TSEnumDeclaration`) in `apps/mobile/eslint.config.mjs` and Jest (`jest-expo` + `@testing-library/react-native`) in `apps/mobile/jest.config.js`
- [ ] T009 [P] Create typed `StyleSheet` design-token theme (teal palette, Cairo font weights, spacing, radii) in `apps/mobile/src/theme/tokens.ts` and shared UI primitives (`Button`, `Card`, `Badge`, `Screen`, `Banner`, `ConfirmDialog`) in `apps/mobile/src/components/ui/`
- [ ] T010 [P] Create bilingual i18n module (Arabic `ar` default RTL + English `en` LTR, persisted locale, `I18nManager.forceRTL` + reload helper) in `apps/mobile/src/i18n/index.ts`, `apps/mobile/src/i18n/ar.ts`, and `apps/mobile/src/i18n/en.ts`
- [ ] T011 [P] Implement `expo-secure-store` helpers (`refreshToken`, stable UUID `deviceId`) in `apps/mobile/src/auth/secure-storage.ts` and `GPS_PING_INTERVAL_MS = 30_000` constant in `apps/mobile/src/constants/tracking.ts`
- [ ] T012 Implement fetch API client with `{ data }` envelope unwrapping, error normalization, and single-flight `POST /auth/refresh` queue in `apps/mobile/src/api/client.ts` (plus unit tests in `apps/mobile/src/api/__tests__/client.spec.ts`)
- [ ] T013 [P] Add path-scoped `mobile` job (gated by `ci-gate`) in `.github/workflows/ci.yml` and `apps/mobile/.lintstagedrc.json` and `WORKSPACE_TYPECHECK_MAP` entry in `scripts/pre-push.mjs` (plus update `scripts/pre-push.test.mjs`)

**Checkpoint**: `apps/mobile` builds types, lints, and passes unit tests in workspace and CI.

---

## Phase 3: User Story 1 — Auth, Secure Session Refresh & Forgot Password (Priority: P1) 🎯 MVP

**Goal**: Technician-only login, secure refresh token restore, single-flight rotation, and Forgot Password screen.

**Independent Test**: Sign in as `TECHNICIAN` (lands on Home), reject `ADMIN`/`CS`/`WAREHOUSE_STAFF` (tokens discarded, localized error), restore session on cold launch, and submit Forgot Password.

- [ ] T014 [P] [US1] Create auth API wrapper (`login`, `refresh`, `logout`, `forgotPassword`, `changePassword`) in `apps/mobile/src/api/auth.ts`
- [ ] T015 [US1] Implement `AuthContext` (in-memory `accessToken`, `expo-secure-store` `refreshToken`, cold-start session restore, Technician-only role gate, logout cleanup hook) in `apps/mobile/src/auth/auth-context.tsx`
- [ ] T016 [US1] Build Login screen in `apps/mobile/src/app/(auth)/login.tsx` and Forgot Password screen in `apps/mobile/src/app/(auth)/forgot-password.tsx`
- [ ] T017 [US1] Wire auth-guarded routing in `apps/mobile/src/app/_layout.tsx` (redirect unauthenticated users to `(auth)/login`)
- [ ] T018 [P] [US1] Write unit/component tests for Technician-only gate, session restore, and single-flight refresh in `apps/mobile/src/auth/__tests__/auth-context.spec.tsx` and `apps/mobile/src/app/(auth)/__tests__/login.spec.tsx`

**Checkpoint**: Authentication works end-to-end securely on Android.

---

## Phase 4: User Story 2 — GPS Shift Check-In/Out, Attendance History & Live Background Tracking (Priority: P1)

**Goal**: Warehouse GPS check-in/out, own attendance history, and Android Foreground Service emitting `location:ping` every `30s` while checked in.

**Independent Test**: View warehouse & live distance on Attendance tab, block Check In when fine location is denied, check in within 150 m, emit pings in foreground/background, show warning banner when background location is denied, and stop tracking on Check Out.

- [ ] T019 [P] [US2] Create attendance API wrapper (`getMe`, `checkIn`, `checkOut`) in `apps/mobile/src/api/attendance.ts`
- [ ] T020 [P] [US2] Create permission helpers (`requestFineLocation`, `requestBackgroundLocation`, `requestCamera`, `requestNotifications`, `openAppSettings`) in `apps/mobile/src/tracking/permissions.ts`
- [ ] T021 [US2] Define `expo-task-manager` background location task in `apps/mobile/src/tracking/location-task.ts` and Socket.io `/tracking` + foreground service manager (auto-stop on Check Out, Logout, `NOT_CHECKED_IN`, `401`) in `apps/mobile/src/tracking/tracking-service.ts`
- [ ] T022 [US2] Build reusable `PermissionBanner` in `apps/mobile/src/components/tracking/PermissionBanner.tsx` and Attendance tab screen (Check-In/Out button, assigned warehouse + live distance preview, paginated history) in `apps/mobile/src/app/(tabs)/attendance.tsx`
- [ ] T023 [P] [US2] Write tests for permission degradation, tracking auto-stop, and Attendance screen states in `apps/mobile/src/tracking/__tests__/tracking-service.spec.ts` and `apps/mobile/src/app/(tabs)/__tests__/attendance.spec.tsx`

**Checkpoint**: Attendance and live GPS tracking work cleanly with graceful Android permission handling.

---

## Phase 5: User Story 3 — My Tasks & Installation Ticket Completion (Priority: P1)

**Goal**: Technician views assigned tickets by status and completes `INSTALLATION` tickets with **IP allocation**, Camera-only JPEG proof photo, and serviceable **Router asset** picked from own **Custody**.

**Independent Test**: Switch My Tasks tabs, start an `ASSIGNED` `INSTALLATION` ticket, allocate IP (read-only **RESERVED IP**), take proof photo (no gallery option), pick custody router, complete, and verify read-only `COMPLETED` view.

- [ ] T024 [P] [US3] Create tickets API wrapper (`list`, `getById`, `start`, `allocateIp`, `uploadPhoto`, `complete`) in `apps/mobile/src/api/tickets.ts` and routers custody API wrapper (`listMyServiceable`) in `apps/mobile/src/api/routers.ts`
- [ ] T025 [P] [US3] Build `CustomerCard` (read-only + `tel:` call + `geo:` maps shortcuts) in `apps/mobile/src/components/ticket/CustomerCard.tsx` and `IpAllocationCard` (idempotent **Allocate IP** → read-only **RESERVED IP**) in `apps/mobile/src/components/ticket/IpAllocationCard.tsx`
- [ ] T026 [P] [US3] Build Camera-only `PhotoCapture` (no gallery picker, `expo-image-manipulator` JPEG resize/compression ≤ 5 MB) in `apps/mobile/src/components/ticket/PhotoCapture.tsx` and `RouterPicker` (serviceable **Router assets** in technician's **Custody**) in `apps/mobile/src/components/ticket/RouterPicker.tsx`
- [ ] T027 [US3] Build My Tasks tab (`Assigned` / `In Progress` / `Completed` segmented tabs, priority badges, pull-to-refresh) in `apps/mobile/src/app/(tabs)/tasks.tsx`
- [ ] T028 [US3] Build Task Detail stack screen (status history, `Start Work`, `INSTALLATION` completion steps, read-only `COMPLETED`/`CANCELLED` display using `assignedRouterSerial` and `assignedIpAddress`) in `apps/mobile/src/app/tickets/[id].tsx`
- [ ] T029 [P] [US3] Write tests for `PhotoCapture` camera-only flow, `RouterPicker` empty/selected states, and `INSTALLATION` completion gating in `apps/mobile/src/components/ticket/__tests__/` and `apps/mobile/src/app/tickets/__tests__/ticket-detail.spec.tsx`

**Checkpoint**: Core installation ticket completion works end-to-end.

---

## Phase 6: User Story 4 — Non-Installation Ticket Completion Flow (Priority: P2)

**Goal**: Streamlined completion for `TECHNICAL_ISSUE`, `COMPLAINT`, and `MAINTENANCE` tickets.

**Independent Test**: Open an `IN_PROGRESS` non-installation ticket, verify IP/Router sections are hidden, complete with zero photos after confirmation dialog.

- [ ] T030 [US4] Update Task Detail (`apps/mobile/src/app/tickets/[id].tsx`) to hide `IpAllocationCard` and `RouterPicker` for non-installation tickets, keep `PhotoCapture` optional, and show `ConfirmDialog` when completing with zero photos
- [ ] T031 [P] [US4] Add tests verifying non-installation tickets hide IP/router sections and confirm zero-photo completion in `apps/mobile/src/app/tickets/__tests__/non-install-complete.spec.tsx`

---

## Phase 7: User Story 5 — Technician Home Dashboard (Priority: P2)

**Goal**: Glanceable Home tab with shift status banner, quick Check-In/Out, task summary counts, active `IN_PROGRESS` ticket card, and permission banners.

**Independent Test**: Load Home with an active shift and `IN_PROGRESS` ticket; verify counts, shift banner, and navigation into Task Detail.

- [ ] T032 [US5] Build `ShiftBanner` component in `apps/mobile/src/components/tracking/ShiftBanner.tsx` and Home dashboard screen in `apps/mobile/src/app/(tabs)/index.tsx`
- [ ] T033 [P] [US5] Write tests for Home dashboard states (checked in/out, active ticket card, permission banners) in `apps/mobile/src/app/(tabs)/__tests__/home.spec.tsx`

---

## Phase 8: User Story 6 — FCM Push Notifications & `alfahd://` Deep Links (Priority: P2)

**Goal**: Device token upsert/soft-deactivate, foreground banner + cache invalidation, and cold-start deep-link queue for `alfahd://tickets` and `alfahd://tickets/:ticketId`.

**Independent Test**: Trigger all 4 notification types in foreground and background/killed state; confirm logout calls `DELETE /notifications/device-tokens/:deviceId`.

- [ ] T034 [P] [US6] Create notifications API wrapper (`registerDeviceToken`, `deactivateDeviceToken`) in `apps/mobile/src/api/notifications.ts`
- [ ] T035 [P] [US6] Implement deep-link parser and post-auth pending route queue in `apps/mobile/src/notifications/deep-links.ts`
- [ ] T036 [US6] Implement FCM permission/token registration, foreground tappable banner + `tickets` query invalidation, and logout cleanup in `apps/mobile/src/notifications/push.ts`, wired into `apps/mobile/src/app/_layout.tsx` and `apps/mobile/src/auth/auth-context.tsx`
- [ ] T037 [P] [US6] Write tests for deep-link parsing, auth-gated routing queue, and foreground cache invalidation in `apps/mobile/src/notifications/__tests__/`

---

## Phase 9: User Story 7 — Profile, Bilingual RTL Switching & Change Password (Priority: P3)

**Goal**: Read-only profile, `العربية / English` toggle with clean reload, Change Password, and Logout.

**Independent Test**: View profile, toggle language AR↔EN, test wrong vs valid password change, and verify full logout cleanup.

- [ ] T038 [P] [US7] Create employees API wrapper (`getById`) in `apps/mobile/src/api/employees.ts`
- [ ] T039 [US7] Build 4-tab layout in `apps/mobile/src/app/(tabs)/_layout.tsx` and Profile screen (read-only employee info, assigned warehouse, AR/EN toggle, Change Password modal/form, Logout) in `apps/mobile/src/app/(tabs)/profile.tsx`
- [ ] T040 [P] [US7] Write tests for Profile rendering, locale toggle, Change Password errors/success, and Logout cleanup in `apps/mobile/src/app/(tabs)/__tests__/profile.spec.tsx`

---

## Phase 10: Polish, RTL Audit & Staging Readiness

**Purpose**: Final cross-cutting verification before M5a acceptance and M5b kickoff.

- [ ] T041 Audit every screen in both Arabic (RTL) and English (LTR) for untranslated strings, clipped text, and directional icons in `apps/mobile/src/`
- [ ] T042 Run full workspace validation: `pnpm --filter @alfahd/types build && pnpm --filter @alfahd/mobile typecheck && pnpm --filter @alfahd/mobile lint && pnpm --filter @alfahd/mobile test`
- [ ] T043 Document EAS development build commands, `EXPO_PUBLIC_API_URL` setup, and staging test checklist in `apps/mobile/README.md` (real on-device & FCM QA waits on Hostinger VPS Deploy Gate)

---

## Dependencies & Execution Order

- **Phase 1 (Backend-Readiness PR)** runs first (small, additive, unblocks live integration for US2 & US3).
- **Phase 2 (Mobile Scaffold)** can run in parallel with Phase 1 until live API integration tests.
- **US1 (Auth)** blocks US2–US7 (all tabs require authenticated session).
- **US2 (Attendance + Tracking)**, **US3 (My Tasks + Install Completion)**, and **US6 (Push/Deep Links)** can proceed in parallel after US1.
- **US4 (Non-Install)** extends US3's Task Detail screen.
- **US5 (Home)** composes US2 + US3 summaries.
- **US7 (Profile)** can proceed anytime after US1.
- **MVP slice:** Phase 1 → Phase 2 → US1 → US2 → US3 delivers the complete core field-technician loop.
