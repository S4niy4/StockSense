# StockSense — Inventory Decision Copilot

## Project title
**StockSense** — Inventory Decision Copilot for Indian Small Businesses

## Chosen vertical (Industries)
Retail & Healthcare Micro-SMBs:
- **Indian Kirana & General Stores** (FMCG, staples, snacks, beverages, personal care, household)
- **Independent Pharmacies & Chemists** (OTC, prescription medicines, batch/FEFO expiry compliance)

## Problem identified
Small kirana stores and independent pharmacies in India manage 40–1,000+ SKUs using notebooks, basic billing POS exports, or intuition. This leads to three recurring financial leaks:
1. **Frequent stockouts on fast-moving Class A items** (e.g., cooking oil, salt, paracetamol strips) when distributor lead times shift.
2. **Working capital locked in slow-moving / dead stock and overstock**, leaving no cash for urgent reorders.
3. **Silent expiry write-offs and compliance risk**, especially in pharmacies where medicines must follow First-Expired, First-Out (FEFO) rules and expired batches must never be dispensed.

## Target audience
**Kirana store owners and small pharmacies** across urban, semi-urban, and tier-2/3 Indian towns.

### Persona
- **Ramesh Gupta (Kirana Store Owner, Pune)**: Runs a 450 sq. ft. neighbourhood grocery store with 1 helper. Exports daily billing sheets as CSV and needs a 60-second morning view of what to order from ITC, HUL, and Tata distributors today without complex ERP jargon.
- **Dr. Meera Nair (Retail Pharmacy Proprietor, Kochi)**: Manages a licensed chemist counter with strict batch expiry tracking. Needs early 60-day FEFO alerts to return near-expiry strips to distributors before write-off and ensure zero expired medicines remain on the shelf.

## Proposed solution
StockSense turns a simple store CSV (or the built-in 40-SKU sample catalog) into an actionable inventory decision workspace:
- A deterministic **Inventory Calculation Engine** computes demand velocity, safety stock, reorder points, days of cover, ABC Pareto classification, expiry status, and supplier-grouped purchase orders.
- A real-time **What-If Simulator** previews how festive demand spikes or supplier delays shift reorder thresholds without modifying real stock.
- A grounded **AI Inventory Copilot** answers natural-language owner questions strictly from the computed store summary (with automatic deterministic fallback if live AI is busy).

## Approach and logic
1. **Strict Engine / UI / AI Separation**:
   - All math runs deterministically in pure TypeScript (`/src/engine/inventoryEngine.ts`).
   - A single selector (`selectInventoryMetrics`) feeds every view (Dashboard KPIs, Inventory Table, Purchase Orders, Analytics, Settings, and AI Copilot context) so counts and INR totals never diverge.
   - Gemini receives only the computed summary JSON via `/api/ask` — never raw CSV uploads or API keys in client code.
2. **Decision Rules & Formulas**:
   - **Average Daily Demand ($\bar{d}$)**: Arithmetic mean of `daily_sales` history (non-negative).
   - **Days of Cover**: $\text{round}(\text{stock} / \bar{d})$ when $\bar{d} > 0$; $999$ when $\bar{d} = 0$ and stock $> 0$; $0$ when both are $0$.
   - **Safety Stock ($SS$)**:
     $$SS = \left\lceil \left(\bar{d} \times L \times 0.5 + \sqrt{L} \times \bar{d} \times 0.3\right) \times \max\left(0, 1 + \frac{\text{buffer}\%}{100}\right) \right\rceil$$
     (returns `0` if $\bar{d} \le 0$ or lead time $L \le 0$).
   - **Reorder Point ($ROP$)**: $\lceil \bar{d} \times L + SS \rceil$ (when $\bar{d} > 0$).
   - **Suggested Order Quantity**: Targets 30 days of demand cover ($\max(5, \lceil \max(\bar{d} \times 30 - \text{stock}, \dots) \rceil)$) for `Critical` and `Reorder Now` items; `0` otherwise.
   - **Estimated PO Spend**: $\sum (\text{Suggested Order Qty} \times \text{Unit Cost})$ across all `Critical` and `Reorder Now` SKUs.
   - **ABC Classification**: Ranked by annual consumption value ($\bar{d} \times 365 \times \text{unit\_cost}$): Class A ($\le 80\%$ cumulative), Class B ($\le 95\%$), Class C ($> 95\%$).
   - **Status Priority Order**:
     1. `Expiring Soon` (expired `< 0` days, or `<= 30` days in Kirana mode / configurable `30–90` days in Pharmacy mode)
     2. `Critical` (`stock === 0` or `stock <= SS`)
     3. `Reorder Now` (`stock <= ROP`)
     4. `Dead Stock` (`avg_daily_demand === 0` and `stock > 0`)
     5. `Overstock` (`stock > 3 × ROP`)
     6. `Healthy`

## Technology stack
- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Lucide React icons
- **CSV Parsing**: PapaParse
- **Backend Proxy**: Node.js + Express (`server.ts`)
- **AI Integration**: `@google/genai` SDK (`gemini-4-hydrogen` primary with `gemini-3.1-flash-lite` resilient fallback)
- **Testing**: Vitest (`npm test`)

## How it works
1. **Dashboard Overview**: View 6 interactive KPI cards (Total SKUs, Inventory Value, Items Requiring Reorder, Critical Stock, Overstock, Expiring Soon). Clicking any KPI filters the inventory table.
2. **Kirana / Pharmacy Mode Switch**: Switch between Kirana (30-day FMCG expiry threshold) and Pharmacy (configurable 30/45/60/90-day FEFO alert strip, batch visibility, and expiry-first sorting).
3. **What-If Simulator**: Drag sliders for supplier lead time shift (`-3` to `+7` days), daily demand change (`-50%` to `+100%`), and safety stock buffer (`-50%` to `+100%`) to compare Actual vs Simulated thresholds.
4. **Smart Inventory Table**: Sort, search by SKU/product/supplier/batch, multi-select statuses, toggle Low Stock / Expiring filters, and inspect plain-English explanations for every SKU.
5. **Purchase Orders**: Auto-groups replenishment items by supplier, allows quantity edits or manual additions, and exports supplier-wise or consolidated PO CSVs.
6. **Analytics**: Category capital distribution, SVG stock status donut, ABC Pareto breakdown, supplier reorder spend, fast/slow movers, and expiry buckets.
7. **CSV Upload & Export**: Strict client-side validation (`.csv` under 1 MB, required headers, numeric non-negative validation, valid dates, duplicate SKU detection) with row-level review before partial imports.
8. **AI Inventory Copilot**: Ask natural-language inventory questions; protected by an 8s timeout, exponential backoff retries, lighter-model fallback, response caching, `?demo=1` instant demo mode, and deterministic calculated fallback.

### Sample CSV
```csv
sku,name,stock,unit_cost,price,lead_time_days,expiry_date,daily_sales,category,supplier,batch_no
SKU-ST-002,Tata Salt Iodized 1kg,5,22,28,2,2027-12-01,"8,10,9,12,11,10,9",Staples,Tata Consumer Agency,TC-9910
SKU-MED-031,Dolo 650mg Tablets (Strip of 15),22,26,34,2,2026-12-25,"15,18,20,22,25,30,25",Pharmacy,Micro Labs Pharma Stockist,DL-2511B
```

### Sample Copilot Q&A
**Owner Question:** `Which products should I reorder first?`

**Copilot Output:**
> **Calculated Facts (9 Critical, 8 Reorder Now · Est. PO Spend: ₹64,347 across 17 PO SKUs):**
> - `[Critical]` **Nescafe Classic Coffee 100g (SKU-SB-018)**: 0 in stock (0d cover, ROP 18) — Order 103 units (₹21,630) via Nestle Trade Hub.
> - `[Critical]` **Digene Antacid Tablet Mint (SKU-MED-039)**: 0 in stock (0d cover, ROP 18) — Order 172 units (₹4,300) via Abbott Healthcare Agency.
> - `[Critical]` **Fortune Sunlite Sunflower Oil 1L (SKU-ST-003)**: 2 in stock (0d cover, ROP 47) — Order 199 units (₹24,875) via Adani Wilmar Depot.
>
> **Recommended Action:** Place orders for Critical Class A & out-of-stock SKUs first to prevent lost daily sales, then bundle remaining Reorder Now items by supplier.

## Deployment instructions
1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure environment variables (copy `.env.example` to `.env` and set your Gemini API key on the server):
   ```bash
   cp .env.example .env
   # Edit .env and set GEMINI_API_KEY="your_api_key"
   ```
3. Run locally in development (Express + Vite middleware on port 3000):
   ```bash
   npm run dev
   ```
4. Run unit tests and typecheck:
   ```bash
   npm test
   npm run lint
   ```
5. Build and run for production:
   ```bash
   npm run build
   NODE_ENV=production npm start
   ```
6. Deploy static frontend to GitHub Pages:
   - The included `.github/workflows/deploy.yml` workflow automatically runs `npm run build` and deploys `dist/` on pushes to `main` or `master`.
   - In your GitHub repository, open **Settings → Pages → Build and deployment → Source** and select **GitHub Actions** (do not set Source to *Deploy from a branch* on the unbuilt root `/`, because browsers cannot load raw `/src/main.tsx`).
   - Production builds use relative `./` asset paths so subpath URLs like `https://<username>.github.io/<repo>/` load cleanly.
   - Note: Because GitHub Pages serves static files without the Express `/api/ask` backend, the AI Copilot automatically switches to its built-in deterministic calculated insights mode on GitHub Pages.

## Assumptions and limitations
- Demand forecasting uses a simple moving average of recent daily sales without seasonal ML adjustment (use the What-If Demand slider for festive spikes).
- Expiry dates assume single-batch tracking per SKU row in the CSV; multi-batch SKUs should use distinct SKU/batch rows.
- Purchase Orders generate downloadable CSV documents for manual sharing with distributors and do not transmit EDI/API orders directly.
- Inventory state is session-based in memory; export your CSV from Settings to save edited catalogs offline.

## Live application link
- Live URL: `<REPLACE_WITH_DEPLOYED_APP_URL>`
