# PIZPREDICT AI — Technical Documentation

## 1. Architecture Overview
PIZPREDICT AI is organized as a modular React + TypeScript Single Page Application paired with a hardened Express backend (`server.ts`) sharing deterministic analytics and validation logic (`src/shared/`).

```text
├── server.ts                  # Express entrypoint, security headers, CORS, rate limiters, API routes, static serving
├── server/
│   ├── auth.ts                # scrypt password hashing, HMAC-SHA256 session signing, timingSafeHexMatch, RBAC middleware
│   ├── store.ts               # Atomic file persistence with serialized write queue & corruption backup recovery
│   ├── ai.ts                  # RBAC-scoped Gemini synthesis + deterministic fallback answers
│   └── integration.test.ts    # End-to-end API, RBAC, upload, recovery, CORS & persistence integration tests
├── src/
│   ├── shared/
│   │   ├── types.ts           # Canonical domain contracts & 17 workspace NavSectionIds
│   │   ├── analyticsEngine.ts # Deterministic KPI, product ranking, OLS forecast, GST, insights & What-If engine
│   │   ├── dataProcessor.ts   # CSV normalization, strict calendar date validation, smart column detection
│   │   ├── workspaceService.ts# Role redaction, quick ledger validation, upload batch commit, formula escaping
│   │   └── analyticsEngine.test.ts # Pure calculation, validation & RBAC unit tests
│   ├── utils/
│   │   ├── api.ts             # Transport layer with strict live-backend confirmation & local static-preview fallback
│   │   ├── localFallbackApi.ts# Browser-local fallback engine when deployed purely as static files
│   │   └── exportReports.ts   # PDF (jsPDF) and sanitized Excel (.xlsx via ExcelJS) export generators
│   └── components/            # Lazy-loaded workspace views across all 17 sections + LayoutShell + AuthView
└── public/                    # favicon.svg, robots.txt, sitemap.xml
```

---

## 2. Deterministic Analytics & AI Grounding Contract
All financial values shown in the UI originate deterministically from `src/shared/analyticsEngine.ts`:
- **Quantity Inference:** `computeQuantityFromRevenue(revenue, unitPrice)` guards against non-positive or non-finite prices and calculates `Math.round((revenue / price) * 100) / 100`.
- **Product Revenue Trends (`classifyProductRevenueTrends`):** Deterministically assigns `Very High`, `High`, `Moderate`, `Low`, and `Very Low` tiers based on period revenue and marks exact ties transparently (`isTied: true`).
- **Forecasting (`computeForecast`):** Requires `>= 3` monthly aggregates. Computes OLS linear slope + residual standard error (`lowestPrediction <= averagePrediction <= highestPrediction`), adding multiplicative seasonal indices when `>= 12` months exist.
- **GST Summary (`computeGstSummary`):** Evaluates `regular`, `composition` (`1%` output turnover estimate, zero ITC), and `unregistered` states across `intra_state` (CGST/SGST split) and `inter_state` (IGST).
- **AI Assistant Grounding (`server/ai.ts`):** Builds a pre-redacted role snapshot (`redactDatasetForRole`) before prompting Gemini or returning the deterministic explanation so numeric facts cannot be hallucinated and employees/managers never see restricted owner metrics.

---

## 3. Data Persistence & Validation Pipeline
1. **Calendar Validation (`isValidCalendarDate`):** Verifies UTC round-trip date equality so impossible dates like `2026-02-31`, `31/02/2026`, or `2026-04-31` are rejected consistently in CSV ingestion, quick monthly ledger submissions, and marketing campaigns (`endDate >= startDate`).
2. **Atomic Serialized Writes (`server/store.ts`):** `saveDb()` chains onto an in-process async `writeQueue` using a `dirty` coalescing loop and unique temp files (`pizpredict-store.json.<pid>.<rand>.tmp`) renamed atomically onto `data/pizpredict-store.json`. Corrupted store files trigger a timestamped `.corrupt.<ts>.json` backup prior to regeneration.
3. **Snapshot Memoization (`server.ts`):** Read endpoints cache `AnalyticsSnapshot` per `(businessId, role)` keyed by an incrementing per-business version counter so repeat navigation renders instantaneously without recomputing untouched analytics.

---

## 4. Security Architecture
- **Session Management (`server/auth.ts`):** Uses `SESSION_SECRET` (warns explicitly in `NODE_ENV=production` if unset or `< 16` characters) with HMAC-SHA256 signed cookies (`HttpOnly`, `SameSite`, conditional `Secure`) and `Authorization: Bearer` tokens.
- **Password Recovery Hardening (`server.ts`):** `/api/auth/forgot-password` issues an encrypted hash & expiry without returning the raw `recoveryCode` in the HTTP response and responds identically for existing and unknown emails. `/api/auth/reset-password` enforces a 5-attempt lockout (`429`) and uses `crypto.timingSafeEqual` via `timingSafeHexMatch`.
- **Upload & Export Defense:** `.xlsx` uploads check OOXML `PK` magic bytes, `.pdf` checks `%PDF-`, `.csv` rejects binary null bytes, legacy binary `.xls` is rejected cleanly (`400`), uploads cap at 8 MB / 10,000 rows / 25 PDF pages, and spreadsheet cell exports neutralize leading `=`, `+`, `-`, `@`, `\t`, and `\r`.
- **Headers, CORS & Rate Limits:** Sets `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `X-Permitted-Cross-Domain-Policies: none`, `Cross-Origin-Opener-Policy: same-origin-allow-popups`, conditional HSTS, `X-Robots-Tag: noindex, nofollow` on `/api/*`, same-host + `APP_URL`/`ALLOWED_ORIGINS` origin verification, and sliding-window rate limits on auth (`25/10min`), upload, demo-session, and assistant endpoints (`80/5min`).

---

## 5. Technical SEO & Accessibility (WCAG 2.1 AA)
- **Public vs. Private Indexing:** `public/robots.txt`, `public/sitemap.xml`, `index.html` (`description`, OG/Twitter metadata, `WebApplication` JSON-LD, `favicon.svg`), and runtime canonical link generation enable indexing of the public role-selector landing screen while `App.tsx` switches `<meta name="robots">` to `noindex, nofollow` and updates `document.title` as soon as a workspace session starts.
- **WCAG Compliance:** Includes a skip-to-content link, `:focus-visible` keyboard ring outlines, monotonic heading hierarchy (`h1 -> h2 -> h3`), `role="alert"` / `role="status"` (`aria-live="polite"`) feedback banners, `<caption className="sr-only">` on data tables, `role="img"` + descriptive `aria-label` attributes on Recharts containers, and `overflow-x-auto` containers verified with zero viewport horizontal overflow at `1440px`, `768px`, and `390px`.

---

## 6. Prioritized Audit Remediation Summary
| Priority | Area | Issue Found | Fix Implemented |
|---|---|---|---|
| **Critical** | Security | `POST /api/auth/forgot-password` exposed `recoveryCode` in response JSON; reset lacked attempt lock / timing-safe check | Removed `recoveryCode` from response, unified response shape, added 5-attempt `429` lock & `timingSafeHexMatch` |
| **High** | Data Integrity & Security | `saveDb()` concurrency/temp collision risk; silent local fallback after live backend failure | Coalesced async write queue + unique temp filenames; `backendConfirmed` gate in `api.ts` |
| **High** | Security | Missing Origin/CORS enforcement, HSTS/COOP headers, legacy `.xls` rejection, upload/AI rate limits | Added Origin allowlist middleware, security headers, `.xls` rejection, and `apiRateLimiter` |
| **Medium** | Validation | Invalid calendar dates (e.g. `2026-02-31`) passed regex checks | Added `isValidCalendarDate` & `isValidIsoDate` across CSV, ledger, and campaigns |
| **Medium** | Technical SEO | Missing `favicon.svg`, `robots.txt`, `sitemap.xml`, JSON-LD, dynamic `noindex` & title | Added static SEO assets, JSON-LD, dynamic `meta[name="robots"]`, `X-Robots-Tag`, and caching headers |
| **Medium** | WCAG & Mobile UX | Nested `h2` headings, missing chart labels/table captions/live alerts, narrow mobile table inputs | Fixed heading hierarchy, added ARIA live/chart/caption labels, adjusted responsive flex/grid & input min-widths |
