import type { BillItemRow, BillRow, Env, ProductRow, SettingsMap } from '../types';
import { getSettingsMap, parseRecipients } from './utils';

export interface AlertDispatchResult {
  attempted: number;
  sent: number;
  failed: number;
  skipped: number;
  details: Array<{ recipient: string; status: string; error?: string }>;
}

export async function getWhatsAppConfig(env: Env): Promise<{ baseUrl: string; apiKey: string }> {
  let baseUrl = (env.WHATSAPP_SERVICE_URL || '').trim().replace(/\/+$/, '');
  let apiKey = (env.WHATSAPP_API_KEY || '').trim();

  if (!baseUrl || !apiKey) {
    try {
      const settings = await getSettingsMap(env.DB);
      if (!baseUrl && settings.whatsapp_service_url) {
        baseUrl = settings.whatsapp_service_url.trim().replace(/\/+$/, '');
      }
      if (!apiKey && settings.whatsapp_api_key) {
        apiKey = settings.whatsapp_api_key.trim();
      }
    } catch {
      // ignore if settings unavailable
    }
  }
  return { baseUrl, apiKey };
}

export async function callWhatsAppService<T = Record<string, unknown>>(
  env: Env,
  path: string,
  init: RequestInit = {},
  timeoutMs = 7000
): Promise<{ ok: boolean; status: number; data?: T; error?: string; unconfigured?: boolean }> {
  const { baseUrl, apiKey } = await getWhatsAppConfig(env);
  if (!baseUrl) {
    return {
      ok: false,
      status: 0,
      unconfigured: true,
      error: 'WhatsApp server is not connected yet. Add your server URL below to link WhatsApp.',
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers = new Headers(init.headers);
    if (!headers.has('Content-Type') && init.body) {
      headers.set('Content-Type', 'application/json');
    }
    if (apiKey) {
      headers.set('x-api-key', apiKey);
    }

    const res = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers,
      signal: controller.signal,
    });
    const text = await res.text();
    let json: T | undefined;
    try {
      json = text ? (JSON.parse(text) as T) : undefined;
    } catch {
      // non-json response
    }
    if (!res.ok) {
      let errMsg =
        (json && typeof json === 'object' && 'error' in json && String((json as Record<string, unknown>).error)) ||
        text ||
        `HTTP ${res.status}`;
      if (res.status === 404 && errMsg.includes('Cannot POST /send-')) {
        errMsg = 'WhatsApp service needs a restart to enable PDF sending. Close and reopen start.bat (or run npm start).';
      }
      return { ok: false, status: res.status, data: json, error: errMsg };
    }
    return { ok: true, status: res.status, data: json };
  } catch (err) {
    const message =
      err instanceof Error
        ? err.name === 'AbortError'
          ? 'WhatsApp service timed out'
          : err.message
        : String(err);
    return { ok: false, status: 0, error: message };
  } finally {
    clearTimeout(timer);
  }
}

function formatIstTimestamp(): string {
  return new Date().toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function buildLowStockMessage(
  product: Pick<ProductRow, 'id' | 'name' | 'sku' | 'stock_qty' | 'min_stock_qty' | 'unit' | 'supplier_name'>,
  settings: SettingsMap
): string {
  const shopName = settings.shop_name || 'Gurukrupa Auto Parts';
  const shopPhone = settings.shop_phone ? `\n📞 Contact: ${settings.shop_phone}` : '';
  const isOut = product.stock_qty <= 0;
  const header = isOut ? '🚨 *GURUKRUPA ALERT — OUT OF STOCK*' : '⚠️ *GURUKRUPA ALERT — LOW STOCK*';
  const lines = [
    header,
    `━━━━━━━━━━━━━━━━━━━━`,
    `🏪 Store: *${shopName}*${shopPhone}`,
    `📦 Product: *${product.name}*`,
    `🔖 SKU / Item No: ${product.sku || `#${product.id}`}`,
    `📉 Current Qty: *${product.stock_qty} ${product.unit}*`,
    `🎯 Min Alert Level: ${product.min_stock_qty} ${product.unit}`,
  ];
  if (product.supplier_name) {
    lines.push(`🚚 Supplier: ${product.supplier_name}`);
  }
  lines.push(
    `🕒 Time: ${formatIstTimestamp()}`,
    `━━━━━━━━━━━━━━━━━━━━`,
    isOut ? '❗ Please reorder immediately!' : '🔔 Please restock soon (or turn OFF alert on Dashboard).'
  );
  return lines.join('\n');
}

export function buildLowStockSummaryMessage(
  products: Array<Pick<ProductRow, 'id' | 'name' | 'sku' | 'stock_qty' | 'min_stock_qty' | 'unit'>>,
  settings: SettingsMap
): string {
  const shopName = settings.shop_name || 'Gurukrupa Auto Parts';
  const shopPhone = settings.shop_phone ? `\n📞 Contact: ${settings.shop_phone}` : '';
  const outItems = products.filter((p) => p.stock_qty <= 0);
  const lowItems = products.filter((p) => p.stock_qty > 0 && p.stock_qty <= p.min_stock_qty);

  const lines = [
    `📢 *GURUKRUPA ALERT — STOCK SUMMARY*`,
    `━━━━━━━━━━━━━━━━━━━━`,
    `🏪 Store: *${shopName}*${shopPhone}`,
    `📊 Total Alerts: *${products.length}* (Out: ${outItems.length} · Low: ${lowItems.length})`,
    `🕒 Time: ${formatIstTimestamp()}`,
    `━━━━━━━━━━━━━━━━━━━━`,
  ];
  products.slice(0, 40).forEach((p, idx) => {
    const icon = p.stock_qty <= 0 ? '🔴' : '🟡';
    lines.push(`${idx + 1}. ${icon} *${p.name}* (${p.sku || `#${p.id}`}) — *${p.stock_qty}* / min ${p.min_stock_qty} ${p.unit}`);
  });
  if (products.length > 40) {
    lines.push(`...and ${products.length - 40} more item(s).`);
  }
  lines.push(`━━━━━━━━━━━━━━━━━━━━`, '🔔 Restock or turn OFF individual alerts on Dashboard.');
  return lines.join('\n');
}

async function logAlert(
  db: D1Database,
  entry: {
    product_id: number | null;
    product_name: string;
    alert_type: 'low_stock' | 'out_of_stock' | 'summary' | 'bill' | 'test' | 'backup';
    recipient: string;
    message: string;
    status: 'sent' | 'failed' | 'queued' | 'skipped';
    error_message?: string;
  }
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO whatsapp_alerts (product_id, product_name, alert_type, recipient, message, status, error_message)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      entry.product_id,
      entry.product_name,
      entry.alert_type,
      entry.recipient,
      entry.message,
      entry.status,
      entry.error_message || ''
    )
    .run();
}

export async function dispatchWhatsAppMessage(
  env: Env,
  params: {
    recipients: string[];
    message: string;
    alertType: 'low_stock' | 'out_of_stock' | 'summary' | 'bill' | 'test' | 'backup';
    productId?: number | null;
    productName?: string;
    countryCode?: string;
  }
): Promise<AlertDispatchResult> {
  const result: AlertDispatchResult = {
    attempted: params.recipients.length,
    sent: 0,
    failed: 0,
    skipped: 0,
    details: [],
  };

  if (params.recipients.length === 0) {
    await logAlert(env.DB, {
      product_id: params.productId ?? null,
      product_name: params.productName ?? '',
      alert_type: params.alertType,
      recipient: '(none configured)',
      message: params.message,
      status: 'skipped',
      error_message: 'No WhatsApp recipient number configured in Settings',
    });
    result.skipped = 1;
    result.details.push({
      recipient: '(none)',
      status: 'skipped',
      error: 'No WhatsApp recipient number configured in Settings',
    });
    return result;
  }

  for (const recipient of params.recipients) {
    const res = await callWhatsAppService<{ ok?: boolean; to?: string; messageId?: string }>(
      env,
      '/send-alert',
      {
        method: 'POST',
        body: JSON.stringify({
          to: recipient,
          message: params.message,
          countryCode: params.countryCode || '91',
        }),
      }
    );

    const displayRecipient =
      recipient === 'self'
        ? res.data?.to
          ? `${res.data.to.split('@')[0]} (connected)`
          : 'connected device'
        : recipient;

    if (res.ok) {
      result.sent += 1;
      await logAlert(env.DB, {
        product_id: params.productId ?? null,
        product_name: params.productName ?? '',
        alert_type: params.alertType,
        recipient: displayRecipient,
        message: params.message,
        status: 'sent',
      });
      result.details.push({ recipient: displayRecipient, status: 'sent' });
    } else {
      result.failed += 1;
      await logAlert(env.DB, {
        product_id: params.productId ?? null,
        product_name: params.productName ?? '',
        alert_type: params.alertType,
        recipient: displayRecipient,
        message: params.message,
        status: 'failed',
        error_message: res.error || 'Failed to deliver via Baileys service',
      });
      result.details.push({ recipient: displayRecipient, status: 'failed', error: res.error });
    }
  }
  return result;
}

export async function resolveAlertRecipients(env: Env, settings: SettingsMap): Promise<string[]> {
  const configured = parseRecipients(settings.whatsapp_alert_numbers || '');
  const sendToConnected = settings.alert_connected_device !== 'false'; // default true
  const countryCode = (settings.whatsapp_country_code || '91').replace(/\D/g, '') || '91';

  const normalizeDigits = (num: string): string => {
    const d = num.replace(/\D/g, '');
    if (d.length === 10) return `${countryCode}${d}`;
    if (d.length === 11 && d.startsWith('0')) return `${countryCode}${d.slice(1)}`;
    return d;
  };

  if (!sendToConnected) {
    return configured;
  }

  // Query Baileys for connected phone number to avoid sending duplicate alerts
  const waStatus = await callWhatsAppService<{ connected?: boolean; phone?: string | null }>(
    env,
    '/status',
    { method: 'GET' },
    2500
  );
  const connectedPhone = waStatus.ok && waStatus.data?.phone ? waStatus.data.phone : null;

  if (connectedPhone) {
    const existingSet = new Set(configured.map(normalizeDigits));
    if (!existingSet.has(normalizeDigits(connectedPhone))) {
      return [connectedPhone, ...configured];
    }
    return configured;
  }

  // If WhatsApp service is offline/unreachable, fall back to configured numbers or 'self'
  return configured.length > 0 ? configured : ['self'];
}

export async function checkAndSendLowStockAlerts(
  env: Env,
  productIds: number[],
  force = false
): Promise<{ triggered: number; sent: number; failed: number; skipped: number }> {
  if (productIds.length === 0) {
    return { triggered: 0, sent: 0, failed: 0, skipped: 0 };
  }
  const settings = await getSettingsMap(env.DB);
  if (!force && settings.auto_whatsapp_alert === 'false') {
    return { triggered: 0, sent: 0, failed: 0, skipped: 0 };
  }

  const recipients = await resolveAlertRecipients(env, settings);
  const countryCode = settings.whatsapp_country_code || '91';
  const cooldownMinutes = Number.parseInt(settings.alert_cooldown_minutes || '0', 10) || 0;

  const uniqueIds = [...new Set(productIds)];
  const placeholders = uniqueIds.map(() => '?').join(',');
  const { results } = await env.DB
    .prepare(
      `SELECT id, sku, hsn_code, name, stock_qty, min_stock_qty, unit, supplier_name
       FROM products
       WHERE is_active = 1 AND alert_muted = 0 AND id IN (${placeholders}) AND stock_qty <= min_stock_qty`
    )
    .bind(...uniqueIds)
    .all<ProductRow>();

  const lowList = results ?? [];
  if (lowList.length === 0) {
    return { triggered: 0, sent: 0, failed: 0, skipped: 0 };
  }

  let toAlert = lowList;
  let skipped = 0;
  if (!force && cooldownMinutes > 0) {
    const filtered: ProductRow[] = [];
    for (const product of lowList) {
      const recent = await env.DB
        .prepare(
          `SELECT id FROM whatsapp_alerts
           WHERE product_id = ?
             AND alert_type IN ('low_stock', 'out_of_stock')
             AND status = 'sent'
             AND created_at >= datetime('now', ?)`
        )
        .bind(product.id, `-${cooldownMinutes} minutes`)
        .first<{ id: number }>();
      if (recent) {
        skipped += 1;
      } else {
        filtered.push(product);
      }
    }
    toAlert = filtered;
  }

  if (toAlert.length === 0) {
    return { triggered: 0, sent: 0, failed: 0, skipped };
  }

  const dispatch = await dispatchStockAlertPdfOnWhatsApp(env, {
    recipients,
    products: toAlert,
    settings,
    title: toAlert.some((p) => p.stock_qty <= 0)
      ? 'GURUKRUPA ALERT — OUT / LOW STOCK'
      : 'GURUKRUPA ALERT — LOW STOCK',
    caption:
      toAlert.length === 1
        ? `⚠️ *GURUKRUPA ALERT* — ${toAlert[0].name} (${toAlert[0].stock_qty} ${toAlert[0].unit} left)`
        : `⚠️ *GURUKRUPA ALERT* — ${toAlert.length} item(s) need restock`,
    alertType:
      toAlert.length === 1
        ? toAlert[0].stock_qty <= 0
          ? 'out_of_stock'
          : 'low_stock'
        : 'summary',
  });

  return {
    triggered: toAlert.length,
    sent: dispatch.sent,
    failed: dispatch.failed,
    skipped: skipped + dispatch.skipped,
  };
}

export async function dispatchInvoicePdfOnWhatsApp(
  env: Env,
  params: {
    recipients: string[];
    bill: BillRow;
    items: BillItemRow[];
    settings: SettingsMap;
    caption?: string;
  }
): Promise<AlertDispatchResult> {
  const countryCode = params.settings.whatsapp_country_code || '91';
  const shopName = params.settings.shop_name || 'Gurukrupa Auto Parts';
  const shortCaption =
    params.caption ||
    `Tax Invoice *${params.bill.invoice_no}* — ${shopName}${params.bill.vehicle_number ? ` (Vehicle: ${params.bill.vehicle_number})` : ''}`;

  const result: AlertDispatchResult = {
    attempted: params.recipients.length,
    sent: 0,
    failed: 0,
    skipped: 0,
    details: [],
  };

  for (const recipient of params.recipients) {
    const res = await callWhatsAppService<{ ok?: boolean; to?: string }>(
      env,
      '/send-invoice-pdf',
      {
        method: 'POST',
        body: JSON.stringify({
          to: recipient,
          countryCode,
          bill: params.bill,
          items: params.items,
          settings: params.settings,
          caption: shortCaption,
        }),
      },
      15000
    );

    const displayRecipient = res.data?.to ? res.data.to.split('@')[0] : recipient;
    if (res.ok) {
      result.sent += 1;
      await logAlert(env.DB, {
        product_id: null,
        product_name: `${params.bill.invoice_no}.pdf`,
        alert_type: 'bill',
        recipient: displayRecipient,
        message: shortCaption,
        status: 'sent',
      });
      result.details.push({ recipient: displayRecipient, status: 'sent' });
    } else {
      result.failed += 1;
      await logAlert(env.DB, {
        product_id: null,
        product_name: `${params.bill.invoice_no}.pdf`,
        alert_type: 'bill',
        recipient: displayRecipient,
        message: shortCaption,
        status: 'failed',
        error_message: res.error || 'Failed to send Tax Invoice PDF',
      });
      result.details.push({ recipient: displayRecipient, status: 'failed', error: res.error });
    }
  }
  return result;
}

export async function dispatchStockAlertPdfOnWhatsApp(
  env: Env,
  params: {
    recipients: string[];
    products: Array<Pick<ProductRow, 'id' | 'sku' | 'hsn_code' | 'name' | 'stock_qty' | 'min_stock_qty' | 'unit' | 'supplier_name'>>;
    settings: SettingsMap;
    title?: string;
    caption?: string;
    alertType?: 'low_stock' | 'out_of_stock' | 'summary';
  }
): Promise<AlertDispatchResult> {
  const countryCode = params.settings.whatsapp_country_code || '91';
  const shortCaption =
    params.caption ||
    `⚠️ *GURUKRUPA ALERT* — ${params.products.length} item(s) need restock`;

  const result: AlertDispatchResult = {
    attempted: params.recipients.length,
    sent: 0,
    failed: 0,
    skipped: 0,
    details: [],
  };

  if (params.recipients.length === 0) {
    await logAlert(env.DB, {
      product_id: params.products.length === 1 ? params.products[0].id : null,
      product_name: params.products.length === 1 ? params.products[0].name : `${params.products.length} Low Stock Items (PDF)`,
      alert_type: params.alertType || 'summary',
      recipient: '(none configured)',
      message: shortCaption,
      status: 'skipped',
      error_message: 'No WhatsApp recipient configured',
    });
    result.skipped = 1;
    return result;
  }

  for (const recipient of params.recipients) {
    const res = await callWhatsAppService<{ ok?: boolean; to?: string }>(
      env,
      '/send-stock-alert-pdf',
      {
        method: 'POST',
        body: JSON.stringify({
          to: recipient,
          countryCode,
          products: params.products,
          settings: params.settings,
          title: params.title || 'GURUKRUPA ALERT — LOW STOCK',
          caption: shortCaption,
        }),
      },
      15000
    );

    const displayRecipient = res.data?.to ? res.data.to.split('@')[0] : recipient;
    const itemLabel =
      params.products.length === 1
        ? `${params.products[0].name} (PDF)`
        : `${params.products.length} Low Stock Items (PDF)`;

    if (res.ok) {
      result.sent += 1;
      await logAlert(env.DB, {
        product_id: params.products.length === 1 ? params.products[0].id : null,
        product_name: itemLabel,
        alert_type: params.alertType || 'summary',
        recipient: displayRecipient,
        message: shortCaption,
        status: 'sent',
      });
      result.details.push({ recipient: displayRecipient, status: 'sent' });
    } else {
      result.failed += 1;
      await logAlert(env.DB, {
        product_id: params.products.length === 1 ? params.products[0].id : null,
        product_name: itemLabel,
        alert_type: params.alertType || 'summary',
        recipient: displayRecipient,
        message: shortCaption,
        status: 'failed',
        error_message: res.error || 'Failed to send Stock Alert PDF',
      });
      result.details.push({ recipient: displayRecipient, status: 'failed', error: res.error });
    }
  }
  return result;
}

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export async function dispatchBackupFileOnWhatsApp(
  env: Env,
  params: {
    recipients: string[];
    fileName: string;
    jsonContent: string;
    settings: SettingsMap;
    caption: string;
  }
): Promise<AlertDispatchResult> {
  const countryCode = params.settings.whatsapp_country_code || '91';
  const contentBase64 = utf8ToBase64(params.jsonContent);

  const result: AlertDispatchResult = {
    attempted: params.recipients.length,
    sent: 0,
    failed: 0,
    skipped: 0,
    details: [],
  };

  if (params.recipients.length === 0) {
    await logAlert(env.DB, {
      product_id: null,
      product_name: params.fileName,
      alert_type: 'backup',
      recipient: '(none configured)',
      message: params.caption,
      status: 'skipped',
      error_message: 'No backup WhatsApp recipient number configured',
    });
    result.skipped = 1;
    result.details.push({
      recipient: '(none)',
      status: 'skipped',
      error: 'No backup WhatsApp recipient number configured',
    });
    return result;
  }

  for (const recipient of params.recipients) {
    const res = await callWhatsAppService<{ ok?: boolean; to?: string }>(
      env,
      '/send-file',
      {
        method: 'POST',
        body: JSON.stringify({
          to: recipient,
          countryCode,
          fileName: params.fileName,
          contentBase64,
          mimetype: 'application/json',
          caption: params.caption,
        }),
      },
      30000
    );

    const displayRecipient = res.data?.to ? res.data.to.split('@')[0] : recipient;
    if (res.ok) {
      result.sent += 1;
      await logAlert(env.DB, {
        product_id: null,
        product_name: params.fileName,
        alert_type: 'backup',
        recipient: displayRecipient,
        message: params.caption,
        status: 'sent',
      });
      result.details.push({ recipient: displayRecipient, status: 'sent' });
    } else {
      result.failed += 1;
      await logAlert(env.DB, {
        product_id: null,
        product_name: params.fileName,
        alert_type: 'backup',
        recipient: displayRecipient,
        message: params.caption,
        status: 'failed',
        error_message: res.error || 'Failed to send backup file on WhatsApp',
      });
      result.details.push({ recipient: displayRecipient, status: 'failed', error: res.error });
    }
  }
  return result;
}

export async function runLowStockReminderLoop(
  env: Env,
  force = false
): Promise<{
  count: number;
  sent: number;
  failed: number;
  skipped: number;
  skippedReason?: string;
}> {
  const settings = await getSettingsMap(env.DB);
  if (!force && settings.alert_loop_enabled === 'false') {
    return { count: 0, sent: 0, failed: 0, skipped: 0, skippedReason: 'loop_disabled' };
  }
  if (!force && settings.auto_whatsapp_alert === 'false') {
    return { count: 0, sent: 0, failed: 0, skipped: 0, skippedReason: 'auto_alert_disabled' };
  }

  const { results } = await env.DB
    .prepare(
      `SELECT id, sku, hsn_code, name, stock_qty, min_stock_qty, unit, supplier_name
       FROM products
       WHERE is_active = 1 AND alert_muted = 0 AND stock_qty <= min_stock_qty
       ORDER BY stock_qty ASC, name ASC`
    )
    .all<ProductRow>();

  const list = results ?? [];
  if (list.length === 0) {
    return { count: 0, sent: 0, failed: 0, skipped: 0, skippedReason: 'no_active_low_stock' };
  }

  const recipients = await resolveAlertRecipients(env, settings);
  const dispatch = await dispatchStockAlertPdfOnWhatsApp(env, {
    recipients,
    products: list,
    settings,
    title: 'GURUKRUPA ALERT — LOW STOCK',
    caption: `⚠️ *GURUKRUPA ALERT* — ${list.length} item(s) need restock (5-min reminder)`,
    alertType: list.length === 1 ? (list[0].stock_qty <= 0 ? 'out_of_stock' : 'low_stock') : 'summary',
  });

  return {
    count: list.length,
    sent: dispatch.sent,
    failed: dispatch.failed,
    skipped: dispatch.skipped,
  };
}
