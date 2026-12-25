import { Hono } from 'hono';
import type { Env } from '../types';
import { cleanText, getSettingsMap } from '../lib/utils';

export const settingsRoutes = new Hono<{ Bindings: Env }>();

const ALLOWED_KEYS = new Set([
  'shop_name',
  'shop_tagline',
  'shop_address',
  'shop_city',
  'shop_phone',
  'shop_email',
  'shop_gstin',
  'shop_pan',
  'shop_msme_type',
  'shop_msme_no',
  'shop_state',
  'shop_state_code',
  'bank_details',
  'invoice_prefix',
  'invoice_footer',
  'currency_symbol',
  'allow_negative_stock',
  'auto_whatsapp_alert',
  'alert_connected_device',
  'alert_loop_enabled',
  'alert_loop_minutes',
  'whatsapp_alert_numbers',
  'whatsapp_country_code',
  'whatsapp_service_url',
  'whatsapp_api_key',
  'alert_cooldown_minutes',
  'auto_backup_enabled',
  'auto_backup_time',
  'auto_backup_whatsapp_number',
]);

function stripSensitiveSettings(settings: Record<string, string>) {
  const safe: Record<string, string> = {};
  for (const [k, v] of Object.entries(settings)) {
    if (k.startsWith('admin_') || k === 'whatsapp_api_key') continue;
    safe[k] = v;
  }
  if (settings.whatsapp_api_key) {
    safe.whatsapp_api_key_set = 'true';
  }
  return safe;
}

settingsRoutes.get('/', async (c) => {
  const settings = await getSettingsMap(c.env.DB);
  return c.json({ settings: stripSensitiveSettings(settings) });
});

settingsRoutes.put('/', async (c) => {
  const body = await c.req.json<Record<string, unknown>>().catch(() => ({}));
  const stmts: D1PreparedStatement[] = [];

  for (const [key, val] of Object.entries(body)) {
    if (!ALLOWED_KEYS.has(key)) continue;
    let strVal = cleanText(String(val ?? ''), 500);
    if (key === 'whatsapp_country_code') {
      const digits = strVal.replace(/\D/g, '');
      strVal = digits.length >= 1 && digits.length <= 4 ? digits : '91';
    } else if (key === 'whatsapp_service_url') {
      strVal = strVal.trim().replace(/\/+$/, '');
      if (strVal && !/^https?:\/\//i.test(strVal)) {
        strVal = `https://${strVal}`;
      }
    } else if (key === 'auto_backup_time') {
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(strVal)) {
        strVal = '20:00';
      }
    } else if (key === 'auto_backup_whatsapp_number') {
      strVal = strVal
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => (s.endsWith('@g.us') || s.endsWith('@s.whatsapp.net') ? s : s.replace(/\D/g, '')))
        .join(', ');
    }
    stmts.push(
      c.env.DB
        .prepare(
          `INSERT INTO settings (key, value, updated_at)
           VALUES (?, ?, datetime('now'))
           ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
        )
        .bind(key, strVal)
    );
  }

  if (stmts.length > 0) {
    await c.env.DB.batch(stmts);
  }
  const settings = await getSettingsMap(c.env.DB);
  return c.json({ settings: stripSensitiveSettings(settings) });
});

settingsRoutes.post('/clear-data', async (c) => {
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM bill_items'),
    c.env.DB.prepare('DELETE FROM bills'),
    c.env.DB.prepare('DELETE FROM stock_movements'),
    c.env.DB.prepare('DELETE FROM whatsapp_alerts'),
    c.env.DB.prepare('DELETE FROM products'),
    c.env.DB.prepare('DELETE FROM customers'),
    c.env.DB.prepare('DELETE FROM categories'),
  ]);
  try {
    await c.env.DB
      .prepare(
        `DELETE FROM sqlite_sequence WHERE name IN ('bill_items','bills','stock_movements','whatsapp_alerts','products','customers','categories')`
      )
      .run();
  } catch {
    // Ignore if sqlite_sequence doesn't exist yet
  }
  return c.json({ cleared: true });
});
