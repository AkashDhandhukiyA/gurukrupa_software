import { Hono } from 'hono';
import type { Env } from '../types';
import { cleanText } from '../lib/utils';

export const customerRoutes = new Hono<{ Bindings: Env }>();

customerRoutes.get('/', async (c) => {
  const search = cleanText(c.req.query('search'), 100);
  const params: unknown[] = [];
  let where = '';
  if (search) {
    where = 'WHERE c.name LIKE ? OR c.phone LIKE ? OR c.whatsapp LIKE ? OR c.gstin LIKE ?';
    const like = `%${search}%`;
    params.push(like, like, like, like);
  }

  const { results } = await c.env.DB
    .prepare(
      `SELECT c.*,
              COUNT(CASE WHEN b.payment_status != 'cancelled' THEN 1 END) AS total_bills,
              COALESCE(SUM(CASE WHEN b.payment_status != 'cancelled' THEN b.grand_total ELSE 0 END), 0) AS total_spent,
              COALESCE(SUM(CASE WHEN b.payment_status IN ('pending', 'partial') THEN b.grand_total - b.paid_amount ELSE 0 END), 0) AS pending_due
       FROM customers c
       LEFT JOIN bills b ON b.customer_id = c.id
       ${where}
       GROUP BY c.id
       ORDER BY c.name ASC`
    )
    .bind(...params)
    .all();

  return c.json({ customers: results ?? [] });
});

customerRoutes.post('/', async (c) => {
  const body: Record<string, unknown> = await c.req.json<Record<string, unknown>>().catch(() => ({}));
  const name = cleanText(body.name, 140);
  if (!name) return c.json({ error: 'Customer name is required' }, 400);

  const phone = cleanText(body.phone, 30);
  const whatsapp = cleanText(body.whatsapp, 30) || phone;
  const email = cleanText(body.email, 120);
  const gstin = cleanText(body.gstin, 30).toUpperCase();
  const address = cleanText(body.address, 300);

  const res = await c.env.DB
    .prepare(
      `INSERT INTO customers (name, phone, whatsapp, email, gstin, address)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .bind(name, phone, whatsapp, email, gstin, address)
    .run();

  const customer = await c.env.DB
    .prepare('SELECT * FROM customers WHERE id = ?')
    .bind(res.meta.last_row_id)
    .first();

  return c.json({ customer }, 201);
});

customerRoutes.put('/:id', async (c) => {
  const id = Number.parseInt(c.req.param('id'), 10);
  if (!Number.isFinite(id)) return c.json({ error: 'Invalid customer ID' }, 400);

  const existing = await c.env.DB
    .prepare('SELECT * FROM customers WHERE id = ?')
    .bind(id)
    .first<Record<string, unknown>>();
  if (!existing) return c.json({ error: 'Customer not found' }, 404);

  const body: Record<string, unknown> = await c.req.json<Record<string, unknown>>().catch(() => ({}));
  const name = body.name !== undefined ? cleanText(body.name, 140) : String(existing.name);
  if (!name) return c.json({ error: 'Customer name is required' }, 400);

  const phone = body.phone !== undefined ? cleanText(body.phone, 30) : String(existing.phone || '');
  const whatsapp = body.whatsapp !== undefined ? cleanText(body.whatsapp, 30) : String(existing.whatsapp || '');
  const email = body.email !== undefined ? cleanText(body.email, 120) : String(existing.email || '');
  const gstin = body.gstin !== undefined ? cleanText(body.gstin, 30).toUpperCase() : String(existing.gstin || '');
  const address = body.address !== undefined ? cleanText(body.address, 300) : String(existing.address || '');

  await c.env.DB
    .prepare(
      `UPDATE customers
       SET name = ?, phone = ?, whatsapp = ?, email = ?, gstin = ?, address = ?, updated_at = datetime('now')
       WHERE id = ?`
    )
    .bind(name, phone, whatsapp, email, gstin, address, id)
    .run();

  const customer = await c.env.DB.prepare('SELECT * FROM customers WHERE id = ?').bind(id).first();
  return c.json({ customer });
});

customerRoutes.delete('/:id', async (c) => {
  const id = Number.parseInt(c.req.param('id'), 10);
  if (!Number.isFinite(id)) return c.json({ error: 'Invalid customer ID' }, 400);
  await c.env.DB.prepare('DELETE FROM customers WHERE id = ?').bind(id).run();
  return c.json({ deleted: true });
});
