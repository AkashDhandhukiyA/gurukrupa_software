import { Hono } from 'hono';
import type { Env } from '../types';

export const fileRoutes = new Hono<{ Bindings: Env }>();

fileRoutes.get('/*', async (c) => {
  // Strip "/api/files/" prefix
  const key = c.req.path.replace(/^\/api\/files\//, '');
  if (!key || key.includes('..')) {
    return c.json({ error: 'Invalid file key' }, 400);
  }
  if (!key.startsWith('products/') && !key.startsWith('invoices/')) {
    return c.json({ error: 'Forbidden file path' }, 403);
  }

  if (!c.env.BUCKET) {
    return c.json({ error: 'File storage (R2) is not enabled yet' }, 503);
  }
  const obj = await c.env.BUCKET.get(key);
  if (!obj) {
    return c.json({ error: 'File not found in R2' }, 404);
  }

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
});
