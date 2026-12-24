# Security Spec — 16 → 18 Habits (Firestore)

## 1. Data Invariants
1. **Strict Tenant Isolation**: Every document lives under `/users/{userId}/...` and carries an immutable `ownerId` equal to `{userId}` and `request.auth.uid`.
2. **Verified Identity on Writes**: All `create`, `update`, and `delete` operations require `request.auth != null && request.auth.token.email_verified == true`.
3. **Immutable Ownership & Provenance**: `ownerId`, `createdAt`, `date` (on days), and `key` (on month summaries) cannot change after creation.
4. **Server Timestamps Only**: `createdAt == request.time` on create; `updatedAt == request.time` on create and update.
5. **Bounded Payloads & Strict Schemas**: Every write passes a standalone `isValid*` helper checking exact keys (`hasAll` + `hasOnly`), primitive types, string `.size()` caps, map key caps, and bounded arrays with first-element type validation.
6. **Hardened Path IDs**: Single-document operations validate `userId`, `dayId` (`YYYY-MM-DD`), and `monthId` (`YYYY-MM`). List rules explicitly verify `resource.data.ownerId == request.auth.uid`.

## 2. The "Dirty Dozen" Payloads (Expected: `PERMISSION_DENIED`)
1. **Cross-user Read**: User A attempts `get` on `/users/{userB}/days/2026-10-21`.
2. **Unscoped List**: User A attempts `list` on `/users/{userB}/days` without matching `ownerId`.
3. **Spoofed Owner on Create**: User A creates `/users/{userA}/days/2026-10-23` with `ownerId: userB`.
4. **Shadow Field Injection**: User A creates `/users/{userA}/days/2026-10-23` adding ghost field `isAdmin: true`.
5. **Shadow Update Injection**: User A updates `/users/{userA}/settings/preferences` adding `role: "admin"`.
6. **Unverified Email Write**: User with `email_verified: false` writes to `/users/{uid}/days/2026-10-23`.
7. **Forged Timestamp on Create**: Client passes a past ISO/Date timestamp instead of `serverTimestamp()` for `createdAt`.
8. **Immutable Field Mutation**: User updates `createdAt` or `ownerId` on an existing day entry.
9. **ID Poisoning**: Client writes to `/users/{uid}/days/../../../invalid$id` or a 1.5KB string document ID.
10. **Payload Bomb (String Size)**: Client sets `raw` to a 60KB string (> 50,000 char cap) or `name` to 100 chars (> 60).
11. **Array Poisoning**: Client sets `warnings` to 25 elements (> 20) or `[123]` (non-string first element).
12. **Type Poisoning on Update**: Client updates whitelisted field `minutes` to `"4h"` (string) instead of number.
