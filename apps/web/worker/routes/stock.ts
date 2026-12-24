import { Hono } from 'hono';
import type { Env } from '../types';
import { cleanText } from '../lib/utils';

export const stockRoutes = new Hono<{ Bindings: Env }>();

stockRoutes.get('/movements', async (c) => {
  const productId = c.req.query('productId');
  const type = cleanText(c.req.query('type'), 20);
  const limit = Math.min(300, Math.max(10, Number.parseInt(c.req.query('limit') || '120', 10) || 120));

  const conditions: string[] = [];
  const params: unknown[] = [];

  if (productId) {
    const pid = Number.parseInt(productId, 10);
    if (Number.isFinite(pid)) {
      conditions.push('sm.product_id = ?');
      params.push(pid);
    }
  }
  if (type && type !== 'all') {
    conditions.push('sm.type = ?');
    params.push(type);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const { results } = await c.env.DB
    .prepare(
      `SELECT sm.*, p.name AS product_name, p.sku, p.unit
       FROM stock_movements sm
       JOIN products p ON p.id = sm.product_id
       ${where}
       ORDER BY sm.id DESC
       LIMIT ?`
    )
    .bind(...params, limit)
    .all();

  return c.json({ movements: results ?? [] });
});
