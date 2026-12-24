# Gurukrupa — Stock Management, Billing (POS) & WhatsApp Alerts

Complete full-stack business software built with:

- **Frontend:** React 19 + TypeScript + Tailwind CSS v4 + Vite
- **Backend API:** Hono on **Cloudflare Workers**
- **Database:** **Cloudflare D1** (SQLite — products, categories, customers, bills, bill items, stock movements, WhatsApp alert logs, settings)
- **File Storage:** **Cloudflare R2** (product images & printable HTML invoice snapshots) *(Note: Cloudflare offers **R2** object storage alongside D1 — there is no R1 service.)*
- **WhatsApp Alerts:** **Baileys** (`@whiskeysockets/baileys`) standalone Node.js service (live QR code in Terminal & Web Dashboard, automatic low-stock / out-of-stock alerts, low-stock summary broadcast, and optional WhatsApp bill receipts to customers)

> **Why is Baileys in a separate folder (`apps/whatsapp`)?**
> Cloudflare Workers are stateless edge functions and cannot keep a persistent WhatsApp WebSocket session or auth folder open. Running Baileys as a small Node.js service lets it stay connected 24/7 while your Worker calls it over HTTP whenever stock drops low.

---

## Project Structure

```
d:\gurukrupa\
├── package.json
├── apps/
│   ├── web/                  # Cloudflare Worker (Hono API) + React/Vite UI
│   │   ├── wrangler.toml     # D1 (DB) + R2 (BUCKET) + Static Assets bindings
│   │   ├── migrations/
│   │   │   └── 0001_init.sql # D1 database schema
│   │   ├── seed.sql          # Sample categories, products, customers & settings
│   │   ├── worker/           # Cloudflare Worker API routes & helpers
│   │   └── src/              # React POS, Billing, Stock, Customers, Alerts & Settings UI
│   └── whatsapp/             # Standalone Node.js Baileys WhatsApp microservice
│       ├── .env.example
│       └── src/
│           ├── server.js     # Express API (/status, /qr, /send-alert, /logout)
│           └── baileys.js    # Baileys socket lifecycle, QR code & reconnect logic
```

---

## Key Features

1. **Dashboard:** Today's & monthly sales, total products, stock valuation, low/out-of-stock count, pending credit dues, 7-day sales chart, watchlist, recent bills & live Baileys status.
2. **POS Billing (`New Bill`):** Fast search by product name, SKU, or barcode (press `Enter` to add), quantity & line discounts, GST calculation, bill-level discount, round-off, Cash/UPI/Card/Bank/Credit payment modes, printable GST invoice preview, automatic R2 HTML invoice snapshot, and optional WhatsApp bill receipt to customer.
3. **Bills & Invoices:** Search/filter history, view/print, open R2 snapshot link, mark pending/partial bills as paid, resend invoice on WhatsApp, or cancel a bill (automatically restores sold qty back to stock!).
4. **Products & Stock:** Full CRUD with name, SKU, barcode, category, unit, buy/sell price, GST %, supplier name, current qty, **minimum low-stock alert qty**, product photo upload to **Cloudflare R2**, and quick Stock IN / OUT / RETURN / ADJUST modal.
5. **Stock Movement History:** Complete audit trail of every stock change (`SALE`, `IN`, `OUT`, `RETURN`, `ADJUST`) with before/after quantities and reference IDs.
6. **Customers:** Save customer details, phone/WhatsApp, GSTIN, address, total spend, and pending credit dues.
7. **WhatsApp Alerts (Baileys):** Live QR scanner directly inside the dashboard, connection status, test message sender, one-click Low-Stock Summary broadcast, and complete alert delivery log in D1.
8. **Settings:** Shop profile for invoices, invoice prefix & footer, currency symbol, negative stock toggle, auto-alert toggle, cooldown timer, and comma-separated WhatsApp alert recipient numbers (supports individual numbers and WhatsApp Group JIDs like `1203630xxxx@g.us`).

---

## 1. Local Setup (Windows PowerShell)

### Step A — Install dependencies
```powershell
npm --prefix apps/web install
npm --prefix apps/whatsapp install
```

### Step B — Create local environment files
```powershell
Copy-Item apps/web/.dev.vars.example apps/web/.dev.vars
Copy-Item apps/whatsapp/.env.example apps/whatsapp/.env
```
Make sure `WHATSAPP_API_KEY` is the **exact same value** in both `apps/web/.dev.vars` and `apps/whatsapp/.env`.

### Step C — Create & seed the local Cloudflare D1 database
```powershell
npm run db:migrate:local
npm run db:seed:local
```

### Step D — Run all 3 services (in 3 PowerShell terminals)

**Terminal 1 — Baileys WhatsApp Service:**
```powershell
npm run dev:whatsapp
```
*(Scan the QR code in the terminal OR open the **WhatsApp Alerts** tab in the dashboard to scan it.)*

**Terminal 2 — Cloudflare Worker API (with local D1 & R2 emulation):**
```powershell
npm run dev:worker
```

**Terminal 3 — React Frontend (with `/api` proxy to Worker):**
```powershell
npm run dev:web
```
Open **http://localhost:5173** in your browser!

### Step E — Configure alert recipient number
1. Go to **Settings** → **WhatsApp Low-Stock Alert Settings**.
2. Add your WhatsApp number (e.g., `9876543210` — country code `91` is auto-added for 10-digit numbers).
3. Click **Save Settings**.
4. Go to **WhatsApp Alerts**, scan the QR code if not linked yet, and click **Send Test**.

---

## 2. Deploy to Cloudflare (Production)

### Step A — Login & create D1 database + R2 bucket
```powershell
cd apps/web
npx wrangler login
npx wrangler d1 create gurukrupa-db
npx wrangler r2 bucket create gurukrupa-files
```
Copy the `database_id` printed by `wrangler d1 create gurukrupa-db` and paste it into `apps/web/wrangler.toml` replacing `00000000-0000-0000-0000-000000000000`.

### Step B — Run remote D1 migration & seed
```powershell
npm run db:migrate:remote
npm run db:seed:remote
```

### Step C — Host Baileys WhatsApp service & set Worker secrets
Run `apps/whatsapp` on any persistent Node.js host (VPS, Railway, Render, Fly.io, or your shop PC exposed via Cloudflare Tunnel / HTTPS). Then link your Cloudflare Worker to it:

```powershell
cd apps/web
npx wrangler secret put WHATSAPP_SERVICE_URL
# Enter e.g. https://whatsapp.yourdomain.com

npx wrangler secret put WHATSAPP_API_KEY
# Enter the exact same secret set in apps/whatsapp/.env
```

### Step D — Build & Deploy
```powershell
cd d:\gurukrupa
npm run deploy
```

Your Worker API, React SPA, Cloudflare D1 database, and Cloudflare R2 storage will all deploy together as one unified Cloudflare app!

---

## Quick Note on Security
- Do **not** commit `apps/whatsapp/auth_info/`, `apps/whatsapp/.env`, or `apps/web/.dev.vars` (all are already in `.gitignore`).
- Before exposing this app on the public internet, add authentication (e.g., **Cloudflare Access / Zero Trust** in front of your Worker URL — zero code required!).
