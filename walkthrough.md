# Security Summary

**Reviewed Files**: 14
**Issues Resolved**: 6

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Password Recovery Disclosure | `server.ts` | 401 | `POST /api/auth/forgot-password` returned the generated `recoveryCode` directly in the unauthenticated JSON response body and differentiated missing vs existing accounts. | High | Fixed | Removed `recoveryCode` from HTTP responses, returned a uniform response message for all emails, and reset `resetAttempts` server-side. |
| Reset Code Brute-Force & Timing | `server.ts` & `server/auth.ts` | 428 | Password reset compared recovery token hashes with `===` and had no per-account failed-attempt lockout. | Medium | Fixed | Added `timingSafeHexMatch` (`crypto.timingSafeEqual`) and enforced a 5-attempt cap that clears the token and returns `429`. |
| CORS & Cross-Origin Mutations | `server.ts` | 96 | `/api` did not enforce an `Origin` allowlist on state-changing requests or configure explicit `Strict-Transport-Security` / `Cross-Origin-Opener-Policy` headers. | Medium | Fixed | Added `/api` Origin validation against same-host, `APP_URL`, and `ALLOWED_ORIGINS` (blocking untrusted `Origin` mutations with `403`) plus COOP and HTTPS HSTS headers. |
| Rate Limiting Coverage | `server.ts` | 150 | Rate limiting protected 4 credential endpoints while leaving `/api/auth/demo-session`, `/api/upload/*`, and `/api/assistant/ask` unthrottled. | Medium | Fixed | Added sliding-window `apiRateLimiter` (`80` requests per 5 minutes) across demo-session, file upload parse/commit, and assistant endpoints. |
| Legacy `.xls` Upload Handling | `server.ts` | 680 | Legacy binary `.xls` filenames bypassed OOXML zip signature validation and were passed into `ExcelJS.xlsx.load`. | Low | Fixed | Rejected `.xls` explicitly with `400` and enforced OOXML `PK` signature checks strictly on `.xlsx` files. |
| Silent Local Fallback After Errors | `src/utils/api.ts` | 62 | Transient network or server errors could fall back to browser-local `localStorage` data silently instead of surfacing real backend errors. | Medium | Fixed | Tracked `backendConfirmed` once Express returns JSON so real backend/network errors surface cleanly instead of falling back locally. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Session Signing & Passwords | `server/auth.ts` | Passwords use per-user salted `scrypt` hashing (`timingSafeEqual` verification), and sessions use HMAC-SHA256 signed `HttpOnly` cookies / Bearer tokens with startup warning in production when `SESSION_SECRET` is unset or short. |
| Role-Based Data Isolation | `src/shared/workspaceService.ts` & `server.ts` | `requireRole` middleware and `redactDatasetForRole` filter financial expenses, purchase costs, GST configs, and campaigns strictly server-side before returning Manager or Employee responses. |
| API Keys & Secrets | `server/ai.ts` & `.env.example` | `GEMINI_API_KEY` and `SESSION_SECRET` are read strictly server-side via `process.env` and never bundled into client assets or UI. |
| CSV/Excel Formula Escaping | `src/shared/workspaceService.ts` & `src/utils/exportReports.ts` | `sanitizeSpreadsheetCell` prefixes leading `=`, `+`, `-`, `@`, `\t`, and `\r` characters with `'` before spreadsheet serialization. |

---

## PoC Verification

### Unauthenticated Password Recovery Disclosure & Reset Brute-Force

#### Summary
| Field | Value |
|---|---|
| Issue Type | Sensitive recovery token exposure in API response and missing failed-attempt lockout |
| Impact | High |
| Affected File | `server.ts:401-458` |
| Test Scenario | `POST /api/auth/forgot-password` with `{ "email": "sec...@example.com" }` followed by 6 `POST /api/auth/reset-password` requests with invalid `recoveryCode` values (`WRONG0`–`WRONG5`). |

#### How It Was Fixed
`POST /api/auth/forgot-password` stores only the SHA-256 hash, expiration, and zeroed attempt counter server-side while returning an identical generic JSON object with no `recoveryCode` property. `POST /api/auth/reset-password` compares hashes using `timingSafeHexMatch` and invalidates the token (`429`) once `resetAttempts >= 5`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `POST /api/auth/forgot-password` receives target email at `server.ts:401` | Generates 12-char uppercase hex code, stores `sha256` hash + expiry + `resetAttempts = 0` |
| 2 | Handler returns `genericResponse` at `server.ts:424` | `recoveryCode` is absent from HTTP JSON (`false`); response matches unknown-email response |
| 3 | Six `POST /api/auth/reset-password` requests send invalid codes (`WRONG0`–`WRONG5`) | First 5 fail at `timingSafeHexMatch` (`server.ts:452`, `400`), incrementing `resetAttempts`; 6th hits guard (`server.ts:439`), clears `resetTokenHash`, returns `429` |

#### Conclusion
**Fix Verified** - Recovery codes are never returned over unauthenticated HTTP responses, and repeated invalid reset attempts lock and purge the active recovery token.

### Cross-Origin State Mutation Rejection & Legacy `.xls` Upload Guard

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Origin allowlist on `/api` state mutations and unguarded `.xls` routing |
| Impact | Medium |
| Affected File | `server.ts:96-125, 680-684` |
| Test Scenario | `POST /api/ledger/quick` carrying `Origin: https://untrusted-origin.example` and `POST /api/upload/parse` with `filename: "legacy.xls"`. |

#### How It Was Fixed
An `/api` middleware verifies incoming `Origin` headers against the request `Host`, `APP_URL`, and `ALLOWED_ORIGINS`, blocking untrusted cross-origin state-changing requests with `403`. In `/api/upload/parse`, `.xls` filenames return `400` immediately prior to ExcelJS parsing.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `POST /api/ledger/quick` arrives with `Origin: https://untrusted-origin.example` | Enters `/api` Origin guard at `server.ts:96` |
| 2 | `sameHost` and `allowedOrigins.has(origin)` both evaluate false at `server.ts:109` | Middleware rejects `POST` request with `403` before route handlers execute |
| 3 | `POST /api/upload/parse` receives `{ filename: "legacy.xls" }` | Hits explicit `.xls` branch at `server.ts:680` and returns `400` without invoking `ExcelJS` |

#### Conclusion
**Fix Verified** - Untrusted cross-origin mutations and unsupported legacy binary `.xls` payloads are blocked cleanly before reaching workspace state or spreadsheet parsers.
