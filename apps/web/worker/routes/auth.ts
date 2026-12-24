import { Hono } from 'hono';
import type { Context } from 'hono';
import type { Env } from '../types';

export const authRoutes = new Hono<{ Bindings: Env }>();

const SESSION_COOKIE = 'gk_session';
const DEFAULT_ADMIN_EMAIL = 'gurukrupaautoparts2024@gmail.com';
const DEFAULT_ADMIN_PASSWORD = 'gurukrupa2024';

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function hashPassword(password: string, existingSalt?: string): Promise<string> {
  const salt = existingSalt || toHex(crypto.getRandomValues(new Uint8Array(16)));
  const data = new TextEncoder().encode(`${salt}:${password}`);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  return `${salt}:${toHex(digest)}`;
}

async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const [salt] = storedHash.split(':');
  if (!salt) return false;
  const computed = await hashPassword(password, salt);
  return timingSafeEqual(computed, storedHash);
}

export async function ensureAuthDefaults(db: D1Database): Promise<void> {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS auth_sessions (
        token TEXT PRIMARY KEY,
        email TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        expires_at TEXT NOT NULL
      )`
    )
    .run();

  const existingEmail = await db
    .prepare("SELECT value FROM settings WHERE key = 'admin_email'")
    .first<{ value: string }>();
  if (!existingEmail) {
    await db
      .prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('admin_email', ?)")
      .bind(DEFAULT_ADMIN_EMAIL)
      .run();
  }

  const existingHash = await db
    .prepare("SELECT value FROM settings WHERE key = 'admin_password_hash'")
    .first<{ value: string }>();
  if (!existingHash || !existingHash.value) {
    const hashed = await hashPassword(DEFAULT_ADMIN_PASSWORD);
    await db
      .prepare(
        `INSERT INTO settings (key, value, updated_at)
         VALUES ('admin_password_hash', ?, datetime('now'))
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
      )
      .bind(hashed)
      .run();
  }
}

export function extractSessionToken(c: Context<{ Bindings: Env }>): string | null {
  const authHeader = c.req.header('Authorization') || '';
  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }

  const cookieHeader = c.req.header('Cookie') || '';
  for (const part of cookieHeader.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const name = part.slice(0, eq).trim();
    if (name === SESSION_COOKIE) {
      return decodeURIComponent(part.slice(eq + 1).trim());
    }
  }
  return null;
}

export async function getValidSession(
  c: Context<{ Bindings: Env }>
): Promise<{ token: string; email: string } | null> {
  const token = extractSessionToken(c);
  if (!token) return null;

  const row = await c.env.DB
    .prepare(
      `SELECT token, email FROM auth_sessions
       WHERE token = ? AND expires_at > datetime('now')`
    )
    .bind(token)
    .first<{ token: string; email: string }>();

  return row ?? null;
}

function buildCookieHeader(token: string, maxAgeSeconds: number, isSecure: boolean): string {
  const secureFlag = isSecure ? '; Secure' : '';
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secureFlag}`;
}

authRoutes.get('/me', async (c) => {
  const session = await getValidSession(c);
  if (!session) {
    return c.json({ authenticated: false }, 401);
  }
  return c.json({ authenticated: true, email: session.email });
});

authRoutes.post('/login', async (c) => {
  const body: { email?: string; password?: string; remember?: boolean } = await c.req
    .json<{ email?: string; password?: string; remember?: boolean }>()
    .catch(() => ({}));

  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');
  const remember = body.remember !== false;

  if (!email || !password) {
    return c.json({ error: 'Please enter both email ID and password.' }, 400);
  }

  const [emailRow, hashRow] = await Promise.all([
    c.env.DB.prepare("SELECT value FROM settings WHERE key = 'admin_email'").first<{ value: string }>(),
    c.env.DB.prepare("SELECT value FROM settings WHERE key = 'admin_password_hash'").first<{ value: string }>(),
  ]);

  const storedEmail = (emailRow?.value || DEFAULT_ADMIN_EMAIL).trim().toLowerCase();
  const storedHash = hashRow?.value || '';

  const emailMatches = timingSafeEqual(email, storedEmail);
  const passwordMatches = storedHash ? await verifyPassword(password, storedHash) : false;

  if (!emailMatches || !passwordMatches) {
    return c.json({ error: 'Invalid login ID or password.' }, 401);
  }

  const token = toHex(crypto.getRandomValues(new Uint8Array(32)));
  const maxAgeSeconds = remember ? 60 * 60 * 24 * 30 : 60 * 60 * 24;
  const expiresAt = new Date(Date.now() + maxAgeSeconds * 1000)
    .toISOString()
    .slice(0, 19)
    .replace('T', ' ');

  await c.env.DB
    .prepare('INSERT INTO auth_sessions (token, email, expires_at) VALUES (?, ?, ?)')
    .bind(token, storedEmail, expiresAt)
    .run();

  // Opportunistic cleanup of expired sessions
  await c.env.DB
    .prepare("DELETE FROM auth_sessions WHERE expires_at <= datetime('now')")
    .run()
    .catch(() => {});

  const isHttps = c.req.url.startsWith('https://');
  c.header('Set-Cookie', buildCookieHeader(token, maxAgeSeconds, isHttps));

  return c.json({
    ok: true,
    email: storedEmail,
    expiresAt,
  });
});

authRoutes.post('/logout', async (c) => {
  const token = extractSessionToken(c);
  if (token) {
    await c.env.DB
      .prepare('DELETE FROM auth_sessions WHERE token = ?')
      .bind(token)
      .run()
      .catch(() => {});
  }
  const isHttps = c.req.url.startsWith('https://');
  c.header('Set-Cookie', buildCookieHeader('', 0, isHttps));
  return c.json({ ok: true });
});

authRoutes.post('/change-password', async (c) => {
  const session = await getValidSession(c);
  if (!session) {
    return c.json({ error: 'Please login to continue' }, 401);
  }

  const body: { currentPassword?: string; newPassword?: string } = await c.req
    .json<{ currentPassword?: string; newPassword?: string }>()
    .catch(() => ({}));

  const currentPassword = String(body.currentPassword || '');
  const newPassword = String(body.newPassword || '');

  if (!currentPassword || !newPassword) {
    return c.json({ error: 'Enter both current and new password.' }, 400);
  }
  if (newPassword.length < 6) {
    return c.json({ error: 'New password must be at least 6 characters.' }, 400);
  }

  const hashRow = await c.env.DB
    .prepare("SELECT value FROM settings WHERE key = 'admin_password_hash'")
    .first<{ value: string }>();

  const ok = hashRow?.value ? await verifyPassword(currentPassword, hashRow.value) : false;
  if (!ok) {
    return c.json({ error: 'Current password is incorrect.' }, 401);
  }

  const newHash = await hashPassword(newPassword);
  await c.env.DB
    .prepare(
      `INSERT INTO settings (key, value, updated_at)
       VALUES ('admin_password_hash', ?, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
    )
    .bind(newHash)
    .run();

  return c.json({ ok: true });
});
