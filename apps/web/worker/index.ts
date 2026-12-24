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
