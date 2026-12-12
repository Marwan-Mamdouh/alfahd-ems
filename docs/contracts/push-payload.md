# Contract Card: `push-payload` — FCM Push Notifications & Device Tokens

- **Status:** Proposed — ready for WS-P freeze
- **Owner:** WS-D
- **Consumers:** M3a (`TicketsService`), M3b (`DispatchModule`), M5 mobile client
- **Governing docs:** [PLAN.md](../../PLAN.md) §1, §3 M3b, §3 M3c

---

## 1. Notification Types & Deep Links

```ts
export const PUSH_NOTIFICATION_TYPES = [
  "BATCH_CONFIRMED",
  "URGENT_ASSIGNED",
  "TICKET_REASSIGNED_IN",
  "TICKET_REASSIGNED_OUT",
] as const;

export type PushNotificationType = (typeof PUSH_NOTIFICATION_TYPES)[number];
```

All FCM `data` values MUST be strings (per FCM v1 API requirement):

| Type                    | Recipient           | Trigger                                    | `data` payload keys                                            | `deepLink`                                                 |
| :---------------------- | :------------------ | :----------------------------------------- | :------------------------------------------------------------- | :--------------------------------------------------------- |
| `BATCH_CONFIRMED`       | Assigned technician | CS confirms morning batch (`M3b`)          | `type`, `batchId`, `ticketCount`, `firstTicketId?`, `deepLink` | `alfahd://tickets` (or `alfahd://tickets/:id` if 1 ticket) |
| `URGENT_ASSIGNED`       | Assigned technician | Manual assign / confirm of `URGENT` ticket | `type`, `ticketId`, `ticketNumber`, `priority`, `deepLink`     | `alfahd://tickets/:ticketId`                               |
| `TICKET_REASSIGNED_IN`  | New technician      | Reassignment (manual or redistribution)    | `type`, `ticketId`, `ticketNumber`, `deepLink`                 | `alfahd://tickets/:ticketId`                               |
| `TICKET_REASSIGNED_OUT` | Original technician | Reassignment away from technician          | `type`, `ticketId`, `ticketNumber`, `deepLink`                 | `alfahd://tickets`                                         |

## 2. Device Token Registration (`M3c`)

- **Table `device_tokens`:** `id` (`uuid` PK), `userId` (`uuid` FK → `users.id`), `deviceId` (`varchar(128)` notNull), `token` (`text` notNull), `platform` (`varchar(20)` default `'ANDROID'`), `isActive` (`boolean` default `true`), `lastSeenAt` (`timestamptz`), `createdAt`, `updatedAt`.
  - Unique constraint on `(userId, deviceId)` — registration is an **upsert** so reinstalling/refreshing token never duplicates pushes to one device.
  - Also index `token` so stale tokens can be deactivated cleanly.
- **Endpoints (`/notifications`):**
  - `POST /notifications/device-tokens` (`ADMIN | WAREHOUSE_STAFF | CS | TECHNICIAN`) → `{ deviceId, token, platform?: 'ANDROID' }` → `200 OK` upserts `(currentUser.userId, deviceId)`.
  - `DELETE /notifications/device-tokens/:deviceId` (authenticated) → sets `isActive = false` (soft deactivate on logout, never hard-delete).

## 3. BullMQ Queue & Delivery Contract

- **Queue name:** `notifications`
- **Producer:** `NotificationsService.enqueuePush(jobs: SendPushJobPayload[])` — never sends FCM inline on the HTTP request thread (especially for morning batch confirmations).
- **Worker (`firebase-admin`):**
  - Uses `messaging.sendEachForMulticast({ tokens, notification: { title, body }, data })`, chunked to **≤ 500 tokens per call** (`FCM_MAX_BATCH_SIZE = 500`).
  - Inspects `BatchResponse.responses`: for any response with error code `messaging/registration-token-not-registered` or `messaging/invalid-registration-token`, deactivates (`isActive = false`) that token in `device_tokens`.
- **Provider Env Validation (`PUSH_PROVIDER`):**
  - `PUSH_PROVIDER=fcm|noop` (default `noop` in development/test unless `NODE_ENV=production`).
  - When `PUSH_PROVIDER=fcm` (and always when `NODE_ENV=production`), `env.validation.ts` requires all three Firebase credential env vars: `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, and `FIREBASE_PRIVATE_KEY` (converting escaped `\n` newlines).
  - `NoopPushProvider` logs payloads cleanly in dev/CI without network calls.
