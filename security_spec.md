# Kaelimnor Online Multiplayer — Firestore Security Specification

## 1. Data Invariants
1. **Collection Path**: Only `/games/{roomCode}` is accessible; all other paths default-deny (`allow read, write: if false`).
2. **Room Code Integrity**: `{roomCode}` must strictly match `^[ABCDEFGHJKLMNPQRSTUVWXYZ]{4}$` (4 uppercase letters, no ambiguous `O/I/0/1`) and match `data.roomCode`.
3. **Authentication**: Only authenticated users (either Firebase Anonymous Auth or verified Google Sign-In with `email_verified == true`) may access rooms.
4. **No Collection Scraping**: `allow list` on `/games` is strictly `false`. Players must know the exact 4-letter `roomCode` to `get` a room.
5. **Host Creation**: On `create`, `hostId` must equal `request.auth.uid`, `guestId` must be `null`, `status` must be `'waiting'`, `version` must be `0`, and `createdAt == updatedAt == request.time`.
6. **Guest Join Action**: Only allowed when `existing().status == 'waiting' && existing().guestId == null`, by a distinct authenticated user (`request.auth.uid != existing().hostId`), setting `guestId == request.auth.uid`, `status == 'playing'`, `version == existing().version + 1`, and `updatedAt == request.time`.
7. **Gameplay Action Update**: Only allowed when `existing().status == 'playing'`, strictly by `existing().hostId` or `existing().guestId`, keeping `roomCode`, `hostId`, `guestId`, `hostName`, `guestName`, and `createdAt` immutable, incrementing `version` by exactly `+1`, setting `updatedAt == request.time`, and transitioning `status` only to `'playing'` or `'finished'`.
8. **Terminal State Lock**: Once `existing().status == 'finished'`, NO further updates or deletes are allowed.
9. **Strict Key Allowlist**: No undeclared/shadow fields may ever be written (`hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on every update action).

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Read/Write**: `request.auth == null` attempting `get` or `create` on `/games/KLMN`.
2. **Collection Scraping (`list`)**: Authenticated user listing `/games` without knowing a room code.
3. **ID Poisoning**: Creating `/games/INVALID_LONG_CODE_123456` (fails `isValidRoomCode`).
4. **Host Spoofing on Create**: User A creating `/games/KLMN` with `hostId: "userB"`.
5. **State Shortcutting on Create**: Creating `/games/KLMN` directly with `status: "playing"` or `version: 5`.
6. **Shadow Field Injection on Create**: Creating `/games/KLMN` with an extra key `isAdmin: true`.
7. **Client Timestamp Forgery**: Creating/updating with a client-supplied `updatedAt` != `request.time`.
8. **Host Self-Join**: Host (`hostId == request.auth.uid`) trying to join as `guestId` on their own waiting room.
9. **Third-Party Hijack**: User C trying to push a `gameState` update on a `playing` room owned by User A & User B.
10. **Version Replay / Skip**: Participant pushing an update with `version: existing.version` or `version: existing.version + 2`.
11. **Immutable Field Mutation**: Participant modifying `hostId`, `guestId`, `roomCode`, or `createdAt` during a `playing` update.
12. **Post-Finish Tampering**: Participant attempting to update `gameState` or revert `status` after `existing().status == 'finished'`.
