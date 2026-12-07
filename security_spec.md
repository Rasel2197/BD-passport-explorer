# Security Specification — BD Passport Extractor

## 1. Data Invariants
1. Every document in `/passport_records/{recordId}` MUST belong to an authenticated, email-verified user (`request.auth != null && request.auth.token.email_verified == true`) whose `uid` equals `ownerId`.
2. Document IDs (`recordId`) MUST match `^[a-zA-Z0-9_-]+$` and be at most 128 characters.
3. No blanket reads or client-delegated list queries: `get`, `list`, `update`, and `delete` are strictly gated on `existing().ownerId == request.auth.uid`.
4. `createdAt` and `updatedAt` MUST equal `request.time` on `create`. On `update`, `createdAt`, `ownerId`, and `processedAtText` are immutable (`incoming().field == existing().field`), and `updatedAt` MUST equal `request.time`.
5. Strict key allowlisting (`hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on update) prevents shadow fields and privilege escalation.
6. Every string field has an explicit `.size()` bound matching `firebase-blueprint.json`.

## 2. Dirty Dozen Attack Payloads (All Must Return PERMISSION_DENIED)
1. Unauthenticated `get` or `list` on `/passport_records`.
2. Authenticated user with `email_verified: false` creating a record in `/passport_records`.
3. Identity spoofing: `create` with `ownerId: "other-user-uid"` while signed in as `user-a`.
4. Cross-tenant `get` or `delete` on another user's `/passport_records/{recordId}`.
5. Cross-tenant `list` query without `where('ownerId', '==', request.auth.uid)`.
6. Shadow field injection: `create` payload containing an extra `isAdmin: true` key.
7. Update shadow field injection: `update` payload modifying `ownerId` or adding `verified: true`.
8. Immutable `createdAt` tampering: `update` payload changing `createdAt` to a past timestamp.
9. Immutable `processedAtText` tampering: `update` payload overwriting the original `processedAtText`.
10. Client-forged `updatedAt` timestamp: `update` with a client-supplied timestamp instead of `request.time`.
11. Resource poisoning (ID): `create` at `/passport_records/` with a 200-char or `../` invalid `recordId`.
12. Resource poisoning (payload): `create` or `update` with a 500-char `passportNumber` or non-string `surname: 12345`.
