import { Hono } from 'hono';
import type { Env } from '../types';
import { getSettingsMap, parseRecipients } from '../lib/utils';
import { dispatchBackupFileOnWhatsApp } from '../lib/whatsapp';

export const backupRoutes = new Hono<{ Bindings: Env }>();

const BACKUP_PREFIX = 'backups/';
const SAFE_NAME_RE = /^[A-Za-z0-9._-]+\.json$/;
const DEFAULT_BACKUP_TIME = '20:00'; // 8:00 PM IST
const DEFAULT_BACKUP_NUMBER = '917203008708';

function getIstParts(now = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = Object.fromEntries(
    formatter.formatToParts(now).map((p) => [p.type, p.value])
  );
  const hour = Number.parseInt(parts.hour || '0', 10) % 24;
  const minute = Number.parseInt(parts.minute || '0', 10);
  const dateKey = `${parts.year}-${parts.month}-${parts.day}`;
  const display = now.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
  return { dateKey, hour, minute, totalMinutes: hour * 60 + minute, display };
}

function parseTimeMinutes(timeStr: string): number {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec((timeStr || '').trim());
  if (!m) return 20 * 60;
  return Number.parseInt(m[1], 10) * 60 + Number.parseInt(m[2], 10);
}

async function setSetting(db: D1Database, key: string, value: string) {
  await db
    .prepare(
      `INSERT INTO settings (key, value, updated_at)
       VALUES (?, ?, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
    )
    .bind(key, value)
    .run();
}

export async function runScheduledBackup(
  env: Env,
  options: { force?: boolean; to?: string } = {}
): Promise<{
  triggered: boolean;
  skippedReason?: string;
  filename?: string;
  size?: number;
  counts?: Record<string, number>;
  attempted: number;
  sent: number;
  failed: number;
  details: Array<{ recipient: string; status: string; error?: string }>;
}> {
  const force = Boolean(options.force);
  const settings = await getSettingsMap(env.DB);
  const ist = getIstParts();

  if (!force) {
    if (settings.auto_backup_enabled === 'false') {
      return { triggered: false, skippedReason: 'disabled', attempted: 0, sent: 0, failed: 0, details: [] };
    }
    if (settings.auto_backup_last_date === ist.dateKey) {
      return { triggered: false, skippedReason: 'already_sent_today', attempted: 0, sent: 0, failed: 0, details: [] };
    }
    const targetTime = settings.auto_backup_time || DEFAULT_BACKUP_TIME;
    if (ist.totalMinutes < parseTimeMinutes(targetTime)) {
      return { triggered: false, skippedReason: 'before_scheduled_time', attempted: 0, sent: 0, failed: 0, details: [] };
    }
  }

  const rawRecipients = (options.to || settings.auto_backup_whatsapp_number || DEFAULT_BACKUP_NUMBER).trim();
  const recipients = parseRecipients(rawRecipients);
  const finalRecipients = recipients.length > 0 ? recipients : [DEFAULT_BACKUP_NUMBER];

  const payload = await buildBackupPayload(env.DB);
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  const filename = force
    ? `gurukrupa-backup-${stamp}.json`
    : `gurukrupa-backup-${ist.dateKey}-auto.json`;
  const key = `${BACKUP_PREFIX}${filename}`;
  const jsonContent = JSON.stringify(payload, null, 2);

  await env.BUCKET.put(key, jsonContent, {
    httpMetadata: { contentType: 'application/json; charset=utf-8' },
  });

  const shopName = settings.shop_name || 'Gurukrupa Auto Parts';
  const kb = (jsonContent.length / 1024).toFixed(1);
  const caption = [
    `💾 *${force ? 'MANUAL BACKUP' : 'DAILY AUTO BACKUP'} — ${shopName}*`,
    `━━━━━━━━━━━━━━━━━━━━`,
    `📅 Date: ${ist.display} IST`,
    `📦 Products: *${payload.counts.products}*`,
    `🧾 Bills: *${payload.counts.bills}*`,
    `👥 Customers: *${payload.counts.customers}*`,
    `📁 File: ${filename} (${kb} KB)`,
    `━━━━━━━━━━━━━━━━━━━━`,
    `Keep this file safe. Restore anytime from Settings → Backup & Restore.`,
  ].join('\n');

  const dispatch = await dispatchBackupFileOnWhatsApp(env, {
    recipients: finalRecipients,
    fileName: filename,
    jsonContent,
    settings,
    caption,
  });

  const statusText =
    dispatch.sent > 0
      ? `Sent (${ist.display} IST) to ${finalRecipients.join(', ')}`
      : `Failed (${ist.display} IST): ${dispatch.details[0]?.error || 'WhatsApp send failed'}`;

  await setSetting(env.DB, 'auto_backup_last_status', statusText);
  // Only mark today complete after at least one WhatsApp delivery succeeds,
  // so if WhatsApp was offline at 8:00 PM it retries automatically when back online.
  if (!force && dispatch.sent > 0) {
    await setSetting(env.DB, 'auto_backup_last_date', ist.dateKey);
  }

  return {
    triggered: true,
    filename,
    size: jsonContent.length,
    counts: payload.counts,
    attempted: dispatch.attempted,
    sent: dispatch.sent,
    failed: dispatch.failed,
    details: dispatch.details,
  };
}

interface BackupPayload {
  version: number;
  app: string;
  createdAt: string;
  counts: Record<string, number>;
  data: {
    settings: Array<Record<string, unknown>>;
    categories: Array<Record<string, unknown>>;
    customers: Array<Record<string, unknown>>;
    products: Array<Record<string, unknown>>;
    bills: Array<Record<string, unknown>>;
    bill_items: Array<Record<string, unknown>>;
    stock_movements: Array<Record<string, unknown>>;
    whatsapp_alerts: Array<Record<string, unknown>>;
  };
}

async function buildBackupPayload(db: D1Database): Promise<BackupPayload> {
  const [
    settings,
    categories,
    customers,
    products,
    bills,
    billItems,
    stockMovements,
    whatsappAlerts,
  ] = await Promise.all([
    db.prepare('SELECT * FROM settings').all<Record<string, unknown>>(),
    db.prepare('SELECT * FROM categories ORDER BY id ASC').all<Record<string, unknown>>(),
    db.prepare('SELECT * FROM customers ORDER BY id ASC').all<Record<string, unknown>>(),
    db.prepare('SELECT * FROM products ORDER BY id ASC').all<Record<string, unknown>>(),
    db.prepare('SELECT * FROM bills ORDER BY id ASC').all<Record<string, unknown>>(),
    db.prepare('SELECT * FROM bill_items ORDER BY id ASC').all<Record<string, unknown>>(),
    db.prepare('SELECT * FROM stock_movements ORDER BY id ASC').all<Record<string, unknown>>(),
    db.prepare('SELECT * FROM whatsapp_alerts ORDER BY id ASC').all<Record<string, unknown>>(),
  ]);

  const data = {
    settings: settings.results ?? [],
    categories: categories.results ?? [],
    customers: customers.results ?? [],
    products: products.results ?? [],
    bills: bills.results ?? [],
    bill_items: billItems.results ?? [],
    stock_movements: stockMovements.results ?? [],
    whatsapp_alerts: whatsappAlerts.results ?? [],
  };

  return {
    version: 1,
    app: 'gurukrupa-stock-billing',
    createdAt: new Date().toISOString(),
    counts: {
      products: data.products.length,
      categories: data.categories.length,
      customers: data.customers.length,
      bills: data.bills.length,
      bill_items: data.bill_items.length,
      stock_movements: data.stock_movements.length,
      whatsapp_alerts: data.whatsapp_alerts.length,
      settings: data.settings.length,
    },
    data,
  };
}

async function execInChunks(db: D1Database, stmts: D1PreparedStatement[], chunkSize = 50) {
  for (let i = 0; i < stmts.length; i += chunkSize) {
    await db.batch(stmts.slice(i, i + chunkSize));
  }
}

async function restoreBackupPayload(db: D1Database, payload: BackupPayload) {
  const d = payload?.data;
  if (!d || typeof d !== 'object') {
    throw new Error('Invalid backup file format');
  }

  // Clear existing data in foreign-key-safe order
  await db.batch([
    db.prepare('DELETE FROM bill_items'),
    db.prepare('DELETE FROM bills'),
    db.prepare('DELETE FROM stock_movements'),
    db.prepare('DELETE FROM whatsapp_alerts'),
    db.prepare('DELETE FROM products'),
    db.prepare('DELETE FROM customers'),
    db.prepare('DELETE FROM categories'),
    db.prepare('DELETE FROM settings'),
  ]);

  const stmts: D1PreparedStatement[] = [];

  for (const r of d.settings ?? []) {
    stmts.push(
      db
        .prepare('INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?, ?, ?)')
        .bind(r.key, r.value ?? '', r.updated_at ?? new Date().toISOString())
    );
  }

  for (const r of d.categories ?? []) {
    stmts.push(
      db
        .prepare('INSERT INTO categories (id, name, created_at) VALUES (?, ?, ?)')
        .bind(r.id, r.name, r.created_at ?? new Date().toISOString())
    );
  }

  for (const r of d.customers ?? []) {
    stmts.push(
      db
        .prepare(
          `INSERT INTO customers (id, name, phone, whatsapp, email, gstin, address, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          r.id,
          r.name,
          r.phone ?? '',
          r.whatsapp ?? '',
          r.email ?? '',
          r.gstin ?? '',
          r.address ?? '',
          r.created_at ?? new Date().toISOString(),
          r.updated_at ?? new Date().toISOString()
        )
    );
  }

  for (const r of d.products ?? []) {
    stmts.push(
      db
        .prepare(
          `INSERT INTO products
            (id, sku, barcode, hsn_code, name, description, category_id, unit, purchase_price, selling_price,
             gst_rate, stock_qty, min_stock_qty, supplier_name, image_key, alert_muted, is_active,
             created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          r.id,
          r.sku,
          r.barcode ?? '',
          r.hsn_code ?? '',
          r.name,
          r.description ?? '',
          r.category_id ?? null,
          r.unit ?? 'pcs',
          r.purchase_price ?? 0,
          r.selling_price ?? 0,
          r.gst_rate ?? 0,
          r.stock_qty ?? 0,
          r.min_stock_qty ?? 5,
          r.supplier_name ?? '',
          r.image_key ?? '',
          r.alert_muted ?? 0,
          r.is_active ?? 1,
          r.created_at ?? new Date().toISOString(),
          r.updated_at ?? new Date().toISOString()
        )
    );
  }

  for (const r of d.bills ?? []) {
    stmts.push(
      db
        .prepare(
          `INSERT INTO bills
            (id, invoice_no, customer_id, customer_name, customer_phone, customer_address, customer_gstin,
             customer_pan, vehicle_number, place_of_supply, state_code, ship_to_name, ship_to_address,
             ship_to_phone, ship_to_gstin, subtotal, discount_amount, tax_amount, round_off, grand_total,
             payment_method, payment_status, paid_amount, notes, invoice_r2_key, whatsapp_sent, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          r.id,
          r.invoice_no,
          r.customer_id ?? null,
          r.customer_name ?? 'Walk-in Customer',
          r.customer_phone ?? '',
          r.customer_address ?? '',
          r.customer_gstin ?? '',
          r.customer_pan ?? '',
          r.vehicle_number ?? '',
          r.place_of_supply ?? '',
          r.state_code ?? '',
          r.ship_to_name ?? '',
          r.ship_to_address ?? '',
          r.ship_to_phone ?? '',
          r.ship_to_gstin ?? '',
          r.subtotal ?? 0,
          r.discount_amount ?? 0,
          r.tax_amount ?? 0,
          r.round_off ?? 0,
          r.grand_total ?? 0,
          r.payment_method ?? 'cash',
          r.payment_status ?? 'paid',
          r.paid_amount ?? 0,
          r.notes ?? '',
          r.invoice_r2_key ?? '',
          r.whatsapp_sent ?? 0,
          r.created_at ?? new Date().toISOString()
        )
    );
  }

  for (const r of d.bill_items ?? []) {
    stmts.push(
      db
        .prepare(
          `INSERT INTO bill_items
            (id, bill_id, product_id, product_name, sku, hsn_code, unit, qty, unit_price, discount_percent,
             gst_rate, tax_amount, line_total)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          r.id,
          r.bill_id,
          r.product_id ?? null,
          r.product_name,
          r.sku ?? '',
          r.hsn_code ?? '',
          r.unit ?? 'pcs',
          r.qty ?? 1,
          r.unit_price ?? 0,
          r.discount_percent ?? 0,
          r.gst_rate ?? 0,
          r.tax_amount ?? 0,
          r.line_total ?? 0
        )
    );
  }

  for (const r of d.stock_movements ?? []) {
    stmts.push(
      db
        .prepare(
          `INSERT INTO stock_movements
            (id, product_id, type, qty_change, before_qty, after_qty, unit_cost,
             reference_type, reference_id, note, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          r.id,
          r.product_id,
          r.type,
          r.qty_change ?? 0,
          r.before_qty ?? 0,
          r.after_qty ?? 0,
          r.unit_cost ?? 0,
          r.reference_type ?? 'manual',
          r.reference_id ?? '',
          r.note ?? '',
          r.created_at ?? new Date().toISOString()
        )
    );
  }

  for (const r of d.whatsapp_alerts ?? []) {
    stmts.push(
      db
        .prepare(
          `INSERT INTO whatsapp_alerts
            (id, product_id, product_name, alert_type, recipient, message, status, error_message, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          r.id,
          r.product_id ?? null,
          r.product_name ?? '',
          r.alert_type ?? 'low_stock',
          r.recipient ?? '',
          r.message ?? '',
          r.status ?? 'sent',
          r.error_message ?? '',
          r.created_at ?? new Date().toISOString()
        )
    );
  }

  await execInChunks(db, stmts, 50);

  return {
    products: d.products?.length ?? 0,
    categories: d.categories?.length ?? 0,
    customers: d.customers?.length ?? 0,
    bills: d.bills?.length ?? 0,
  };
}

// Download live backup directly to PC
backupRoutes.get('/export', async (c) => {
  const payload = await buildBackupPayload(c.env.DB);
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  const filename = `gurukrupa-backup-${stamp}.json`;

  return new Response(JSON.stringify(payload, null, 2), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
    },
  });
});

// List saved backups stored in R2
backupRoutes.get('/list', async (c) => {
  const listed = await c.env.BUCKET.list({ prefix: BACKUP_PREFIX, limit: 100 });
  const backups = (listed.objects ?? [])
    .map((obj) => ({
      filename: obj.key.slice(BACKUP_PREFIX.length),
      size: obj.size,
      uploaded: obj.uploaded.toISOString(),
    }))
    .sort((a, b) => b.uploaded.localeCompare(a.uploaded));

  return c.json({ backups });
});

// Create and save a snapshot in R2
backupRoutes.post('/save', async (c) => {
  const payload = await buildBackupPayload(c.env.DB);
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  const filename = `gurukrupa-backup-${stamp}.json`;
  const key = `${BACKUP_PREFIX}${filename}`;
  const body = JSON.stringify(payload);

  await c.env.BUCKET.put(key, body, {
    httpMetadata: { contentType: 'application/json; charset=utf-8' },
  });

  return c.json({
    saved: true,
    filename,
    size: body.length,
    counts: payload.counts,
    createdAt: payload.createdAt,
  }, 201);
});

// Download a saved backup from R2
backupRoutes.get('/download/:filename', async (c) => {
  const filename = c.req.param('filename');
  if (!SAFE_NAME_RE.test(filename)) {
    return c.json({ error: 'Invalid backup filename' }, 400);
  }
  const obj = await c.env.BUCKET.get(`${BACKUP_PREFIX}${filename}`);
  if (!obj) {
    return c.json({ error: 'Backup not found' }, 404);
  }
  return new Response(obj.body, {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
    },
  });
});

// Restore from a saved R2 backup or uploaded JSON payload
backupRoutes.post('/restore', async (c) => {
  const body: { filename?: string; backup?: BackupPayload } = await c.req
    .json<{ filename?: string; backup?: BackupPayload }>()
    .catch(() => ({}));

  let payload: BackupPayload | null = null;
  if (body.filename) {
    if (!SAFE_NAME_RE.test(body.filename)) {
      return c.json({ error: 'Invalid backup filename' }, 400);
    }
    const obj = await c.env.BUCKET.get(`${BACKUP_PREFIX}${body.filename}`);
    if (!obj) {
      return c.json({ error: 'Backup not found' }, 404);
    }
    payload = JSON.parse(await obj.text()) as BackupPayload;
  } else if (body.backup) {
    payload = body.backup;
  }

  if (!payload || !payload.data) {
    return c.json({ error: 'Please provide a valid backup file or snapshot' }, 400);
  }

  const restored = await restoreBackupPayload(c.env.DB, payload);
  return c.json({ restored: true, counts: restored });
});

// Run scheduled daily backup (called by Baileys 60s checker or Cloudflare Cron)
backupRoutes.post('/run-scheduled', async (c) => {
  const outcome = await runScheduledBackup(c.env, { force: false });
  return c.json(outcome);
});

// Send backup file to WhatsApp right now (manual test/trigger)
backupRoutes.post('/send-whatsapp', async (c) => {
  const body: { to?: string } = await c.req.json<{ to?: string }>().catch(() => ({}));
  const outcome = await runScheduledBackup(c.env, { force: true, to: body.to });
  return c.json(outcome);
});

// Delete a saved backup from R2
backupRoutes.delete('/:filename', async (c) => {
  const filename = c.req.param('filename');
  if (!SAFE_NAME_RE.test(filename)) {
    return c.json({ error: 'Invalid backup filename' }, 400);
  }
  await c.env.BUCKET.delete(`${BACKUP_PREFIX}${filename}`);
  return c.json({ deleted: true });
});
