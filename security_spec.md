# Jivanlekh Firestore Security Specification

## 1. Data Invariants
1. Every document under `/users/{userId}` and its subcollections (`notes`, `notebooks`, `tags`, `attachments`, `settings`, `backups`) belongs strictly to `userId` (`ownerId == request.auth.uid == userId`).
2. Only verified authenticated users (`request.auth != null && request.auth.token.email_verified == true`) can read or write their own `/users/{userId}` tree.
3. No blanket list queries or cross-user reads are permitted; every `allow list` validates `resource.data.ownerId == request.auth.uid`.
4. All document IDs (`userId`, `noteId`, `notebookId`, `tagId`, `attachmentId`, `settingId`, `backupId`) must match `^[a-zA-Z0-9_\\-]+$` and have length <= 128.
5. `ownerId` and `createdAt` are immutable after document creation.
6. Every `create` and `update` enforces strict key allowlists (`hasAll` + `hasOnly` on create; `affectedKeys().hasOnly(...)` on update) and type/size bounds matching `firebase-blueprint.json`.
7. `users/{userId}` must exist (Master Gate via `exists` / `get`) before subcollection writes succeed, ensuring immediate access control tied to the parent user document.

## 2. The "Dirty Dozen" Adversarial Payloads
1. Unauthenticated read/write to `/users/u1/notes/n1` -> `PERMISSION_DENIED`.
2. Authenticated user `u2` attempting `get` or `list` on `/users/u1/notes` -> `PERMISSION_DENIED`.
3. Unverified email user (`email_verified == false`) attempting to create `/users/u1/notes/n1` -> `PERMISSION_DENIED`.
4. Identity spoofing: user `u2` creating `/users/u2/notes/n1` with `ownerId: "u1"` -> `PERMISSION_DENIED`.
5. Shadow field injection: user `u1` creating `/users/u1` with `{ ..., isAdmin: true }` -> `PERMISSION_DENIED`.
6. Path ID poisoning: user `u1` creating `/users/u1/notes/` with 200-char or invalid ID `../evil` -> `PERMISSION_DENIED`.
7. Oversized payload DoS: user `u1` creating a note with `title` > 500 chars or `content` > 500,000 chars -> `PERMISSION_DENIED`.
8. Unbounded array attack: user `u1` creating a note with 100 tags (> max 30 tags) -> `PERMISSION_DENIED`.
9. Immutable owner tampering: user `u1` updating `/users/u1/notes/n1` to change `ownerId` -> `PERMISSION_DENIED`.
10. Immutable timestamp tampering: user `u1` updating `/users/u1/notes/n1` to change `createdAt` -> `PERMISSION_DENIED`.
11. Unwhitelisted action update: user `u1` updating `/users/u1` with extra unexpected key `shadowPlan: "enterprise"` -> `PERMISSION_DENIED`.
12. Invalid `proPlan` enum value (`proPlan: "hacked_lifetime"`) on `/users/u1` -> `PERMISSION_DENIED`.
