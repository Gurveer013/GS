# PIZPREDICT AI

AI-Powered Business Intelligence, Financial Analytics, and Predictive Decision Platform for Small Retail Businesses.

## Hackathon Vertical & Participation
- **Chosen Vertical:** Industries
- **Participation Type:** Individual Participant

## Problem Identified
Small retail shop owners and local retail managers frequently track sales, expenses, stock quantities, and marketing campaigns across fragmented spreadsheets, bills, and paper ledgers. Because they lack affordable, unified analytical tools, they struggle to detect silent profit leakage, identify slow-moving inventory capital, estimate GST obligations, or forecast future revenue with clear uncertainty bounds.

## Target Audience
- Small retail shop owners and independent store operators
- Retail store managers overseeing sales, stock replenishment, and campaigns
- Store employees requiring read-only stock visibility without exposure to sensitive financial or tax records

## Proposed Solution
**PIZPREDICT AI** follows the philosophy **Minimum Data Input → Maximum Business Intelligence → Better Business Decisions**. From a single CSV/Excel/PDF upload or multi-product Quick Business Ledger entry, a unified deterministic calculation engine powers 12 connected intelligence modules, GST & Taxation estimates, dynamic inventory synchronization, interactive reports, a What-If simulator, and an RBAC-scoped AI Business Assistant.

## Approach & Decision-Making Logic
1. **Deterministic Arithmetic First:** Every KPI (Net Profit, Gross Margin, Expense Ratio, MoM/QoQ Growth, Inventory Turnover, CAC, CLV, Break-Even) is computed deterministically with strict zero-division and missing-input guards. Missing data (such as absent product costs or unattributed campaign revenue) is flagged transparently rather than fabricated.
2. **Product Trend Revenue-Rank Classification:** Within any selected period, products are ranked deterministically by revenue (`Very High`, `High`, `Moderate`, `Low`, `Very Low`) with explicit handling for 1, 2, 3, and 4+ products as well as tied revenue values.
3. **Statistical Forecasting & Prediction Intervals:** Using historical monthly aggregates (minimum 3 months required), an Ordinary Least Squares linear trend (with multiplicative seasonal adjustment at 12+ months) and residual standard error compute **Lowest**, **Average**, and **Highest** predictions across Next Month, Next 3 Months, and Next 6 Months.
4. **Cross-Module Insight-to-Action Engine:** Correlates revenue spikes against expense growth, SKU margins against revenue share, and stock levels against sales velocity, generating scored recommendations (`Priority Score = Urgency + Financial Impact + Evidence Quality + Ease`) tracked from Pending to Completed.
5. **Server-Side RBAC & Data Isolation:** Passwords use `scrypt` per-user salted hashing; HMAC-signed sessions enforce strict backend isolation across **Owner** (full access), **Manager** (Sales, Inventory edit, Customer, Marketing), and **Employee** (Inventory read-only) roles.

## Technology Stack
- **Frontend:** React 19, TypeScript, Tailwind CSS v4, Recharts, Lucide Icons
- **Backend:** Node.js, Express, TypeScript (`tsx`)
- **Data Processing & Exports:** ExcelJS (`.xlsx` & `.csv` parsing and multi-sheet `.xlsx` export), `pdfjs-dist` (`.pdf` extraction), jsPDF + jspdf-autotable (`.pdf` executive reports)
- **AI Integration:** Server-side `@google/genai` (`gemini-4-hydrogen`) with strict RBAC context scoping and automatic deterministic fallback

## Key Features & Usage
- **Authentication & User Management:** Sign Up, Log In, Forgot/Reset Password, Owner-created Manager/Employee accounts with auto-generated unique login identifiers and one-time strong temporary passwords (forced change on first login), plus Sandbox Demo mode.
- **Upload Data & Quick Business Ledger Entry:** Smart column detection, Data Quality Score, duplicate flagging, and multi-product ledger rows (`Quantity × Price per Product`) that automatically synchronize Product Names and Selling Prices across Inventory and Product Intelligence.
- **17-Section Workspace Navigation:** Overview, Upload Data, Business Intelligence (with Data Trust Centre), Sales Intelligence, GST & Taxation, Financial Intelligence, Product Intelligence, Inventory Intelligence, Customer Intelligence, Marketing Intelligence, Risk Monitoring, Growth Opportunities, What-If Simulator, AI Business Assistant, Reports (Full Timeline, Monthly Focus, Quarterly Summary), Action Tracker, and Settings.

## Running Locally & Deployment
1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure environment variables in `.env` (optional `GEMINI_API_KEY` for AI Assistant synthesis; core analytics run deterministically without it):
   ```env
   GEMINI_API_KEY=your_key_here
   ```
3. Run unit tests:
   ```bash
   npx tsx --test src/shared/analyticsEngine.test.ts
   ```
4. Start development server on port `3000`:
   ```bash
   npm run dev
   ```
5. Build for production and start:
   ```bash
   npm run build
   npm start
   ```

## Assumptions & Limitations
- **GST & Tax Estimates:** Output GST, Input Tax Credit, CGST/SGST, and IGST are estimates based on user-configured slabs and entered transactions. PIZPREDICT AI does not submit official government filings.
- **Forecasting Threshold:** Statistical predictions require at least 3 historical months; fewer than 3 months display an explicit data sufficiency notice rather than fabricated forecasts.
- **No External Email Server:** Password recovery codes and staff temporary credentials are displayed securely inside the application UI as application login credentials rather than dispatched via external SMTP.

## Live Application Link
- Development / Deployment URL: Configured at runtime via hosting environment (`APP_URL`).
