# Offline Business Ledger (HTML / CSS / JS + SQLite)

A fast, zero-install, **100% offline** business management website designed after your wireframe layout and reference drafting-ledger theme video.

## Live Demo & GitHub Pages Deployment

This repository includes a ready-to-use GitHub Actions workflow at **[.github/workflows/deploy-pages.yml](.github/workflows/deploy-pages.yml)** that deploys the `public/` folder to **GitHub Pages**.

1. Push your changes to the `main` branch.
2. Open your repository on GitHub → **Settings** → **Pages**.
3. Under **Build and deployment** → **Source**, select **GitHub Actions**.
4. After the workflow finishes, your live link will be available at:  
   **`https://vibez-ai.github.io/Business-Host/`**

> When hosted on GitHub Pages (without the local Windows server), the app automatically runs in **Browser Local Mode** using `localStorage` with built-in client-side CSV/JSON export, JSON import, undo/redo, and basic local AI commands. Run `start.bat` locally whenever you want the full multi-user SQLite (`winsqlite3.dll`) + Python/Gemini backend.

## How to Run Locally (Zero Installs Needed on Windows 10/11)

1. Double-click **[start.bat](start.bat)** inside this folder.
2. It starts the local server (`server.ps1`) powered by **Windows' built-in SQLite 3 database (`winsqlite3.dll`)** and opens the app in your browser at `http://127.0.0.1:8080/`.
3. Keep the small terminal window open while working; press `Ctrl+C` or close it when done.

> All data is auto-saved directly to a real SQL database file at `data/business.db`.  
> If you open `public/index.html` directly without `start.bat`, it automatically falls back to browser `localStorage` so it still runs.

## Included Tabs

1. **Homepage** — Sticky News / Reminders / Custom Chat board (synced to the **bold italic right-moving ticker** at the top), today's KPI summary cards, obsidian profit tally, **This Month vs Last Month profit-over-sales graph**, **today's product quantity bar/donut chart**, low-stock reorder queue, and bargain watch.
2. **Sales** — Linked to **Product** tab with thumbnails, cost/sold prices, **`−` / Qty / `+`** steppers, **Total Cost vs Total Gain** chart, Delete (auto-restores stock), Edit, and a compact **`+ Add Sale`** dropdown popup supporting **bargained/custom sale prices** without altering the product's real master price.
3. **Product** — Fully **inline-editable** inventory table (plus Grid view toggle) with clickable photo upload (compressed automatically), Cost Price, Market Price (MRP), My Store Price, **`−` / Stock / `+`** steppers, Details, Delete, and a compact **`+ Add Product`** dropdown popup.
4. **Manage** — Shows today's calculated Revenue, Cost, Bargains, and Gross Profit with non-destructive **`+` / `−` manual adjustments** (income/expenses/rounding), audit log, and printable **Daily Settlement Slip**.
5. **Calculator** — Tactile calculator with obsidian display, keyboard input, memory keys (`MC/MR/M+/M−`), Profit Margin & Bargain Discount helpers, and SQLite-saved calculation tape.
6. **History** — 60-day daily ledger, month-over-month comparison, bargained sales audit log, and one-click CSV/JSON/SQLite `.db` backup exports.
7. **Themes** — Switch between **6 visual themes**:
   - **Ledger Acid** *(default — matches the reference video)*
   - **Wireframe Blue** *(matches the hand-drawn reference picture)*
   - **Midnight Terminal**
   - **Paper Ledger**
   - **Drafting Cyan**
   - **Charcoal Amber**  
   Plus custom accent color, grid background toggle, density, ticker direction/speed, currency (`₹`, `$`, `€`, `£`, `৳`, `¥`), shop name, and oversell guard.

## Top Bar Features

- **File Menu**: Quick Add Sale/Product, Post Ticker Note, SQLite `.db` backup, CSV/JSON export & import, Print, Reload Demo Data, Clear All Data.
- **Bold Italic Moving News Bar**: Scrolls left → right by default (configurable in Themes), pauses on hover, click to post a custom note or reminder.
- **Undo / Redo**: Right beside the login option across every tab (`Ctrl+Z` / `Ctrl+Y`), backed by transactional SQLite snapshots.
- **Login / Sign Up & Account**: Salted PBKDF2 password hashing stored in SQLite `users` & `sessions` tables.

## Project Structure

- `start.bat` — One-click launcher
- `server.ps1` — Zero-dependency local HTTP server (PowerShell 5.1)
- `lib/SqliteEngine.cs` — P/Invoke wrapper for `winsqlite3.dll` + PBKDF2 crypto helpers
- `lib/ApiHandler.cs` — REST API, Undo/Redo engine, analytics aggregates, CSV/JSON export/import
- `db/schema.sql` — Relational SQLite schema (`users`, `sessions`, `product_images`, `products`, `sales`, `manage_adjustments`, `news_messages`, `calc_history`, `settings`, `history_log`)
- `public/` — Pure offline HTML, CSS, and JavaScript frontend (zero CDN dependencies)
