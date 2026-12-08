# Security Specification — Aplikasi Pengolahan Nilai Rapor Otomatis

## 1. Data Invariants

1. **Private Teacher Profile (`/users/{userId}`)**
   - A `UserProfile` document may only be created, read, or updated by the authenticated, email-verified user whose `request.auth.uid == userId`.
   - Document listing (`list`) and deletion (`delete`) on `/users` are strictly denied to prevent PII enumeration.
   - `uid` is immutable after creation and must equal `userId` and `request.auth.uid`.
   - `createdAt` is immutable and must equal `request.time` at creation; `updatedAt` must equal `request.time` on creation and every update.
   - Strict allowlisted fields only (`uid`, `displayName`, `email`, `createdAt`, `updatedAt`). Shadow/ghost fields such as `role` or `isAdmin` are forbidden.

2. **Synced Gradebook Workspace (`/users/{userId}/gradebooks/{gradebookId}`)**
   - Every workspace document belongs exclusively to an existing parent `UserProfile` at `/users/{userId}` (`get(/databases/$(database)/documents/users/$(userId)).data.uid == request.auth.uid`).
   - Only the verified owner (`request.auth.uid == userId && request.auth.token.email_verified == true`) can create, read, update, or delete their workspace documents.
   - `ownerId` and `createdAt` are immutable after creation; `updatedAt` must always equal `request.time`.
   - Bounded sizes prevent resource exhaustion / Denial of Wallet:
     - Path IDs (`userId`, `gradebookId`) and state IDs (`activeGroupId`, `activeTabId`) must match `^[a-zA-Z0-9_-]+$` and be `<= 128` chars.
     - `students.size() <= 150`, `subjects.size() >= 1 && subjects.size() <= 30`, `groups.size() >= 1 && groups.size() <= 30`.
     - `schoolName.size() <= 160`, `teacherName.size() <= 160`.
   - Collection `list` queries on `/users/{userId}/gradebooks` explicitly enforce `resource.data.ownerId == request.auth.uid` without `get()` lookups.

---

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return `PERMISSION_DENIED`)

1. **Unauthenticated Read on Profile**: `GET /users/teacherA` with `auth == null`.
2. **Cross-Tenant PII Read**: `GET /users/teacherA` authenticated as `teacherB`.
3. **User Enumeration List Query**: `LIST /users` authenticated as `teacherA`.
4. **Unverified Email Create**: `CREATE /users/teacherA` with `auth.uid == "teacherA"` and `auth.token.email_verified == false`.
5. **Shadow / Privilege Escalation Field on Profile Create**: `CREATE /users/teacherA` including extra key `"isAdmin": true` or `"role": "admin"`.
6. **Profile `uid` Spoofing**: `CREATE /users/teacherA` with `uid: "teacherB"` while authenticated as `teacherA`.
7. **Forged Client Timestamp on Workspace Create**: `CREATE /users/teacherA/gradebooks/primary` with `createdAt: Timestamp(2020-01-01)` instead of server `request.time`.
8. **Orphaned Workspace Without Parent Profile**: `CREATE /users/teacherA/gradebooks/primary` when `/users/teacherA` does not exist.
9. **Cross-Tenant Workspace Write / `ownerId` Hijack**: `UPDATE /users/teacherA/gradebooks/primary` authenticated as `teacherB`, or attempting to change `ownerId` to `"teacherB"`.
10. **Immutable `createdAt` Tampering on Update**: `UPDATE /users/teacherA/gradebooks/primary` modifying `createdAt` or omitting `updatedAt == request.time`.
11. **Path / ID Poisoning (Oversized or Illegal Characters)**: `CREATE /users/teacherA/gradebooks/invalid$id_with_spaces_or_150_chars...` or setting `activeTabId` > 128 chars.
12. **Unbounded Array / Payload Exhaustion + Type Poisoning**: `UPDATE /users/teacherA/gradebooks/primary` with `students` list containing `151` items, `subjects` empty `[]`, `students[0]` set to `"string"` instead of map, or an unexpected ghost key `"isPremium": true`.
