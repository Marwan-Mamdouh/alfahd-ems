# Implementation Plan: M5a — Mobile Screens & Core Flows

**Branch**: `011-m5a-mobile-core` | **Date**: 2026-12-31 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/011-m5a-mobile-core/spec.md`, [ADR 0004](../../docs/adr/0004-mobile-expo-architecture.md), and [m5a-mobile-implementation.md](../../docs/contracts/m5a-mobile-implementation.md).

## Summary

Deliver **M5a (Mobile Screens + Core Flows)**: a small non-breaking backend-readiness PR in `packages/types` + `apps/api` (`GET /attendance/me`, automatic **Custody** scoping on `GET /routers` for `TECHNICIAN`, and read-only `assignedRouterSerial` / `assignedIpAddress` on `TicketResponseDto`), followed by the Android-only, `TECHNICIAN`-only Expo app in `apps/mobile` built with Expo Development Builds (EAS), Expo Router, TanStack Query, typed `StyleSheet` design tokens (Cairo font + teal palette matching `apps/web`), bilingual Arabic-first (RTL) + English (LTR), Android Foreground Service live GPS tracking (`30s` configurable default), Camera-only JPEG proof photos, FCM push notifications with `alfahd://` deep links, and full workspace CI/pre-commit integration.

## Technical Context

**Language/Version**: TypeScript (strict), Node >= 24 (monorepo), ESM in `apps/api`, Metro/Expo bundler in `apps/mobile`

**Primary Dependencies**:
- `apps/mobile`: Expo (managed workflow + EAS Dev Builds), Expo Router, React Native, `@tanstack/react-query`, `expo-secure-store`, `expo-location`, `expo-task-manager`, `expo-image-picker`, `expo-image-manipulator`, `expo-font` (`@expo-google-fonts/cairo`), `expo-updates` (or `expo-dev-client` reload for RTL switch), `socket.io-client`, FCM / `expo-notifications`, `@alfahd/types`
- `apps/api` / `packages/types`: existing NestJS 12, Drizzle ORM `^0.45.2`, PostgreSQL 16, Redis 7, Swagger/OpenAPI

**Storage**: Client-side `expo-secure-store` for `refreshToken` and `deviceId`; local non-sensitive preference storage for `locale` (`'ar' | 'en'`); no offline check-in DB in M5a (deferred to M5b).

**Testing**: `jest-expo` + `@testing-library/react-native` in `apps/mobile`; Vitest (unit + e2e) in `apps/api`.

**Target Platform**: Android only (iOS is out of scope per `PLAN.md` §1 Constitution).

**Project Type**: Mobile app (`apps/mobile`) + small additive API update (`apps/api`, `packages/types`).

**Performance Goals**: Foreground/background GPS ping interval configurable (`30s` default); proof photos compressed client-side to stay well below the 5 MB API cap; smooth 60 fps list scrolling with TanStack Query caching.

**Constraints**:
- Strictly online-only in M5a (no `idempotencyKey` or offline queue — deferred to M5b).
- No TS `enum` keyword (`as const` tuples from `@alfahd/types` only).
- No `AsyncStorage` for tokens; no hardcoded API base URL; no gallery picker for proof photos.
- On-device & FCM push QA depends on Hostinger VPS staging (Deploy Gate, ADR 0003).

**Scale/Scope**: `<100` users/day field technician fleet; 1 Auth flow (Login + Forgot Password) + 4 tabs (Home, My Tasks, Attendance, Profile) + 1 Task Detail stack screen.

## Constitution Check

*GATE: Passed — zero violations.*

- [x] **No TS `enum` keyword**: `@alfahd/types` uses `as const` tuples; `apps/mobile` ESLint enforces `no-restricted-syntax` on `TSEnumDeclaration` and `no-explicit-any`.
- [x] **`@alfahd/types` stays runtime-light**: Only DTO interfaces (`AttendanceMeResponseDto`, `AttendanceAssignedWarehouseDto`, enriched `TicketDto`) added — no Nest, Drizzle, or Node-only imports.
- [x] **Server remains sole authority**: GPS distance, late cutoff, custody, IP reservation, and install photo rules stay enforced on `apps/api`; mobile mirrors them for UX only.
- [x] **No hard deletes**: Device token deactivation uses existing soft-deactivate `DELETE /notifications/device-tokens/:deviceId`.
- [x] **Table ownership respected (`PLAN.md` §4)**: Zero DB migrations required for M5a; `attendance_records`, `routers`, `router_assignments`, `tickets`, `ip_addresses`, `device_tokens` already exist.
- [x] **OpenAPI snapshot updated**: `docs/contracts/nest-openapi.snapshot.json` regenerated in the backend-readiness PR.
- [x] **ESM `.js` extensions**: All relative imports in `apps/api` keep explicit `.js` extensions.

## Project Structure

### Documentation (this feature)

```text
docs/adr/0004-mobile-expo-architecture.md
docs/contracts/m5a-mobile-implementation.md
specs/011-m5a-mobile-core/
├── spec.md
├── plan.md
└── tasks.md
```

### Source Code (repository root)

```text
packages/types/src/
└── index.ts                                # AttendanceAssignedWarehouseDto, AttendanceMeResponseDto, TicketDto display fields

apps/api/src/
├── attendance/
│   ├── attendance.controller.ts            # GET /attendance/me
│   ├── attendance.service.ts               # getMe(userId, query)
│   └── dto/attendance-me.dto.ts            # Query & Swagger response DTOs
├── modules/routers/
│   ├── routers.controller.ts               # Pass CurrentUser to findAll
│   └── routers.service.ts                  # Auto-scope TECHNICIAN to own Custody
└── modules/tickets/
    ├── tickets.service.ts                  # LEFT JOIN router serial & IP address
    └── dto/ticket-response.dto.ts          # assignedRouterSerial, assignedIpAddress

apps/mobile/
├── app.config.ts                           # Android config, scheme: "alfahd", EXPO_PUBLIC_API_URL, plugins
├── eas.json                                # EAS development / preview / production profiles
├── metro.config.js                         # pnpm monorepo workspace resolution for @alfahd/types
├── eslint.config.mjs                       # Expo flat config + no-explicit-any + no-restricted-syntax
├── tsconfig.json
├── package.json                            # @alfahd/mobile scripts: typecheck, lint, test
└── src/
    ├── app/
    │   ├── _layout.tsx                     # Root providers (Query, Auth, i18n, Fonts, Push/DeepLink)
    │   ├── (auth)/
    │   │   ├── login.tsx
    │   │   └── forgot-password.tsx
    │   ├── (tabs)/
    │   │   ├── _layout.tsx                 # 4-tab bar: Home, My Tasks, Attendance, Profile
    │   │   ├── index.tsx                   # Home dashboard
    │   │   ├── tasks.tsx                   # My Tasks (Assigned / In Progress / Completed)
    │   │   ├── attendance.tsx              # Attendance check-in/out + history
    │   │   └── profile.tsx                 # Profile, AR/EN RTL toggle, change password, logout
    │   └── tickets/
    │       └── [id].tsx                    # Task Detail stack screen
    ├── api/
    │   ├── client.ts                       # Fetch wrapper + single-flight refresh + envelope unwrap
    │   ├── auth.ts
    │   ├── attendance.ts
    │   ├── tickets.ts
    │   ├── routers.ts
    │   ├── employees.ts
    │   └── notifications.ts
    ├── auth/
    │   ├── secure-storage.ts               # expo-secure-store wrappers (refreshToken, deviceId)
    │   └── auth-context.tsx                # In-memory accessToken, session restore, Technician gate
    ├── components/
    │   ├── ui/                             # Button, Card, Badge, Screen, Banner, ConfirmDialog
    │   ├── ticket/                         # CustomerCard, IpAllocationCard, RouterPicker, PhotoCapture
    │   └── tracking/                       # ShiftBanner, PermissionBanner
    ├── constants/
    │   └── tracking.ts                     # GPS_PING_INTERVAL_MS = 30_000 (OI-10 configurable)
    ├── i18n/
    │   ├── index.ts                        # Locale store ('ar' | 'en'), RTL force + reload helper
    │   ├── ar.ts
    │   └── en.ts
    ├── notifications/
    │   ├── push.ts                         # Permission, FCM token registration, foreground banner
    │   └── deep-links.ts                   # alfahd://tickets & alfahd://tickets/:id parser + queue
    ├── theme/
    │   └── tokens.ts                       # Typed StyleSheet colors (teal palette), Cairo typography, spacing
    └── tracking/
        ├── permissions.ts                  # Fine/background location + camera + notifications helpers
        ├── location-task.ts                # expo-task-manager background task definition
        └── tracking-service.ts             # Socket.io /tracking client + foreground service lifecycle

.github/workflows/ci.yml                    # Add path-scoped `mobile` job gated by `ci-gate`
apps/mobile/.lintstagedrc.json             # Add lint-staged config for `apps/mobile`
scripts/pre-push.mjs                        # Add `@alfahd/mobile` entry to `WORKSPACE_TYPECHECK_MAP`
```

**Structure Decision**: Keep `apps/mobile` isolated as `@alfahd/mobile` under the existing `apps/*` workspace, consuming `@alfahd/types` built `dist/` via Metro config. No new backend modules or DB migrations are needed — only targeted additive changes to `attendance`, `routers`, and `tickets`.

## Complexity Tracking

No Constitution violations to justify.
