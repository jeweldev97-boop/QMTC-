# Security Specification — MTC System Auth & Allowlist

## 1. Data Invariants
1. **Default Deny**: Unauthenticated or unverified (`email_verified != true`) requests have zero read/write access to any collection (`allowlist`, `accessRequests`).
2. **PII Isolation (`allowlist/{emailId}`)**: Non-admin users can ONLY `get` their own `allowlist/{userEmail()}` record to check active authorization and role. Listing or reading another user's allowlist record is strictly restricted to active verified Admins.
3. **Bootstrap & Privilege Integrity**:
   - Only verified Admins (`isBootstrapAdmin()` or active `role == 'admin'` in `allowlist`) can create, update, or delete `allowlist` entries.
   - Operators cannot escalate their own role or toggle `active` on their own or others' allowlist records.
4. **Access Request Containment (`accessRequests/{emailId}`)**:
   - A verified non-allowlisted user can ONLY create or `get` `accessRequests/{userEmail()}` where `uid == request.auth.uid`, `email == userEmail()`, `status == 'pending'`, and timestamps equal `request.time`.
   - Requesters cannot set `status` to `'approved'`, cannot list other requesters, and cannot modify requests once `'approved'` or `'rejected'` (except Admin).
5. **Strict Schema & Bounds**: Every write validates exact required + allowed keys (`hasAll` / `hasOnly`), string `.size()` bounds, regex email ID matching, and immutable `createdAt` / `requestedAt` / `email` / `uid`.

## 2. Dirty Dozen Attack Vectors (Expected: PERMISSION_DENIED)
1. Unauthenticated read on `/allowlist/aisomoy7@gmail.com`.
2. Unverified email (`email_verified: false`) reading `/allowlist/{self}` even if email matches.
3. Operator attempting `list` on `/allowlist` to scrape team emails.
4. Operator attempting `get` on another user's `/allowlist/other@gmail.com`.
5. Non-admin creating `/allowlist/attacker@gmail.com` with `role: 'admin'`.
6. Non-admin updating their own `/allowlist/{self}` to change `role` from `'operator'` to `'admin'`.
7. Admin writing a shadow field (e.g., `superPower: true`) into `/allowlist/{email}`.
8. Admin spoofing `createdAt` or mutating immutable `createdAt` / `email` on update.
9. Outsider creating `/accessRequests/other@gmail.com` (email/path spoofing).
10. Outsider creating `/accessRequests/{self}` with `status: 'approved'` (self-approval bypass).
11. Outsider creating `/accessRequests/{self}` with a `uid` belonging to another user.
12. Outsider updating `/accessRequests/{self}` after Admin marks it `'rejected'` or `'approved'`.

## 3. App Settings Sync Invariants (`/appSettings/*`)
1. **Branding Public Read (Zero PII)**: `/appSettings/branding` allows `get` only (`list: if false;`) so the Login screen displays the synced company logo/name before sign-in, and strictly forbids any user emails or secrets in its schema.
2. **Workspace & Plant Settings Isolation**: `/appSettings/shared`, `/appSettings/plant1`, and `/appSettings/plant2` allow `get` ONLY for verified, active allowlisted users (`isActiveAuthorizedUser()`); `list` is denied.
3. **Admin-Only Settings Mutation**: Only active verified Admins (`isAdmin()`) may create or update `/appSettings/*` documents; `delete` is always denied.
4. **Schema & Bounds Enforcement**: Every `/appSettings/*` write enforces exact `hasAll`/`hasOnly` key sets, string length limits, list bounds (`signatories.size() <= 20`), and server-set `updatedAt == request.time`.

## 4. App Settings Attack Vectors (Expected: PERMISSION_DENIED)
1. Unauthenticated or non-admin user updating `/appSettings/branding`.
2. Any user attempting `list` on `/appSettings`.
3. Unauthenticated or non-allowlisted user reading `/appSettings/shared` or `/appSettings/plant1`.
4. Disabled (`active: false`) user reading `/appSettings/shared` or `/appSettings/plant1`.
5. Active operator updating `/appSettings/shared` to alter `calcConfig` or disable `adminLock`.
6. Active operator updating `/appSettings/plant1` to tamper with signatories or letterhead.
7. Admin writing an arbitrary/oversized document `/appSettings/unknownDoc`.
8. Admin spoofing `updatedAt` timestamp or injecting unknown shadow fields into `/appSettings/branding`.
