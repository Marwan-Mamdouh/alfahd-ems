# Expo Dev Builds, Expo Router, Android Foreground Service, and Arabic-first RTL for M5a Mobile

Alfahd EMS field technicians need an Android-only mobile app (`apps/mobile`) inside the pnpm monorepo that consumes `@alfahd/types` and integrates with the NestJS API, Socket.io `/tracking`, and FCM push notifications. We lock the mobile architecture on:

1. **Expo managed workflow with Expo Development Builds (EAS)** rather than Expo Go, because FCM push notifications and Android background location require native modules that Expo Go does not include.
2. **Expo Router** (file-based navigation matching the Next.js mental model), **TanStack Query** (matching `apps/web`), and a **typed `StyleSheet` design-token theme** (Cairo font and teal palette matching `apps/web`) rather than NativeWind.
3. **Bilingual Arabic-first (`ar`, RTL) and English (`en`, LTR)** matching `apps/web`, persisting the user's locale preference locally and performing a clean app reload via `I18nManager.forceRTL` when switching directions.
4. **Android Foreground Service** (`expo-location` background location task with a persistent *"On Shift — Location Tracking Active"* notification while checked in) emitting `location:ping` over Socket.io `/tracking` at a configurable default interval of `30s` (`OI-10`), degrading gracefully to foreground-only tracking with a persistent warning banner when `ACCESS_BACKGROUND_LOCATION` is denied.
5. **Camera-only** completion proof photos with client-side JPEG resize/compression (no gallery picker) so proof photos are captured live on site and stay comfortably under the API's 5 MB upload cap.

## Considered Options

- **Expo Go.** Rejected because Firebase Cloud Messaging (FCM) and Android background location foreground services require custom native modules.
- **NativeWind v4.** Rejected to avoid Tailwind v4 / Metro / pnpm monorepo bundling friction; typed `StyleSheet` tokens give predictable RTL layout control and zero CSS-compiler overhead.
- **Foreground-only GPS tracking.** Rejected because field technicians routinely leave the app to navigate in Google Maps, call customers, or lock their phones, which would falsely show them offline on the dispatch live map.
- **English-only UI for M5a.** Rejected because field technicians primarily operate in Arabic and `apps/web` is already Arabic-first (Cairo font, RTL).
- **Camera + Gallery photo picker.** Rejected as an anti-fraud measure to prevent uploading stale or saved images from the device gallery.

## Consequences

- On-device testing and real FCM push validation require **EAS Development Client builds** and a reachable staging API (Hostinger VPS Deploy Gate per [ADR 0003](0003-self-hosted-vps-deployment.md)).
- Switching between Arabic (RTL) and English (LTR) triggers a clean app reload because React Native's `I18nManager` applies layout direction at startup.
- Background tracking depends on Android runtime permissions (`ACCESS_FINE_LOCATION`, `ACCESS_BACKGROUND_LOCATION`) and battery-optimization behavior; the app must handle partial permission grants gracefully without blocking check-in.
- `apps/mobile` is integrated into pnpm workspace `typecheck`, `lint` (`no-explicit-any` and `no-restricted-syntax` on TS `enum`), `jest-expo` tests, per-package `.lintstagedrc.json` + `WORKSPACE_TYPECHECK_MAP` in `scripts/pre-push.mjs`, and a path-scoped `mobile` job in `.github/workflows/ci.yml`.
