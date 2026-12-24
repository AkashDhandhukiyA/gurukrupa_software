import { Hono } from 'hono';
import type { Env } from '../types';
import { cleanText, isD1UniqueError } from '../lib/utils';

export const categoryRoutes = new Hono<{ Bindings: Env }>();

categoryRoutes.get('/', async (c) => {
  const { results } = await c.env.DB
    .prepare(
      `SELECT c.id, c.name, c.created_at,
              COUNT(CASE WHEN p.is_active = 1 THEN 1 END) AS product_count
       FROM categories c
       LEFT JOIN products p ON p.category_id = c.id
       GROUP BY c.id
       ORDER BY c.name ASC`
    )
    .all();
  return c.json({ categories: results ?? [] });
});

categoryRoutes.post('/', async (c) => {
  const body: { name?: string } = await c.req.json<{ name?: string }>().catch(() => ({}));
  const name = cleanText(body.name, 80);
  if (!name) {
    return c.json({ error: 'Category name is required' }, 400);
  }
  try {
    const res = await c.env.DB
      .prepare('INSERT INTO categories (name) VALUES (?)')
      .bind(name)
      .run();
    return c.json({ id: res.meta.last_row_id, name }, 201);
  } catch (err) {
    if (isD1UniqueError(err)) {
      return c.json({ error: 'Category already exists' }, 409);
    }
    throw err;
  }
});

categoryRoutes.delete('/:id', async (c) => {
  const id = Number.parseInt(c.req.param('id'), 10);
  if (!Number.isFinite(id)) return c.json({ error: 'Invalid ID' }, 400);
  await c.env.DB.prepare('DELETE FROM categories WHERE id = ?').bind(id).run();
  return c.json({ deleted: true });
});
