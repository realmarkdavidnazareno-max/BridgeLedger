# BridgeLedger Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Default-Deny & Zero Public Data**: Unauthenticated callers cannot read or write any document in `/users/{userId}` or any nested subcollection.
2. **Strict Owner Isolation (PII Protection)**: Only the verified Firebase Auth owner (`request.auth.uid == userId && request.auth.token.email_verified == true`) can read, list, create, update, or delete their profile (`email`, `displayName`, budgets), transactions, tasks, goals, or deposits.
3. **Fresh Account Guarantee**: No server-side demo data is seeded into user accounts. Every new user profile explicitly starts with `0` balances, `0` budgets, and empty subcollections.
4. **Master Gate Relational Sync**: Every subcollection write (`transactions`, `tasks`, `goals`) requires the parent `/users/{userId}` document to exist. Every deposit write requires both `/users/{userId}` and `/users/{userId}/goals/{goalId}` to exist.
5. **Temporal & Ownership Immutability**: `ownerId` and `createdAt` (`== request.time` on create) cannot be altered on update. `updatedAt` must equal `request.time`.
6. **Strict Schema & No Ghost Fields**: Every `create` enforces `hasAll` + `hasOnly`, type guards, `.size()` bounds on every string, and regex guards on IDs (`^[a-zA-Z0-9_\-]+$`) and dates (`YYYY-MM-DD`). Every `update` validates the complete resulting document via `isValid[Entity](incoming())` and strictly limits modified keys via `affectedKeys().hasOnly(...)`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Unauthenticated read**: `GET /users/alice` with `auth = null`.
2. **Cross-user profile read (PII leak)**: `GET /users/alice` signed in as `bob`.
3. **Unverified email spoofing**: `CREATE /users/alice` signed in as `alice` with `email_verified: false`.
4. **Identity spoofing on create**: `CREATE /users/alice/transactions/tx1` with `{ ownerId: "bob", ... }`.
5. **Ghost / shadow field injection**: `CREATE /users/alice` with extra `{ isAdmin: true }`.
6. **ID poisoning attack**: `CREATE /users/alice/transactions/<200-char-invalid-id$!>`.
7. **Orphaned subcollection write**: `CREATE /users/ghost/goals/g1/deposits/d1` where parent goal does not exist.
8. **Negative amount injection**: `CREATE /users/alice/transactions/tx2` with `{ amount: -5000 }`.
9. **Client timestamp forgery**: `CREATE /users/alice/tasks/t1` with client-supplied `createdAt` != `request.time`.
10. **Owner reassignment on update**: `UPDATE /users/alice/goals/g1` changing `ownerId` from `"alice"` to `"mallory"`.
11. **Value poisoning on update**: `UPDATE /users/alice/goals/g1` setting `title` to a 5000-character string or boolean.
12. **Blanket list query by non-owner**: `LIST /users/alice/transactions` signed in as `bob`.
