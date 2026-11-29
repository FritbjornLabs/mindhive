# MindHive Forensic Cloud Security Specification

## 1. Data Invariants

1. **Identity & Ownership Invariant**: Every `ForensicSession` and `ForensicObservation` document must have an `ownerId` matching `request.auth.uid`, and the user must be authenticated with `request.auth.token.email_verified == true`.
2. **Relational Parent-Child Gate Invariant**: A `ForensicObservation` at `/forensicSessions/{sessionId}/observations/{observationId}` cannot be created, read, or deleted unless the parent `/forensicSessions/{sessionId}` exists and `get(/databases/$(database)/documents/forensicSessions/$(sessionId)).data.ownerId == request.auth.uid`, and `incoming().sessionId == sessionId`.
3. **Terminal State Locking Invariant**: Once a `ForensicSession` transitions to `status == 'archived'`, no further updates are permitted (`existing().status != 'archived'`).
4. **Strict Key & Size Boundary Invariant**: All document writes enforce `hasAll` and `hasOnly` on allowed keys, regex ID checks (`^[a-zA-Z0-9_\-]+$`, max 128 chars), and explicit `.size()` bounds on every string field.
5. **Temporal Integrity Invariant**: `createdAt` and `updatedAt` must equal `request.time`, and `createdAt` + `ownerId` are immutable on updates.

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Unauthenticated Write**: Creating a `ForensicSession` with `request.auth == null` -> `PERMISSION_DENIED`.
2. **Unverified Email Spoof**: Creating a `ForensicSession` with `email_verified == false` -> `PERMISSION_DENIED`.
3. **Identity Spoofing on Create**: Creating a `ForensicSession` where `ownerId != request.auth.uid` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection on Create**: Creating a `ForensicSession` with an undeclared field `isAdminVerified: true` -> `PERMISSION_DENIED`.
5. **Oversized String Denial-of-Wallet**: Creating a `ForensicSession` with `title.size() > 300` or `transcriptSummary.size() > 10000` -> `PERMISSION_DENIED`.
6. **ID Poisoning**: Creating a document with an invalid ID containing spaces or special characters -> `PERMISSION_DENIED`.
7. **Owner Mutation on Update**: Updating `ownerId` or `createdAt` on an existing `ForensicSession` -> `PERMISSION_DENIED`.
8. **Terminal State Bypass**: Updating a `ForensicSession` whose existing `status` is `'archived'` -> `PERMISSION_DENIED`.
9. **Client Timestamp Forgery**: Creating or updating a `ForensicSession` where `createdAt != request.time` or `updatedAt != request.time` -> `PERMISSION_DENIED`.
10. **Orphaned Observation Write**: Creating a `ForensicObservation` under a non-existent `sessionId` or a `sessionId` owned by another user -> `PERMISSION_DENIED`.
11. **Cross-Tenant List Scraping**: Listing `/forensicSessions` without filtering `resource.data.ownerId == request.auth.uid` -> `PERMISSION_DENIED`.
12. **Observation Mutation**: Attempting to update an immutable `ForensicObservation` log entry -> `PERMISSION_DENIED`.
