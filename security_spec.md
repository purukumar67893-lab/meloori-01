# Security Specification — Meloori Accounts, Library Sync & Quota Protection

## 1. Data Invariants

1. **Identity Isolation**: A user can only read, create, update, or delete their own `/user_profiles/{userId}`, `/user_profiles/{userId}/private/{docId}`, `/user_profiles/{userId}/liked_tracks/{trackId}`, `/user_profiles/{userId}/recent_tracks/{trackId}`, `/user_profiles/{userId}/playlists/{playlistId}`, `/user_profiles/{userId}/playlists/{playlistId}/tracks/{trackId}`, `/user_usage/{userId}`, and `/ai_generations/{generationId}` documents where `request.auth.uid == userId` and `request.auth.token.email_verified == true`.
2. **PII Isolation**: User email addresses are stored exclusively in `/user_profiles/{userId}/private/account` with owner-only `get`/`create`/`update` access (`allow list: if false`, `allow delete: if false`).
3. **Referential Integrity & Field Bounds**:
   - Subcollections (`liked_tracks`, `recent_tracks`, `playlists`) require an existing parent `/user_profiles/{userId}` document.
   - Playlist tracks require an existing parent `/user_profiles/{userId}/playlists/{playlistId}` document.
   - All saved track and playlist fields enforce strict types, non-empty required identifiers, bounded string lengths, and server-side `request.time` timestamps (`savedAt`, `createdAt`, `updatedAt`).
4. **Immutable Ownership & Timestamps**: `uid`, `id`, and `createdAt` cannot be modified on updates, and `affectedKeys().hasOnly(...)` prevents shadow field injection.
5. **Fixed Legacy Allowance & Anti-Bypass**: Legacy `/user_usage/{userId}` keeps `dailyLimit == 15`, monotonic increments, temporal reset verification (`request.time.toMillis() >= existing.nextResetAtMs`), and `allow delete: if false`.

## 2. The "Dirty Dozen" Attack Payloads

1. Unauthenticated read/write to `/user_profiles/userA` or `/user_profiles/userA/liked_tracks/track1`.
2. Authenticated `userB` attempting to read, list, create, update, or delete `/user_profiles/userA/playlists/pl1`.
3. `userA` attempting write/list/get operations with `email_verified: false`.
4. `userA` performing a collection-wide `list` query on `/user_profiles` or `/user_profiles/userA/private`.
5. `userA` injecting shadow fields (`isAdmin: true`, `role: "admin"`) into `/user_profiles/userA` or `/user_profiles/userA/playlists/pl1`.
6. `userA` tampering with `uid` or `id` on create or update inside `/user_profiles/userA/liked_tracks/track1`.
7. `userA` passing spoofed past/future `createdAt`, `updatedAt`, or `savedAt` timestamps instead of `request.time`.
8. `userA` creating `/user_profiles/userA/playlists/pl1/tracks/t1` without an existing parent playlist document.
9. `userA` creating `/user_profiles/userA` with `dailyLimit: 9999` instead of `15`.
10. `userA` updating `/user_usage/userA` to reset `usedCredits: 0` before `request.time >= existing.nextResetAtMs`.
11. `userA` deleting `/user_usage/userA` or `/user_profiles/userA/private/account` to bypass constraints.
12. `userA` creating `/ai_generations/{id}` with `uid: "userB"` or oversized payload strings.
