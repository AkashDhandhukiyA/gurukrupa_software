import { Hono } from 'hono';
import type { Env, ProductRow } from '../types';
import { cleanText, getSettingsMap } from '../lib/utils';
import {
  callWhatsAppService,
  dispatchStockAlertPdfOnWhatsApp,
  dispatchWhatsAppMessage,
  getWhatsAppConfig,
  resolveAlertRecipients,
  runLowStockReminderLoop,
} from '../lib/whatsapp';

export const alertRoutes = new Hono<{ Bindings: Env }>();

alertRoutes.get('/', async (c) => {
  const limit = Math.min(200, Math.max(10, Number.parseInt(c.req.query('limit') || '100', 10) || 100));
  const { results } = await c.env.DB
    .prepare(
      `SELECT * FROM whatsapp_alerts
       ORDER BY id DESC
       LIMIT ?`
    )
    .bind(limit)
    .all();

  return c.json({ alerts: results ?? [] });
});

alertRoutes.get('/whatsapp/status', async (c) => {
  const cfg = await getWhatsAppConfig(c.env);
  if (!cfg.baseUrl) {
    return c.json({
      configured: false,
      serviceUrl: '',
      reachable: false,
      connected: false,
      status: 'not_configured',
      qrDataUrl: null,
      error: 'Connect your WhatsApp server URL below to scan the QR code and enable alerts.',
    });
  }

  const res = await callWhatsAppService<{
    status: string;
    connected: boolean;
    phone?: string | null;
    name?: string | null;
    qrDataUrl?: string | null;
    lastError?: string | null;
  }>(c.env, '/status', { method: 'GET' }, 4000);

  if (!res.ok) {
    return c.json({
      configured: true,
      serviceUrl: cfg.baseUrl,
      reachable: false,
      connected: false,
      status: 'offline',
      qrDataUrl: null,
      error: res.error || 'WhatsApp server is offline or unreachable.',
    });
  }

  return c.json({
    configured: true,
    serviceUrl: cfg.baseUrl,
    reachable: true,
    connected: Boolean(res.data?.connected),
    status: res.data?.status || 'unknown',
    phone: res.data?.phone || null,
    name: res.data?.name || null,
    qrDataUrl: res.data?.qrDataUrl || null,
    lastError: res.data?.lastError || null,
  });
});

alertRoutes.post('/whatsapp/config', async (c) => {
  const body: { url?: string; apiKey?: string } = await c.req
    .json<{ url?: string; apiKey?: string }>()
    .catch(() => ({}));

  let url = String(body.url || '').trim().replace(/\/+$/, '');
  if (url && !/^https?:\/\//i.test(url)) {
    url = `https://${url}`;
  }
  if (url) {
    try {
      new URL(url);
    } catch {
      return c.json({ error: 'Please enter a valid server URL (e.g. https://gurukrupa-whatsapp.onrender.com)' }, 400);
    }
  }

  const stmts = [
    c.env.DB
      .prepare(
        `INSERT INTO settings (key, value, updated_at)
         VALUES ('whatsapp_service_url', ?, datetime('now'))
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
      )
      .bind(url),
  ];

  if (typeof body.apiKey === 'string') {
    stmts.push(
      c.env.DB
        .prepare(
          `INSERT INTO settings (key, value, updated_at)
           VALUES ('whatsapp_api_key', ?, datetime('now'))
           ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
        )
        .bind(body.apiKey.trim())
    );
  }

  await c.env.DB.batch(stmts);
  return c.json({ ok: true, serviceUrl: url });
});

alertRoutes.post('/whatsapp/logout', async (c) => {
  const res = await callWhatsAppService(c.env, '/logout', { method: 'POST' }, 5000);
  if (!res.ok) {
    return c.json({ error: res.error || 'Failed to disconnect WhatsApp' }, 502);
  }
  return c.json({ ok: true });
});

alertRoutes.post('/test', async (c) => {
  const body: { recipient?: string; message?: string } = await c.req
    .json<{ recipient?: string; message?: string }>()
    .catch(() => ({}));
  const settings = await getSettingsMap(c.env.DB);
  const recipients = body.recipient
    ? [cleanText(body.recipient, 60)]
    : await resolveAlertRecipients(c.env, settings);

  const shopName = settings.shop_name || 'Gurukrupa Auto Parts';
  const shopPhone = settings.shop_phone ? `\n📞 Contact: ${settings.shop_phone}` : '';
  const message =
    cleanText(body.message, 500) ||
    `✅ *GURUKRUPA ALERT — TEST MESSAGE*\n━━━━━━━━━━━━━━━━━━━━\n🏪 Store: *${shopName}*${shopPhone}\n✨ Your WhatsApp alert system is connected and working properly!\n━━━━━━━━━━━━━━━━━━━━`;

  const result = await dispatchWhatsAppMessage(c.env, {
    recipients,
    message,
    alertType: 'test',
    productName: 'Connection Test',
    countryCode: settings.whatsapp_country_code || '91',
  });

  return c.json({ result });
});

alertRoutes.post('/send-low-stock-summary', async (c) => {
  const settings = await getSettingsMap(c.env.DB);
  const recipients = await resolveAlertRecipients(c.env, settings);

  const { results: lowProducts } = await c.env.DB
    .prepare(
      `SELECT id, sku, hsn_code, name, stock_qty, min_stock_qty, unit, supplier_name
       FROM products
       WHERE is_active = 1 AND alert_muted = 0 AND stock_qty <= min_stock_qty
       ORDER BY stock_qty ASC, name ASC`
    )
    .all<ProductRow>();

  const list = lowProducts ?? [];
  if (list.length === 0) {
    return c.json({ message: 'No active unmuted low-stock products right now!', count: 0, result: null });
  }

  const result = await dispatchStockAlertPdfOnWhatsApp(c.env, {
    recipients,
    products: list,
    settings,
    title: 'GURUKRUPA ALERT — LOW STOCK SUMMARY',
    caption: `⚠️ *GURUKRUPA ALERT* — ${list.length} item(s) need restock`,
    alertType: 'summary',
  });

  return c.json({ count: list.length, result });
});

alertRoutes.post('/run-reminder-loop', async (c) => {
  const outcome = await runLowStockReminderLoop(c.env, false);
  return c.json(outcome);
});
