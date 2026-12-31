# Security Summary

**Reviewed Files**: 9 (`server/firebaseAuth.ts`, `server/laptopRoutes.ts`, `server/laptopDb.ts`, `server.ts`, `src/lib/laptopClient.ts`, `src/components/StandaloneAdminApp.tsx`, `firestore.rules`, `storage.rules`, `package.json`)
**Issues Resolved**: 4 (in the current audit of the Laptop Disk Server + Google Sign-In architecture)

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Self-Registration Admin Escalation & Public Account List | `server/laptopDb.ts`, `server/laptopRoutes.ts` | 502, 329 | `registerUser` checked an unverified `email` parameter against the admin email and defaulted `emailVerified` to `true`, while `/api/auth/claim-admin` and `/api/auth/accounts` lacked authentication guards. | High | Fixed | Self-registration always assigns `member` with `emailVerified: false`, `/api/auth/claim-admin` and `/api/auth/accounts` require verified session authentication (`requireAdmin` / `requireUser`), and admin access is strictly verified via Google RS256 ID tokens (`verifyFirebaseIdToken`). |
| Existing Challenge Merge Ownership | `server/laptopDb.ts` | 2738 | `importCoupleArchive` did not verify partner membership or invite-code authorization when an incoming challenge matched an existing challenge ID on the laptop server. | High | Fixed | Merging into an existing challenge now requires the signed-in caller to already be a partner (`partnerIds.includes(uid)`) or hold a matching invite code for an open 1-partner challenge, and restricts entry backfills on existing records to `ownerId === uid`. |
| Push Dispatch Relationship & CSRF Checks | `server.ts` | 384, 2184, 2235 | `/api/push/notify-couple` and `/api/push/notify-circle-message` sent push alerts to caller-supplied user IDs without checking shared membership, and `/api/push/*` and `/api/social/upload*` lacked explicit same-origin guards. | Medium | Fixed | Added `requireSameOriginUploadOrPush` on upload and push routes, added rate limiting to `/api/push/notify-couple`, and enforced server-side membership checks (`listMyCoupleChallenges`, `listMyConversations`, `listMyGroupForums`) before delivering notifications. |
| Follow Edge Forge Prevention | `server/laptopDb.ts` | 3427 | `mergeUserCommunityData` accepted incoming `followers` edges from callers, allowing synthetic follow relationships to be written for other users. | Low | Fixed | Removed inbound `followers` writes so user migration only imports the authenticated caller's own outgoing `following` list. |

> **Dependency Audit Note**:
> - `bun audit` flags transitive `glob` / `minimatch` advisories only inside build-time PWA bundling (`vite-plugin-pwa > workbox-build`), and an advisory on `xlsx` (`0.18.5`), which is used strictly client-side to *export* `.xlsx` spreadsheets generated from the user's own ledger (never to parse untrusted external files).

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Cryptographic Google Sign-In Verification | `server/firebaseAuth.ts` | Every Google Sign-In JWT is verified locally on your server using Google's RS256 x509 certificates (`securetoken@system.gserviceaccount.com`), checking `alg === 'RS256'`, `aud`, `iss`, expiration, verified email/phone, and admin identity (`realmarkdavidnazareno@gmail.com`). |
| Tamper-Proof Session Cookies | `server/laptopRoutes.ts` | Session cookies (`bl_session`) are HMAC-SHA256 signed with timing-safe verification, marked `HttpOnly`, and configured with `SameSite=None; Secure; Partitioned` over HTTPS plus same-origin checks (`isSameOriginBrowserRequest`) on all state-changing routes. |
| Strict Data Isolation (IDOR Protection) | `server/laptopRoutes.ts`, `server/laptopDb.ts` | Personal Ledger, Legal Agreements, Private Chats, Group Forums, and Couples 365 routes verify the authenticated UID via `requireUser` and restrict reads/writes strictly to the record owner, conversation/forum members, or challenge partners. |
| Path Confinement & Input Bounds | `server/laptopDb.ts`, `server.ts` | IDs are sanitized (`sanitizeDbId`), URLs reject unsafe schemes (`javascript:`, `data:text/html`), uploaded files require matching magic bytes + UUID names inside `SOCIAL_MEDIA_DIR`, and `path.resolve` confinement prevents directory traversal. |
| Admin Two-Layer Console Lock | `server.ts` | `/api/admin/*` routes enforce both verified Google Admin Sign-In and a scrypt-hashed second-layer password with per-IP + global brute-force lockouts. |
| Offline Client Vault & Browser Headers | `server.ts`, `src/lib/*` | Local offline device vaults use AES-GCM / PBKDF2 encryption in the browser, and all server responses include `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Content-Security-Policy` restrictions, and HSTS over HTTPS. |

## PoC Verification

### Self-Registration Email Escalation & Account Enumeration

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Role Enforcement & Unauthenticated Account Listing |
| Impact | High |
| Affected File | `server/laptopDb.ts:499`, `server/laptopRoutes.ts:329` |
| Test Scenario | An unauthenticated request sends `POST /api/auth/register` with `email: "realmarkdavidnazareno@gmail.com"` or `POST /api/auth/claim-admin`, or calls `GET /api/auth/accounts` without signing in. |

#### How It Was Fixed
Removed email-based role promotion in `registerUser`, forced `emailVerified: false` on password registrations, required `requireUser` on `/api/auth/accounts`, and restricted `/api/auth/claim-admin` behind `requireAdmin`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Caller submits `POST /api/auth/register` with `email` matching the admin email | `/api/auth/register` ignores `email` and passes `asFirstAdmin: false` |
| 2 | `laptopDb.registerUser` at `server/laptopDb.ts:502` evaluates role & verification | Sets `role: 'member'` and `emailVerified: false`; unit test confirms `isAuthorizedAdminUser(fakeAdmin.user) === false` |
| 3 | Unauthenticated caller hits `POST /api/auth/claim-admin` or `GET /api/auth/accounts` | `requireAdmin` / `requireUser` rejects immediately with HTTP `401`/`403` (**Handled Safely**) |

#### Conclusion
**Fix Verified** - Admin privileges and `/api/db/admin/*` endpoints can only be accessed with a cryptographically verified Google Sign-In session for the administrator account.

### Unauthorized Couples 365 Challenge Hijack via Archive Import

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Ownership Check on Existing Shared Record Merge |
| Impact | High |
| Affected File | `server/laptopDb.ts:2738` |
| Test Scenario | A signed-in third user (`fb_stranger_hijacker`) calls `POST /api/db/couples/import` referencing an existing challenge ID (`cc_shared_firestore`) and attempting to inject a deposit entry. |

#### How It Was Fixed
Added an authorization gate in `importCoupleArchive` requiring existing records to already include `uid` in `partnerIds` (or match an open 1-partner invite code) and restricting entry backfills on existing records to `rawEntry.ownerId === uid`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Authenticated non-partner posts `{ challenges: [{ challenge: { id: 'cc_shared_firestore', partnerIds: ['fb_stranger_hijacker'] }, entries: [...] }] }` | Request enters `laptopDb.importCoupleArchive` |
| 2 | Lookup finds `targetRecord` (`server/laptopDb.ts:2736`), checks `targetRecord.partnerIds.includes(uid)` and `canJoinViaInvite` (`server/laptopDb.ts:2739-2748`) | Both evaluate to `false` for the non-partner |
| 3 | Loop executes `continue` before mutating challenge or entries (`challengesImported: 0`, `entriesImported: 0`) | **Handled Safely** |

#### Conclusion
**Fix Verified** - Only the challenge creator or their invited partner can import or backfill Couples 365 challenge data.

### Unverified Push Notification Spoofing

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Relationship Check & Origin Validation on Push Endpoints |
| Impact | Medium |
| Affected File | `server.ts:384`, `server.ts:2184`, `server.ts:2235` |
| Test Scenario | A signed-in user posts `POST /api/push/notify-couple` targeting an unrelated user's `recipientUid` who does not share a Couples 365 challenge with them. |

#### How It Was Fixed
Added `requireSameOriginUploadOrPush` across upload/push routes and verified shared challenge/conversation/forum membership on the server before dispatching web push alerts.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Authenticated user submits `POST /api/push/notify-couple` with `recipientUid` of an unrelated user | Handler validates origin and rate limit (`server.ts:2237`) |
| 2 | Server calls `laptopDb.listMyCoupleChallenges(uid)` (`server.ts:2261`) and checks for a challenge containing `recipientUid` | No shared challenge matches |
| 3 | Route returns HTTP `403` without invoking `sendPushToTargets` | **Handled Safely** |

#### Conclusion
**Fix Verified** - Push notifications can only be sent between real co-participants in a shared chat, group forum, or Couples 365 challenge.
