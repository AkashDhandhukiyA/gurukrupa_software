import { Hono } from 'hono';
import type { Env } from '../types';

export const fileRoutes = new Hono<{ Bindings: Env }>();

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

fileRoutes.get('/*', async (c) => {
  const key = c.req.path.replace(/^\/api\/files\//, '');
  if (!key || key.includes('..')) {
    return c.json({ error: 'Invalid file key' }, 400);
  }
  if (!key.startsWith('products/') && !key.startsWith('invoices/')) {
    return c.json({ error: 'Forbidden file path' }, 403);
  }

  if (c.env.BUCKET) {
    const obj = await c.env.BUCKET.get(key);
    if (obj) {
      const headers = new Headers();
      obj.writeHttpMetadata(headers);
      headers.set('etag', obj.httpEtag);
      if (!headers.has('Content-Type')) {
        headers.set('Content-Type', key.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream');
      }
      if (c.req.query('download') === '1') {
        const filename = key.split('/').pop() || 'file';
        headers.set('Content-Disposition', `attachment; filename="${filename}"`);
      }
      return new Response(obj.body, { headers });
    }
  }

  // Fallback: serve product images saved in Cloudflare D1
  if (key.startsWith('products/')) {
    try {
      const row = await c.env.DB
        .prepare('SELECT content_type, data_base64 FROM product_images WHERE key = ?')
        .bind(key)
        .first<{ content_type: string; data_base64: string }>();
      if (row) {
        const bytes = base64ToBytes(row.data_base64);
        const body = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
        return new Response(body, {
          headers: {
            'Content-Type': row.content_type || 'image/jpeg',
            'Cache-Control': 'public, max-age=86400',
          },
        });
      }
    } catch {
      // Table may not exist yet
    }
  }

  return c.json({ error: 'File not found' }, 404);
});
