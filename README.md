# 2026 Personal General Ledger (Year-End Close Archive)

A zero-dependency personal archive web app built for the DEV New Year Challenge: Build Your 2026 Archive.

After more than 18 years working with accounting ledgers and financial statements, I closed 2026 the same way I close a company's books. Every milestone, shipped script, workbook, published post, and failed experiment sits inside a double-entry journal voucher. Each debit (hours spent on an asset or a write-off) pairs with a matching credit to `9000 · 2026 Time Equity`. The trial balance stays locked at `0.00` variance.

## What Is Inside

### 1. Executive Trial Balance
Four account groups break down the full year: `1000 · Code & Automation`, `2000 · Finance & Audit Craft`, `3000 · Writing & Community`, and `4000 · Write-Offs & Lessons`. An interactive 12-month SVG bar chart splits shipped hours from rework and write-offs. Click any month or account row to jump straight to those vouchers.

### 2. General Ledger and Audit Vouchers
Filter the 16 baseline entries by quarter, month, account group, status, or keyword. Clicking any row opens the full journal voucher with its posting date, debit and credit accounts, audit note, public evidence link, and the concrete rule carried into 2027.

### 3. Live GitHub Audit
Query the public GitHub REST API directly from the browser. It defaults to `buisituanvn` and falls back to a verified cached snapshot if the unauthenticated API hits a rate limit. You can type your own GitHub username to inspect your 2026 repositories too.

### 4. Write-Off Schedule
Rejections, closed author programs, and a finished hackathon app I dropped over a mandatory video rule live in their own Account 4000 schedule. Sunk costs stay separated from shipped assets.

### 5. Close Your Own 2026
Add your own 2026 entries locally in `localStorage`, print an audit statement, or export JSON and Excel-safe CSV. The CSV exporter escapes leading formula characters (`=`, `+`, `-`, `@`) so spreadsheets cannot execute accidental formulas.

## Run Locally

No build step or external package is required.

```bash
# Run the double-entry unit tests (Node.js 18+)
npm test

# Serve the static app locally
python -m http.server 8080
```

Open `http://localhost:8080` in your browser.

## Project Structure

```text
.
├── index.html
├── styles.css
├── package.json
├── vercel.json
├── src/
│   ├── app.mjs                # DOM rendering, SVG chart, modal, localStorage, GitHub sync
│   ├── ledger-engine.mjs      # Double-entry math, filters, CSV formula-injection guard
│   └── data/
│       └── ledger-2026.mjs    # FY 2026 vouchers and cached GitHub fallback
└── tests/
    └── ledger-engine.test.mjs # 8 automated Node.js unit tests
```

## License

MIT
