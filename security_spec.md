# LeetAlarm Security Specification

## Data Invariants
1. Every document under `/users/{userId}` belongs strictly to the authenticated, email-verified user whose `request.auth.uid == userId` and `data.ownerId == request.auth.uid`.
2. `ownerId` and `createdAt` are immutable after document creation.
3. `createdAt` and `updatedAt` must equal `request.time` on creation, and `updatedAt` must equal `request.time` on update.
4. No shadow/extra fields are allowed on any create or update (`keys().hasOnly(...)` on create, `diff().affectedKeys().hasOnly(...)` on update).
5. `days` is strictly bounded to at most 7 integer elements.
6. All string IDs and slugs match strict character/length regexes matching `firebase-blueprint.json`.
7. `disarmLogs` are append-only (no updates allowed; owner may delete to clear history).

## Dirty Dozen Test Payloads (All Expected: PERMISSION_DENIED)
1. Unauthenticated read of `/users/alice/alarmSettings/current`.
2. Cross-user read: Bob reading `/users/alice/alarmSettings/current`.
3. Cross-user write: Bob creating `/users/alice/queueItems/two-sum` with `ownerId: "bob"`.
4. Unverified email write: Alice (`email_verified: false`) writing `/users/alice/alarmSettings/current`.
5. Identity spoofing: Alice writing `/users/alice/alarmSettings/current` with `ownerId: "bob"`.
6. Shadow/ghost field injection: Alice creating `alarmSettings` with extra field `isAdmin: true`.
7. Oversized document ID: Alice creating `/users/alice/queueItems/<200-char-id>`.
8. Array overflow: Alice writing `alarmSettings` with `days: [0,1,2,3,4,5,6,7]` (8 items).
9. Value poisoning: Alice updating `alarmSettings.hour` to `99` or `"seven"`.
10. Timestamp tampering: Alice creating `disarmLogs/log1` with client-forged `createdAt` instead of `request.time`.
11. Immutable field mutation: Alice updating `queueItems/two-sum` to change `ownerId` or `createdAt`.
12. Outcome tampering: Alice updating an existing `disarmLogs/log1` document (updates forbidden).
