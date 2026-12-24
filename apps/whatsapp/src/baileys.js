import makeWASocket, {
  DisconnectReason,
  fetchLatestBaileysVersion,
  jidNormalizedUser,
  USyncQuery,
  useMultiFileAuthState,
} from '@whiskeysockets/baileys';

// Fix Baileys 6.7.x bug: sending a message to your own connected WhatsApp number
// adds duplicate <user jid="..."/> entries inside makeMessagesSocket's private
// USyncQuery call, causing WhatsApp servers to reject with "400 bad-request".
// Patching USyncQuery.prototype.withUser guarantees deduplication inside the closure.
if (USyncQuery?.prototype?.withUser && !USyncQuery.prototype.__gurukrupaDeduped) {
  const origWithUser = USyncQuery.prototype.withUser;
  USyncQuery.prototype.withUser = function (user) {
    const id = user?.id;
    const phone = user?.phone;
    if (Array.isArray(this.users)) {
      const exists = this.users.some(
        (u) => (id && u?.id === id) || (phone && u?.phone === phone)
      );
      if (exists) return this;
    }
    return origWithUser.call(this, user);
  };
  USyncQuery.prototype.__gurukrupaDeduped = true;
}
import { Boom } from '@hapi/boom';
import pino from 'pino';
import QRCode from 'qrcode';
import qrcodeTerminal from 'qrcode-terminal';
import fs from 'node:fs';
import path from 'node:path';

const logger = pino({ level: 'silent' });

export class BaileysManager {
  constructor({ authDir = './auth_info', defaultCountryCode = '91' } = {}) {
    this.authDir = path.resolve(authDir);
    this.defaultCountryCode = String(defaultCountryCode).replace(/\D/g, '') || '91';
    this.sock = null;
    this.status = 'starting'; // starting | qr | connecting | connected | disconnected | logged_out
    this.connected = false;
    this.qrRaw = null;
    this.qrDataUrl = null;
    this.phone = null;
    this.name = null;
    this.lastError = null;
    this.reconnectAttempts = 0;
    this.reconnectTimer = null;
    this.isStarting = false;
  }

  getStatus() {
    return {
      status: this.status,
      connected: this.connected,
      phone: this.phone,
      name: this.name,
      qrDataUrl: this.qrDataUrl,
      lastError: this.lastError,
    };
  }

  normalizeJid(to, overrideCountryCode) {
    const raw = String(to || '').trim();
    if (!raw) throw new Error('Recipient phone number is required');

    // Special target: send to the connected WhatsApp device itself
    if (raw === 'self' || raw === 'connected') {
      const selfPhone =
        this.phone ||
        (this.sock?.user?.id ? this.sock.user.id.split(':')[0].split('@')[0] : null);
      if (!selfPhone) {
        throw new Error('Connected WhatsApp phone number is not available yet');
      }
      return `${selfPhone}@s.whatsapp.net`;
    }

    // Allow WhatsApp group JIDs and explicit JIDs directly
    if (raw.endsWith('@g.us') || raw.endsWith('@s.whatsapp.net')) {
      return raw;
    }

    let digits = raw.replace(/\D/g, '');
    if (digits.startsWith('00')) {
      digits = digits.slice(2);
    }
    let cc = String(overrideCountryCode || this.defaultCountryCode).replace(/\D/g, '') || '91';
    if (cc.length > 4) {
      cc = this.defaultCountryCode && this.defaultCountryCode.length <= 4 ? this.defaultCountryCode : '91';
    }

    if (digits.length === 10) {
      digits = `${cc}${digits}`;
    } else if (digits.length === 11 && digits.startsWith('0')) {
      digits = `${cc}${digits.slice(1)}`;
    }

    if (digits.length < 10 || digits.length > 15) {
      throw new Error(`Invalid phone number format: "${raw}"`);
    }
    return `${digits}@s.whatsapp.net`;
  }

  async start() {
    if (this.isStarting) return;
    this.isStarting = true;
    clearTimeout(this.reconnectTimer);

    try {
      fs.mkdirSync(this.authDir, { recursive: true });
      const { state, saveCreds } = await useMultiFileAuthState(this.authDir);
      let version;
      try {
        const fetched = await fetchLatestBaileysVersion();
        version = fetched.version;
      } catch {
        version = undefined;
      }

      this.status = 'connecting';
      this.sock = makeWASocket({
        version,
        auth: state,
        logger,
        browser: ['Gurukrupa Stock & Billing', 'Chrome', '1.0.0'],
        markOnlineOnConnect: false,
      });

      this.sock.ev.on('creds.update', saveCreds);

      console.log('[Baileys] USyncQuery duplicate-JID fix active (self-message ready)');

      this.sock.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect, qr } = update;

        if (qr) {
          this.qrRaw = qr;
          this.status = 'qr';
          this.connected = false;
          this.lastError = null;
          try {
            this.qrDataUrl = await QRCode.toDataURL(qr, {
              width: 300,
              margin: 2,
            });
          } catch {
            this.qrDataUrl = null;
          }
          console.log('\n[Baileys] Scan this QR code with WhatsApp (Linked Devices):');
          qrcodeTerminal.generate(qr, { small: true });
        }

        if (connection === 'open') {
          this.status = 'connected';
          this.connected = true;
          this.qrRaw = null;
          this.qrDataUrl = null;
          this.lastError = null;
          this.reconnectAttempts = 0;

          const user = this.sock?.user;
          this.phone = user?.id ? user.id.split(':')[0].split('@')[0] : null;
          this.name = user?.name || user?.verifiedName || null;
          console.log(`[Baileys] WhatsApp connected! Account: ${this.phone || 'unknown'}`);
        }

        if (connection === 'close') {
          this.connected = false;
          const statusCode =
            lastDisconnect?.error instanceof Boom
              ? lastDisconnect.error.output?.statusCode
              : lastDisconnect?.error?.output?.statusCode;

          const loggedOut = statusCode === DisconnectReason.loggedOut;
          this.lastError = lastDisconnect?.error?.message || `Closed (code ${statusCode ?? 'unknown'})`;

          if (loggedOut) {
            this.status = 'logged_out';
            this.phone = null;
            this.name = null;
            console.log('[Baileys] Logged out from WhatsApp. Clearing session & waiting for new QR...');
            this.clearAuthFiles();
            this.scheduleReconnect(1500);
          } else {
            this.status = 'disconnected';
            const delay = Math.min(30000, 2000 * Math.pow(1.5, this.reconnectAttempts));
            this.reconnectAttempts += 1;
            console.log(
              `[Baileys] Connection closed (${this.lastError}). Reconnecting in ${Math.round(delay / 1000)}s...`
            );
            this.scheduleReconnect(delay);
          }
        }
      });
    } catch (err) {
      this.status = 'disconnected';
      this.connected = false;
      this.lastError = err?.message || String(err);
      console.error('[Baileys] Failed to start socket:', this.lastError);
      this.scheduleReconnect(5000);
    } finally {
      this.isStarting = false;
    }
  }

  scheduleReconnect(delayMs) {
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => {
      this.start();
    }, delayMs);
  }

  clearAuthFiles() {
    try {
      if (fs.existsSync(this.authDir)) {
        fs.rmSync(this.authDir, { recursive: true, force: true });
      }
    } catch (err) {
      console.error('[Baileys] Error clearing auth files:', err?.message);
    }
  }

  async sendPayload(to, payload, countryCode) {
    if (!this.connected || !this.sock) {
      throw new Error(
        this.status === 'qr'
          ? 'WhatsApp is not linked yet. Please scan the QR code first.'
          : 'WhatsApp is not connected.'
      );
    }

    let targetJid = this.normalizeJid(to, countryCode);

    // Check individual numbers exist on WhatsApp when possible
    if (targetJid.endsWith('@s.whatsapp.net')) {
      const digits = targetJid.split('@')[0];
      const check = await this.sock.onWhatsApp(digits).catch(() => null);
      if (Array.isArray(check) && check.length > 0) {
        if (!check[0].exists) {
          throw new Error(`Number ${to} is not registered on WhatsApp`);
        }
        if (check[0].jid) {
          targetJid = jidNormalizedUser(check[0].jid);
        }
      }
    }

    const trySend = async (jidToUse) => {
      const sent = await this.sock.sendMessage(jidToUse, payload);
      return {
        ok: true,
        to: jidToUse,
        messageId: sent?.key?.id || null,
      };
    };

    try {
      return await trySend(targetJid);
    } catch (err) {
      const isSelf =
        this.phone && targetJid.split('@')[0].split(':')[0] === String(this.phone);
      const myLid = this.sock?.user?.lid ? jidNormalizedUser(this.sock.user.lid) : null;
      if (isSelf && myLid && myLid !== targetJid && String(err?.message).includes('bad-request')) {
        try {
          console.log(`[Baileys] Retrying self-message via LID: ${myLid}`);
          return await trySend(myLid);
        } catch (lidErr) {
          console.error('[Baileys] LID retry also failed:', lidErr?.message || lidErr);
        }
      }

      const detail =
        [
          err?.message,
          err?.data?.attrs?.error || err?.data?.attrs?.text || '',
          err?.output?.statusCode ? `(code ${err.output.statusCode})` : '',
        ]
          .filter(Boolean)
          .join(' ') || String(err);
      console.error('[Baileys] sendMessage failed:', {
        to,
        targetJid,
        isSelf,
        myLid,
        statusCode: err?.output?.statusCode,
        message: err?.message,
        data: err?.data,
        stack: err?.stack,
      });
      throw new Error(detail);
    }
  }

  async sendMessage(to, message, countryCode) {
    const text = String(message || '').trim();
    if (!text) {
      throw new Error('Message text cannot be empty');
    }
    return this.sendPayload(to, { text }, countryCode);
  }

  async sendDocument(to, buffer, fileName, caption, countryCode, mimetype = 'application/pdf') {
    return this.sendPayload(
      to,
      {
        document: buffer,
        mimetype,
        fileName,
        caption: caption || '',
      },
      countryCode
    );
  }

  async logout() {
    clearTimeout(this.reconnectTimer);
    try {
      if (this.sock) {
        await this.sock.logout().catch(() => {});
        this.sock.end?.(undefined);
      }
    } finally {
      this.connected = false;
      this.phone = null;
      this.name = null;
      this.qrRaw = null;
      this.qrDataUrl = null;
      this.status = 'logged_out';
      this.clearAuthFiles();
      this.scheduleReconnect(1000);
    }
  }
}
