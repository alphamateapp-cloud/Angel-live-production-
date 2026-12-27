# Angel Live Security Specification (Phase 0)

## 1. Data Invariants
1. **PII Isolation**: User email, wallet balances (`coins`, `diamonds`), and private inventory reside strictly in `/users/{userId}` and are readable/writable only by `request.auth.uid == userId`. Public discovery reads `/public_profiles/{userId}` which contains zero PII.
2. **Master Gate for Chat Subcollections**: Messages under `/chats/{chatId}/messages/{messageId}` require `get(/databases/$(database)/documents/chats/$(chatId)).data.participantIds.hasAny([request.auth.uid])`. Kicking a user removes them from `participantIds`, synchronously revoking read/write access to all messages.
3. **Immutable Ownership & Timestamps**: `uid`, `ownerId`, `hostId`, `authorId`, `creatorId`, `senderId`, and `createdAt` are immutable after creation. All `createdAt`/`updatedAt` timestamps must match `request.time`.
4. **Terminal State Locking**: Once a `LiveRoom` transitions `status` from `'live'` to `'ended'`, no further updates are permitted.
5. **Strict Key & Size Enforcement**: Every create verifies `keys().hasAll(...) && keys().hasOnly(...)`; every update validates via `isValid[Entity](incoming())` and named action branches using `affectedKeys().hasOnly(...)`; every string and array has strict upper size bounds; all single-doc path variables pass `isValidId(...)`.
6. **Secure List Queries**: No blanket `allow list: if isSignedIn();`. Public social feeds enforce `resource.data.visibility == 'public'` (or `resource.data.status == 'live'`); chats enforce `resource.data.participantIds.hasAny([request.auth.uid])`; private users disallow listing entirely.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **PII Leak Attempt**: User B calls `get` on `/users/userA` -> MUST return `PERMISSION_DENIED`.
2. **Identity Spoofing on Reel**: User A creates `/reels/reel1` with `authorId: "userB"` -> MUST return `PERMISSION_DENIED`.
3. **Shadow Field Injection**: User A updates `/public_profiles/userA` adding `isSuperAdmin: true` -> MUST return `PERMISSION_DENIED`.
4. **ID Poisoning**: User A creates `/rooms/` with 1.5KB invalid document ID containing `$` or `/` -> MUST return `PERMISSION_DENIED`.
5. **Kicked Member Chat Read**: User B (removed from `chat.participantIds`) attempts to read `/chats/chat1/messages/msg1` -> MUST return `PERMISSION_DENIED`.
6. **Non-Sender Message Edit**: User B attempts to edit User A's chat message text -> MUST return `PERMISSION_DENIED`.
7. **Timestamp Forgery**: User A creates a Reel with backdated `createdAt` (`2020-01-01`) instead of `serverTimestamp()` -> MUST return `PERMISSION_DENIED`.
8. **Ended Room Mutation**: User attempts to boost PK score on a room where `status == 'ended'` -> MUST return `PERMISSION_DENIED`.
9. **Array Bomb (Denial of Wallet)**: User updates `public_profiles.badges` with 500 entries -> MUST return `PERMISSION_DENIED`.
10. **Non-Admin Group Kick**: Non-admin member attempts to remove another member from `chats/{chatId}.participantIds` -> MUST return `PERMISSION_DENIED`.
11. **Unverified Email Write**: User with `email_verified: false` attempts to create a room -> MUST return `PERMISSION_DENIED`.
12. **Cross-Thread Chat Scrape**: User C executes `list` on `/chats` without matching `participantIds` -> MUST return `PERMISSION_DENIED`.
