import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { BaileysManager } from './baileys.js';
import { generateTaxInvoicePdf, generateStockAlertPdf } from './invoicePdf.js';

const PORT = Number.parseInt(process.env.PORT || '3001', 10);
const API_KEY = process.env.WHATSAPP_API_KEY || '';
const DEFAULT_COUNTRY_CODE = process.env.DEFAULT_COUNTRY_CODE || '91';
const AUTH_DIR = process.env.AUTH_DIR || './auth_info';
const WORKER_API_URL = (process.env.WORKER_API_URL || 'http://127.0.0.1:8787').replace(/\/+$/, '');
const ALERT_LOOP_MINUTES = Math.max(1, Number.parseInt(process.env.ALERT_LOOP_MINUTES || '5', 10) || 5);

const app = express();
app.use(cors());
app.use(express.json({ limit: '15mb' }));

const wa = new BaileysManager({
  authDir: AUTH_DIR,
  defaultCountryCode: DEFAULT_COUNTRY_CODE,
});

function requireApiKey(req, res, next) {
  if (!API_KEY) {
    return next();
  }
  const provided = req.header('x-api-key') || '';
  if (provided !== API_KEY) {
    return res.status(401).json({ error: 'Unauthorized: invalid x-api-key' });
  }
  return next();
}

app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'gurukrupa-whatsapp-baileys',
    version: '2.1-auto-backup',
    connected: wa.connected,
    status: wa.status,
  });
});

app.get('/status', requireApiKey, (_req, res) => {
  res.json(wa.getStatus());
});

app.get('/qr', requireApiKey, (_req, res) => {
  const info = wa.getStatus();
  if (info.connected) {
    return res.json({ connected: true, qrDataUrl: null, message: 'Already connected' });
  }
  return res.json({
    connected: false,
    status: info.status,
    qrDataUrl: info.qrDataUrl,
  });
});

app.post('/send-alert', requireApiKey, async (req, res) => {
  try {
    const { to, message, countryCode } = req.body || {};
    const result = await wa.sendMessage(to, message, countryCode || DEFAULT_COUNTRY_CODE);
    return res.json(result);
  } catch (err) {
    console.error('[Baileys] Send error:', err?.message || err);
    return res.status(400).json({
      ok: false,
      error: err?.message || 'Failed to send WhatsApp message',
    });
  }
});

app.post('/send-invoice-pdf', requireApiKey, async (req, res) => {
  try {
    const { to, countryCode, bill, items, settings, caption } = req.body || {};
    if (!bill || !Array.isArray(items)) {
      return res.status(400).json({ ok: false, error: 'Missing bill or items data' });
    }
    const pdfBuffer = await generateTaxInvoicePdf(bill, items, settings || {});
    const fileName = `${String(bill.invoice_no || 'Invoice').replace(/[^A-Za-z0-9._-]/g, '_')}.pdf`;
    const shortCaption =
      caption ||
      `Tax Invoice *${bill.invoice_no}* — ${settings?.shop_name || 'Gurukrupa Auto Parts'}`;
    const result = await wa.sendDocument(
      to,
      pdfBuffer,
      fileName,
      shortCaption,
      countryCode || DEFAULT_COUNTRY_CODE
    );
    return res.json(result);
  } catch (err) {
    console.error('[Baileys] Send invoice PDF error:', err?.message || err);
    return res.status(400).json({
      ok: false,
      error: err?.message || 'Failed to send Tax Invoice PDF',
    });
  }
});

app.post('/send-stock-alert-pdf', requireApiKey, async (req, res) => {
  try {
    const { to, countryCode, products, settings, title, caption } = req.body || {};
    if (!Array.isArray(products) || products.length === 0) {
      return res.status(400).json({ ok: false, error: 'No products provided for alert PDF' });
    }
    const pdfBuffer = await generateStockAlertPdf(
      products,
      settings || {},
      title || 'GURUKRUPA ALERT — LOW STOCK'
    );
    const stamp = new Date().toISOString().slice(0, 10);
    const fileName = `Gurukrupa-Stock-Alert-${stamp}.pdf`;
    const shortCaption =
      caption ||
      `⚠️ *GURUKRUPA ALERT* — ${products.length} item(s) need restock`;
    const result = await wa.sendDocument(
      to,
      pdfBuffer,
      fileName,
      shortCaption,
      countryCode || DEFAULT_COUNTRY_CODE
    );
    return res.json(result);
  } catch (err) {
    console.error('[Baileys] Send stock alert PDF error:', err?.message || err);
    return res.status(400).json({
      ok: false,
      error: err?.message || 'Failed to send Stock Alert PDF',
    });
  }
});

app.post('/send-file', requireApiKey, async (req, res) => {
  try {
    const { to, countryCode, fileName, contentBase64, mimetype, caption } = req.body || {};
    if (!to) {
      return res.status(400).json({ ok: false, error: 'Recipient phone number is required' });
    }
    if (!fileName || !contentBase64) {
      return res.status(400).json({ ok: false, error: 'Missing fileName or contentBase64' });
    }
    const safeName = String(fileName).replace(/[^A-Za-z0-9._-]/g, '_');
    const fileBuffer = Buffer.from(String(contentBase64), 'base64');
    const result = await wa.sendDocument(
      to,
      fileBuffer,
      safeName,
      caption || '',
      countryCode || DEFAULT_COUNTRY_CODE,
      mimetype || 'application/octet-stream'
    );
    return res.json(result);
  } catch (err) {
    console.error('[Baileys] Send file error:', err?.message || err);
    return res.status(400).json({
      ok: false,
      error: err?.message || 'Failed to send file on WhatsApp',
    });
  }
});

app.post('/logout', requireApiKey, async (_req, res) => {
  try {
    await wa.logout();
    return res.json({ ok: true, message: 'Logged out and restarting QR session' });
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Failed to logout' });
  }
});

app.listen(PORT, () => {
  console.log(`[Gurukrupa WhatsApp] Baileys service running on http://127.0.0.1:${PORT}`);
  if (!API_KEY) {
    console.warn('[Warning] WHATSAPP_API_KEY is empty — set it in .env for production security.');
  }
  wa.start();

  // Background 5-minute low-stock reminder loop (calls Worker D1 to check unmuted low-stock items)
  const intervalMs = ALERT_LOOP_MINUTES * 60 * 1000;
  console.log(`[Reminder Loop] Active — checks every ${ALERT_LOOP_MINUTES} minute(s) via ${WORKER_API_URL}`);
  setInterval(async () => {
    if (!wa.connected) return;
    try {
      const res = await fetch(`${WORKER_API_URL}/api/alerts/run-reminder-loop`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(API_KEY ? { 'x-api-key': API_KEY } : {}),
        },
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data.count > 0) {
        console.log(
          `[Reminder Loop] Sent ${data.sent}/${data.count} low-stock reminder(s) (failed: ${data.failed})`
        );
      }
    } catch (err) {
      console.error('[Reminder Loop] Worker check failed:', err?.message || err);
    }
  }, intervalMs);

  // Daily automatic backup scheduler (checks every 60s; Worker decides using IST time & last sent date)
  console.log(`[Auto Backup] Scheduler active — checks every 60s via ${WORKER_API_URL}`);
  let backupCheckInFlight = false;
  const checkAutoBackup = async () => {
    if (!wa.connected || backupCheckInFlight) return;
    backupCheckInFlight = true;
    try {
      const res = await fetch(`${WORKER_API_URL}/api/backup/run-scheduled`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(API_KEY ? { 'x-api-key': API_KEY } : {}),
        },
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data.triggered) {
        console.log(
          `[Auto Backup] Saved ${data.filename} & sent to ${data.sent}/${data.attempted} WhatsApp recipient(s) (failed: ${data.failed})`
        );
      }
    } catch (err) {
      console.error('[Auto Backup] Worker check failed:', err?.message || err);
    } finally {
      backupCheckInFlight = false;
    }
  };
  setTimeout(checkAutoBackup, 10_000);
  setInterval(checkAutoBackup, 60 * 1000);
});
