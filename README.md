# PIZPREDICT AI

AI-Powered Business Intelligence, Financial Analytics, and Predictive Decision Platform for Small Retail Businesses.

> **Core Objective:** *Minimum Data Input → Maximum Business Intelligence → Better Business Decisions.*

## Overview & Problem Statement
Small retail shop owners and managers often record sales, expenses, stock quantities, and marketing spend across disconnected notebooks, POS sheets, and PDFs. Without affordable unified analytics, profit leakage, slow-moving stock tie-up, GST liabilities, and cash-flow shifts stay hidden until losses occur.

**PIZPREDICT AI** converts minimal monthly sales entries or CSV/Excel/PDF uploads into a deterministic financial calculation engine powering all **17 workspace sections**, dynamic inventory synchronization, GST estimation, interactive multi-horizon forecasts, What-If scenario modeling, and an RBAC-scoped AI Business Assistant.

## Key Capabilities
- **17 Integrated Workspace Sections:** Overview, Upload Data, Business Intelligence (with Data Trust Centre), Sales Intelligence, GST & Taxation, Financial Intelligence, Product Intelligence, Inventory Intelligence, Customer Intelligence, Marketing Intelligence, Risk Monitoring, Growth Opportunities, What-If Simulator, AI Business Assistant, Business Reports (Full Timeline, Monthly Focus, Quarterly Summary), Action Tracker, and Settings.
- **Role-Based Access Control (RBAC):** Server-verified HMAC sessions isolate **Owner** (full access), **Manager** (Overview, Sales, Product, Inventory edits, Customer, Marketing, AI Assistant), and **Employee** (read-only live stock & floor assistant).
- **Minimal Input → Maximum Output:** Multi-product Monthly Sales Entry (`Quantity = Revenue ÷ Price per Product`) and smart CSV / `.xlsx` / `.pdf` column auto-detection synchronize seamlessly across Product Intelligence, Inventory Intelligence, Growth Opportunities, and GST calculations.
- **Deterministic Financials + Grounded AI:** KPIs, product trend rankings, Ordinary Least Squares trend + seasonal forecasts (`Lowest` / `Average` / `Highest`), and sensitivity models are deterministic. Server-side Gemini integration interprets verified numbers strictly within role scope and falls back deterministically when `GEMINI_API_KEY` is absent.
- **Technical SEO & Accessibility (WCAG 2.1 AA):** Dynamic `index, follow` on the public role-selector landing page with `robots.txt`, `sitemap.xml`, brand SVG favicon, Open Graph metadata, and `WebApplication` JSON-LD; automatic `noindex, nofollow` inside private workspaces and `X-Robots-Tag: noindex, nofollow` on `/api/*`. Keyboard skip-link, `:focus-visible` outlines, live alert/status regions, accessible chart descriptions, and zero horizontal overflow across desktop, tablet, and mobile viewports.

## Technology Stack
- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4, Recharts, Lucide Icons
- **Backend:** Node.js, Express, TypeScript (`server.ts`, runnable directly via `node server.ts` on Node >= 22 or `tsx server.ts`)
- **Parsing & Exports:** `exceljs` (`.xlsx` read & multi-sheet export), `pdfjs-dist` (`.pdf` text extraction), `jspdf` + `jspdf-autotable` (`.pdf` executive reports)
- **AI Integration:** Server-side `@google/genai` with deterministic analytical fallback

## Quick Start & Deployment

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env` for local runs (optional in development; recommended for production):
```env
SESSION_SECRET=replace-with-a-long-random-production-secret
GEMINI_API_KEY=your_gemini_api_key_here
APP_URL=https://your-domain.example
ALLOWED_ORIGINS=https://your-domain.example
```

### 3. Run Unit & Integration Tests
```bash
npm test
```

### 4. Type Check, Build & Run
```bash
# Development server (port 3000)
npm run dev

# Production build & server
npm run build
NODE_ENV=production npm start
```

### Dual Deployment Compatibility
- **Full-Stack Node Deployment (`npm run build && npm start`):** Express serves the Vite production bundle with immutable caching on `/assets/*`, `no-cache` on HTML entrypoints, gzip API compression, security headers (`X-Content-Type-Options`, `Cross-Origin-Opener-Policy`, `Strict-Transport-Security` over HTTPS), CORS/Origin validation, and serialized atomic persistence (`data/pizpredict-store.json`).
- **Static Hosting Fallback (`vite preview` / static CDN):** If a deployed host serves only static frontend assets (returning `404`/`text/html` on `/api/*` before any backend JSON response is observed), the frontend smoothly transitions to browser-local persistence (`localStorage`) so role workspaces remain interactive. Once a real backend responds with JSON, errors are surfaced transparently rather than silently switching to local data.

## Security & Operational Safeguards
- **Authentication & Recovery:** `scrypt` per-user salted password hashing, timing-safe HMAC-SHA256 session tokens, timing-safe recovery token comparison, 5-attempt lockout on `/api/auth/reset-password`, and zero unauthenticated recovery-code disclosure in `/api/auth/forgot-password`.
- **Upload Validation:** 8 MB payload limit, 10,000-row cap, strict OOXML `PK` signature checks on `.xlsx`, `%PDF-` signature checks on `.pdf`, CSV null-byte checks, explicit rejection of legacy binary `.xls`, and formula-injection escaping (`'=`, `'+`, `'-`, `'@`) on CSV/Excel exports.
- **Strict Calendar Date Validation:** Rejects non-existent calendar dates (e.g., `2026-02-31`, `2026-04-31`) across CSV parsing, Quick Ledger, and Marketing campaign ranges.

## Known Limitations
1. **JSON File Store vs. Multi-Instance Database:** Workspace data persists atomically in `data/pizpredict-store.json` (serialized write queue to prevent concurrent write races). High-concurrency multi-replica horizontal scaling would require swapping `server/store.ts` to PostgreSQL or Firestore.
2. **No External SMTP Mailer:** Forgot-password recovery records reset tokens server-side without returning codes over HTTP; environments requiring email-based self-service reset should wire an SMTP/transactional mail provider into `/api/auth/forgot-password`.
3. **Forecasting Minimum History:** Statistical trend and prediction intervals require at least 3 historical months (`Insufficient` notice rendered transparently below 3 months).
4. **GST Estimates Only:** GST computations support intra-state (CGST/SGST) and inter-state (IGST) planning estimates and do not file official tax returns.
5. **Transitive Advisories in `exceljs@4.4.0`:** `bun audit` identifies 3 transitive advisories inside `exceljs@4.4.0` (`unzipper`, `glob`, `uuid`), the latest published `4.x` release. Risk is mitigated by an 8 MB size cap, OOXML zip header validation, 25-page/10k-row extraction bounds, and parsing only untrusted owner uploads into flat key-value strings.
