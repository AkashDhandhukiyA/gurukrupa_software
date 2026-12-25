import { Hono } from 'hono';
import { cors } from 'hono/cors';
import type { Env } from './types';
import { dashboardRoutes } from './routes/dashboard';
import { productRoutes } from './routes/products';
import { categoryRoutes } from './routes/categories';
import { customerRoutes } from './routes/customers';
import { billRoutes } from './routes/bills';
import { stockRoutes } from './routes/stock';
import { alertRoutes } from './routes/alerts';
import { settingsRoutes } from './routes/settings';
import { fileRoutes } from './routes/files';
import { backupRoutes, runScheduledBackup } from './routes/backup';
import { authRoutes, ensureAuthDefaults, getValidSession } from './routes/auth';
import { runLowStockReminderLoop } from './lib/whatsapp';

const app = new Hono<{ Bindings: Env }>();

let schemaEnsured = false;
async function ensureSchema(db: D1Database) {
  if (schemaEnsured) return;
  for (const ddl of [
    `CREATE TABLE IF NOT EXISTS categories (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
    `CREATE TABLE IF NOT EXISTS products (id INTEGER PRIMARY KEY AUTOINCREMENT, sku TEXT NOT NULL UNIQUE, barcode TEXT DEFAULT '', hsn_code TEXT DEFAULT '', name TEXT NOT NULL, description TEXT DEFAULT '', category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL, unit TEXT NOT NULL DEFAULT 'pcs', purchase_price REAL NOT NULL DEFAULT 0, selling_price REAL NOT NULL DEFAULT 0, gst_rate REAL NOT NULL DEFAULT 0, stock_qty REAL NOT NULL DEFAULT 0, min_stock_qty REAL NOT NULL DEFAULT 5, supplier_name TEXT DEFAULT '', image_key TEXT DEFAULT '', alert_muted INTEGER NOT NULL DEFAULT 0, is_active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')))`,
    `CREATE TABLE IF NOT EXISTS customers (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, phone TEXT DEFAULT '', whatsapp TEXT DEFAULT '', email TEXT DEFAULT '', gstin TEXT DEFAULT '', address TEXT DEFAULT '', created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')))`,
    `CREATE TABLE IF NOT EXISTS bills (id INTEGER PRIMARY KEY AUTOINCREMENT, invoice_no TEXT NOT NULL UNIQUE, customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL, customer_name TEXT NOT NULL DEFAULT 'Walk-in Customer', customer_phone TEXT DEFAULT '', customer_address TEXT DEFAULT '', customer_gstin TEXT DEFAULT '', customer_pan TEXT DEFAULT '', vehicle_number TEXT DEFAULT '', place_of_supply TEXT DEFAULT '', state_code TEXT DEFAULT '', ship_to_name TEXT DEFAULT '', ship_to_address TEXT DEFAULT '', ship_to_phone TEXT DEFAULT '', ship_to_gstin TEXT DEFAULT '', subtotal REAL NOT NULL DEFAULT 0, discount_amount REAL NOT NULL DEFAULT 0, tax_amount REAL NOT NULL DEFAULT 0, round_off REAL NOT NULL DEFAULT 0, grand_total REAL NOT NULL DEFAULT 0, payment_method TEXT NOT NULL DEFAULT 'cash', payment_status TEXT NOT NULL DEFAULT 'paid', paid_amount REAL NOT NULL DEFAULT 0, notes TEXT DEFAULT '', invoice_r2_key TEXT DEFAULT '', whatsapp_sent INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
    `CREATE TABLE IF NOT EXISTS bill_items (id INTEGER PRIMARY KEY AUTOINCREMENT, bill_id INTEGER NOT NULL REFERENCES bills(id) ON DELETE CASCADE, product_id INTEGER REFERENCES products(id) ON DELETE SET NULL, product_name TEXT NOT NULL, sku TEXT DEFAULT '', hsn_code TEXT DEFAULT '', unit TEXT NOT NULL DEFAULT 'pcs', qty REAL NOT NULL, unit_price REAL NOT NULL, discount_percent REAL NOT NULL DEFAULT 0, gst_rate REAL NOT NULL DEFAULT 0, tax_amount REAL NOT NULL DEFAULT 0, line_total REAL NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS stock_movements (id INTEGER PRIMARY KEY AUTOINCREMENT, product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE, type TEXT NOT NULL, qty_change REAL NOT NULL, before_qty REAL NOT NULL, after_qty REAL NOT NULL, unit_cost REAL NOT NULL DEFAULT 0, reference_type TEXT DEFAULT 'manual', reference_id TEXT DEFAULT '', note TEXT DEFAULT '', created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
    `CREATE TABLE IF NOT EXISTS whatsapp_alerts (id INTEGER PRIMARY KEY AUTOINCREMENT, product_id INTEGER REFERENCES products(id) ON DELETE SET NULL, product_name TEXT DEFAULT '', alert_type TEXT NOT NULL, recipient TEXT NOT NULL, message TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'queued', error_message TEXT DEFAULT '', created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
    `CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL DEFAULT (datetime('now')))`,
    `CREATE TABLE IF NOT EXISTS product_images (key TEXT PRIMARY KEY, content_type TEXT NOT NULL, data_base64 TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
    `CREATE TABLE IF NOT EXISTS backups (filename TEXT PRIMARY KEY, content TEXT NOT NULL, size INTEGER NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
    'ALTER TABLE products ADD COLUMN alert_muted INTEGER NOT NULL DEFAULT 0',
    "ALTER TABLE products ADD COLUMN hsn_code TEXT DEFAULT ''",
    "ALTER TABLE bill_items ADD COLUMN hsn_code TEXT DEFAULT ''",
    "ALTER TABLE bills ADD COLUMN vehicle_number TEXT DEFAULT ''",
    "ALTER TABLE bills ADD COLUMN place_of_supply TEXT DEFAULT ''",
    "ALTER TABLE bills ADD COLUMN state_code TEXT DEFAULT ''",
    "ALTER TABLE bills ADD COLUMN customer_address TEXT DEFAULT ''",
    "ALTER TABLE bills ADD COLUMN customer_gstin TEXT DEFAULT ''",
    "ALTER TABLE bills ADD COLUMN customer_pan TEXT DEFAULT ''",
    "ALTER TABLE bills ADD COLUMN ship_to_name TEXT DEFAULT ''",
    "ALTER TABLE bills ADD COLUMN ship_to_address TEXT DEFAULT ''",
    "ALTER TABLE bills ADD COLUMN ship_to_phone TEXT DEFAULT ''",
    "ALTER TABLE bills ADD COLUMN ship_to_gstin TEXT DEFAULT ''",
  ]) {
    try {
      await db.prepare(ddl).run();
    } catch {
      // Column already exists — safe to ignore
    }
  }
  try {
    await db.batch([
      db.prepare(`INSERT OR IGNORE INTO settings (key, value) VALUES ('alert_connected_device', 'true')`),
      db.prepare(`INSERT OR IGNORE INTO settings (key, value) VALUES ('alert_loop_enabled', 'true')`),
      db.prepare(`INSERT OR IGNORE INTO settings (key, value) VALUES ('alert_loop_minutes', '5')`),
      db.prepare(`INSERT OR IGNORE INTO settings (key, value) VALUES ('auto_backup_enabled', 'true')`),
      db.prepare(`INSERT OR IGNORE INTO settings (key, value) VALUES ('auto_backup_time', '20:00')`),
      db.prepare(`INSERT OR IGNORE INTO settings (key, value) VALUES ('auto_backup_whatsapp_number', '917203008708')`),
      db.prepare(`INSERT OR IGNORE INTO settings (key, value) VALUES ('auto_backup_last_date', '')`),
      db.prepare(`INSERT OR IGNORE INTO settings (key, value) VALUES ('auto_backup_last_status', '')`),
    ]);
  } catch {
    // Safe to ignore if settings table isn't initialized yet
  }
  try {
    await ensureAuthDefaults(db);
  } catch {
    // Safe to ignore if settings table isn't initialized yet
  }
  schemaEnsured = true;
}

const PUBLIC_API_PATHS = new Set([
  '/api/health',
  '/api/auth/login',
  '/api/auth/logout',
  '/api/auth/me',
]);

const INTERNAL_DAEMON_PATHS = new Set([
  '/api/alerts/run-reminder-loop',
  '/api/backup/run-scheduled',
]);

app.use('/api/*', cors());

app.use('/api/*', async (c, next) => {
  await ensureSchema(c.env.DB);
  const path = c.req.path;

  if (PUBLIC_API_PATHS.has(path)) {
    return next();
  }

  // Allow local Baileys background schedulers using x-api-key (or localhost when no key is set)
  if (INTERNAL_DAEMON_PATHS.has(path) && c.req.method === 'POST') {
    const apiKey = c.env.WHATSAPP_API_KEY || '';
    const provided = c.req.header('x-api-key') || '';
    if (apiKey && provided === apiKey) {
      return next();
    }
    if (!apiKey) {
      try {
        const host = new URL(c.req.url).hostname;
        if (host === '127.0.0.1' || host === 'localhost') {
          return next();
        }
      } catch {
        // fall through to session check
      }
    }
  }

  const session = await getValidSession(c);
  if (!session) {
    return c.json({ error: 'Please login to continue' }, 401);
  }

  return next();
});

app.onError((err, c) => {
  console.error('Worker API error:', err);
  return c.json({ error: err.message || 'Internal server error' }, 500);
});

app.get('/api/health', (c) =>
  c.json({
    ok: true,
    app: c.env.APP_NAME || 'Gurukrupa Billing & Stock',
    database: 'Cloudflare D1',
    storage: 'Cloudflare R2',
    whatsapp: 'Baileys Service',
  })
);

app.route('/api/auth', authRoutes);
app.route('/api/dashboard', dashboardRoutes);
app.route('/api/products', productRoutes);
app.route('/api/categories', categoryRoutes);
app.route('/api/customers', customerRoutes);
app.route('/api/bills', billRoutes);
app.route('/api/stock', stockRoutes);
app.route('/api/alerts', alertRoutes);
app.route('/api/settings', settingsRoutes);
app.route('/api/backup', backupRoutes);
app.route('/api/files', fileRoutes);

app.notFound((c) => {
  if (c.req.path.startsWith('/api/')) {
    return c.json({ error: 'API route not found' }, 404);
  }
  return c.env.ASSETS.fetch(c.req.raw);
});

export default {
  fetch: app.fetch,
  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext) {
    await ensureSchema(env.DB);
    ctx.waitUntil(Promise.all([runLowStockReminderLoop(env, false), runScheduledBackup(env, { force: false })]));
  },
};
