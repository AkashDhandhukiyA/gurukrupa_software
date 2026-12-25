import { Hono } from 'hono';
import type { Env, ProductRow } from '../types';
import { cleanText, isD1UniqueError, round2, safeFileExt, toNumber } from '../lib/utils';
import { checkAndSendLowStockAlerts } from '../lib/whatsapp';

export const productRoutes = new Hono<{ Bindings: Env }>();

productRoutes.get('/', async (c) => {
  const search = cleanText(c.req.query('search'), 100);
  const categoryId = c.req.query('categoryId');
  const filter = c.req.query('filter'); // low | out | active | all
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (filter !== 'all') {
    conditions.push('p.is_active = 1');
  }
  if (filter === 'low') {
    conditions.push('p.stock_qty <= p.min_stock_qty');
  } else if (filter === 'out') {
    conditions.push('p.stock_qty <= 0');
  } else if (filter === 'muted') {
    conditions.push('p.alert_muted = 1');
  }
  if (categoryId && categoryId !== 'all') {
    const cid = Number.parseInt(categoryId, 10);
    if (Number.isFinite(cid)) {
      conditions.push('p.category_id = ?');
      params.push(cid);
    }
  }
  if (search) {
    conditions.push('(p.name LIKE ? OR p.sku LIKE ? OR p.barcode LIKE ? OR p.hsn_code LIKE ? OR p.supplier_name LIKE ?)');
    const like = `%${search}%`;
    params.push(like, like, like, like, like);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const { results } = await c.env.DB
    .prepare(
      `SELECT p.*, c.name AS category_name
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       ${where}
       ORDER BY p.name ASC`
    )
    .bind(...params)
    .all<ProductRow>();

  return c.json({ products: results ?? [] });
});

productRoutes.get('/:id', async (c) => {
  const id = Number.parseInt(c.req.param('id'), 10);
  if (!Number.isFinite(id)) return c.json({ error: 'Invalid product ID' }, 400);

  const product = await c.env.DB
    .prepare(
      `SELECT p.*, c.name AS category_name
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       WHERE p.id = ?`
    )
    .bind(id)
    .first<ProductRow>();

  if (!product) return c.json({ error: 'Product not found' }, 404);
  return c.json({ product });
});

productRoutes.post('/', async (c) => {
  const body: Record<string, unknown> = await c.req.json<Record<string, unknown>>().catch(() => ({}));
  const name = cleanText(body.name, 160);
  if (!name) return c.json({ error: 'Product name is required' }, 400);

  let sku = cleanText(body.sku, 60).toUpperCase();
  if (!sku) {
    sku = `PRD-${Date.now().toString(36).toUpperCase()}`;
  }
  const barcode = cleanText(body.barcode, 60);
  const hsnCode = cleanText(body.hsn_code, 20).replace(/[^0-9A-Za-z]/g, '').toUpperCase();
  const description = cleanText(body.description, 500);
  const categoryId = body.category_id ? Number.parseInt(String(body.category_id), 10) || null : null;
  const unit = cleanText(body.unit, 20) || 'pcs';
  const purchasePrice = Math.max(0, round2(toNumber(body.purchase_price, 0)));
  const sellingPrice = Math.max(0, round2(toNumber(body.selling_price, 0)));
  const gstRate = Math.min(100, Math.max(0, round2(toNumber(body.gst_rate, 0))));
  const stockQty = round2(toNumber(body.stock_qty, 0));
  const minStockQty = Math.max(0, round2(toNumber(body.min_stock_qty, 5)));
  const supplierName = cleanText(body.supplier_name, 120);

  try {
    const res = await c.env.DB
      .prepare(
        `INSERT INTO products
          (sku, barcode, hsn_code, name, description, category_id, unit, purchase_price, selling_price, gst_rate, stock_qty, min_stock_qty, supplier_name)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        sku,
        barcode,
        hsnCode,
        name,
        description,
        categoryId,
        unit,
        purchasePrice,
        sellingPrice,
        gstRate,
        stockQty,
        minStockQty,
        supplierName
      )
      .run();

    const productId = Number(res.meta.last_row_id);
    if (stockQty !== 0) {
      await c.env.DB
        .prepare(
          `INSERT INTO stock_movements (product_id, type, qty_change, before_qty, after_qty, unit_cost, reference_type, note)
           VALUES (?, 'IN', ?, 0, ?, ?, 'manual', 'Opening stock')`
        )
        .bind(productId, stockQty, stockQty, purchasePrice)
        .run();
    }

    let alertSummary = null;
    if (stockQty <= minStockQty) {
      alertSummary = await checkAndSendLowStockAlerts(c.env, [productId]);
    }

    const product = await c.env.DB
      .prepare(
        `SELECT p.*, c.name AS category_name
         FROM products p LEFT JOIN categories c ON c.id = p.category_id
         WHERE p.id = ?`
      )
      .bind(productId)
      .first<ProductRow>();

    return c.json({ product, alertSummary }, 201);
  } catch (err) {
    if (isD1UniqueError(err)) {
      return c.json({ error: `A product with SKU "${sku}" already exists` }, 409);
    }
    throw err;
  }
});

productRoutes.put('/:id', async (c) => {
  const id = Number.parseInt(c.req.param('id'), 10);
  if (!Number.isFinite(id)) return c.json({ error: 'Invalid product ID' }, 400);

  const existing = await c.env.DB
    .prepare('SELECT * FROM products WHERE id = ?')
    .bind(id)
    .first<ProductRow>();
  if (!existing) return c.json({ error: 'Product not found' }, 404);

  const body: Record<string, unknown> = await c.req.json<Record<string, unknown>>().catch(() => ({}));
  const name = body.name !== undefined ? cleanText(body.name, 160) : existing.name;
  if (!name) return c.json({ error: 'Product name is required' }, 400);

  const sku = body.sku !== undefined ? cleanText(body.sku, 60).toUpperCase() || existing.sku : existing.sku;
  const barcode = body.barcode !== undefined ? cleanText(body.barcode, 60) : existing.barcode;
  const hsnCode =
    body.hsn_code !== undefined
      ? cleanText(body.hsn_code, 20).replace(/[^0-9A-Za-z]/g, '').toUpperCase()
      : existing.hsn_code || '';
  const description = body.description !== undefined ? cleanText(body.description, 500) : existing.description;
  const categoryId =
    body.category_id !== undefined
      ? body.category_id
        ? Number.parseInt(String(body.category_id), 10) || null
        : null
      : existing.category_id;
  const unit = body.unit !== undefined ? cleanText(body.unit, 20) || 'pcs' : existing.unit;
  const purchasePrice =
    body.purchase_price !== undefined ? Math.max(0, round2(toNumber(body.purchase_price, 0))) : existing.purchase_price;
  const sellingPrice =
    body.selling_price !== undefined ? Math.max(0, round2(toNumber(body.selling_price, 0))) : existing.selling_price;
  const gstRate =
    body.gst_rate !== undefined ? Math.min(100, Math.max(0, round2(toNumber(body.gst_rate, 0)))) : existing.gst_rate;
  const stockQty = body.stock_qty !== undefined ? round2(toNumber(body.stock_qty, existing.stock_qty)) : existing.stock_qty;
  const minStockQty =
    body.min_stock_qty !== undefined ? Math.max(0, round2(toNumber(body.min_stock_qty, 5))) : existing.min_stock_qty;
  const supplierName =
    body.supplier_name !== undefined ? cleanText(body.supplier_name, 120) : existing.supplier_name;
  const isActive = body.is_active !== undefined ? (body.is_active ? 1 : 0) : existing.is_active;
  const alertMuted =
    stockQty > minStockQty ? 0 : body.alert_muted !== undefined ? (body.alert_muted ? 1 : 0) : existing.alert_muted;

  try {
    await c.env.DB
      .prepare(
        `UPDATE products
         SET sku = ?, barcode = ?, hsn_code = ?, name = ?, description = ?, category_id = ?, unit = ?,
             purchase_price = ?, selling_price = ?, gst_rate = ?, stock_qty = ?,
             min_stock_qty = ?, supplier_name = ?, is_active = ?, alert_muted = ?, updated_at = datetime('now')
         WHERE id = ?`
      )
      .bind(
        sku,
        barcode,
        hsnCode,
        name,
        description,
        categoryId,
        unit,
        purchasePrice,
        sellingPrice,
        gstRate,
        stockQty,
        minStockQty,
        supplierName,
        isActive,
        alertMuted,
        id
      )
      .run();

    if (stockQty !== existing.stock_qty) {
      const diff = round2(stockQty - existing.stock_qty);
      await c.env.DB
        .prepare(
          `INSERT INTO stock_movements (product_id, type, qty_change, before_qty, after_qty, unit_cost, reference_type, note)
           VALUES (?, 'ADJUST', ?, ?, ?, ?, 'manual', 'Edited product stock quantity')`
        )
        .bind(id, diff, existing.stock_qty, stockQty, purchasePrice)
        .run();
    }

    let alertSummary = null;
    if (stockQty <= minStockQty && (stockQty < existing.stock_qty || existing.min_stock_qty !== minStockQty)) {
      alertSummary = await checkAndSendLowStockAlerts(c.env, [id]);
    }

    const updated = await c.env.DB
      .prepare(
        `SELECT p.*, c.name AS category_name
         FROM products p LEFT JOIN categories c ON c.id = p.category_id
         WHERE p.id = ?`
      )
      .bind(id)
      .first<ProductRow>();

    return c.json({ product: updated, alertSummary });
  } catch (err) {
    if (isD1UniqueError(err)) {
      return c.json({ error: `SKU "${sku}" is already used by another product` }, 409);
    }
    throw err;
  }
});

productRoutes.post('/:id/adjust', async (c) => {
  const id = Number.parseInt(c.req.param('id'), 10);
  if (!Number.isFinite(id)) return c.json({ error: 'Invalid product ID' }, 400);

  const product = await c.env.DB
    .prepare('SELECT * FROM products WHERE id = ?')
    .bind(id)
    .first<ProductRow>();
  if (!product) return c.json({ error: 'Product not found' }, 404);

  const body: {
    type?: 'IN' | 'OUT' | 'ADJUST' | 'RETURN';
    qty?: number;
    unit_cost?: number;
    note?: string;
  } = await c.req.json<{
    type?: 'IN' | 'OUT' | 'ADJUST' | 'RETURN';
    qty?: number;
    unit_cost?: number;
    note?: string;
  }>().catch(() => ({}));

  const type = body.type || 'IN';
  const rawQty = toNumber(body.qty, NaN);
  if (!Number.isFinite(rawQty) || (type !== 'ADJUST' && rawQty <= 0)) {
    return c.json({ error: 'Please provide a valid quantity' }, 400);
  }

  let afterQty = product.stock_qty;
  if (type === 'IN' || type === 'RETURN') {
    afterQty = round2(product.stock_qty + rawQty);
  } else if (type === 'OUT') {
    afterQty = round2(product.stock_qty - rawQty);
  } else {
    afterQty = round2(rawQty);
  }
  const qtyChange = round2(afterQty - product.stock_qty);
  const unitCost = body.unit_cost !== undefined ? round2(toNumber(body.unit_cost, product.purchase_price)) : product.purchase_price;
  const note = cleanText(body.note, 240) || `Manual stock ${type}`;

  const newAlertMuted = afterQty > product.min_stock_qty ? 0 : product.alert_muted;

  await c.env.DB.batch([
    c.env.DB
      .prepare(`UPDATE products SET stock_qty = ?, alert_muted = ?, updated_at = datetime('now') WHERE id = ?`)
      .bind(afterQty, newAlertMuted, id),
    c.env.DB
      .prepare(
        `INSERT INTO stock_movements (product_id, type, qty_change, before_qty, after_qty, unit_cost, reference_type, note)
         VALUES (?, ?, ?, ?, ?, ?, 'manual', ?)`
      )
      .bind(id, type, qtyChange, product.stock_qty, afterQty, unitCost, note),
  ]);

  let alertSummary = null;
  if (afterQty <= product.min_stock_qty && afterQty < product.stock_qty) {
    alertSummary = await checkAndSendLowStockAlerts(c.env, [id]);
  }

  const updated = await c.env.DB
    .prepare(
      `SELECT p.*, c.name AS category_name
       FROM products p LEFT JOIN categories c ON c.id = p.category_id
       WHERE p.id = ?`
    )
    .bind(id)
    .first<ProductRow>();

  return c.json({ product: updated, alertSummary });
});

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

productRoutes.post('/:id/image', async (c) => {
  const id = Number.parseInt(c.req.param('id'), 10);
  if (!Number.isFinite(id)) return c.json({ error: 'Invalid product ID' }, 400);

  const product = await c.env.DB
    .prepare('SELECT id, image_key FROM products WHERE id = ?')
    .bind(id)
    .first<{ id: number; image_key: string }>();
  if (!product) return c.json({ error: 'Product not found' }, 404);

  const formData = await c.req.formData();
  const file = formData.get('image');
  if (!(file instanceof File)) {
    return c.json({ error: 'Image file is required under field "image"' }, 400);
  }
  const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif'];
  if (!allowed.includes(file.type)) {
    return c.json({ error: 'Only JPEG, PNG, WebP, or GIF images are allowed' }, 400);
  }
  if (file.size > 5 * 1024 * 1024) {
    return c.json({ error: 'Image must be 5 MB or smaller' }, 400);
  }

  const ext = safeFileExt(file.type, file.name);
  const key = `products/${id}-${Date.now()}.${ext}`;
  const bytes = await file.arrayBuffer();

  if (c.env.BUCKET) {
    await c.env.BUCKET.put(key, bytes, {
      httpMetadata: {
        contentType: file.type,
        cacheControl: 'public, max-age=86400',
      },
    });
    if (product.image_key && product.image_key.startsWith('products/')) {
      await c.env.BUCKET.delete(product.image_key).catch(() => {});
    }
  } else {
    if (bytes.byteLength > 1.5 * 1024 * 1024) {
      return c.json({ error: 'Image is too large (max 1.5 MB). Please choose a smaller photo.' }, 400);
    }
    const base64 = arrayBufferToBase64(bytes);
    await c.env.DB
      .prepare(
        `CREATE TABLE IF NOT EXISTS product_images (
          key TEXT PRIMARY KEY,
          content_type TEXT NOT NULL,
          data_base64 TEXT NOT NULL,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`
      )
      .run();
    await c.env.DB
      .prepare(
        `INSERT INTO product_images (key, content_type, data_base64, created_at)
         VALUES (?, ?, ?, datetime('now'))`
      )
      .bind(key, file.type, base64)
      .run();
    if (product.image_key && product.image_key.startsWith('products/')) {
      await c.env.DB
        .prepare('DELETE FROM product_images WHERE key = ?')
        .bind(product.image_key)
        .run()
        .catch(() => {});
    }
  }

  await c.env.DB
    .prepare(`UPDATE products SET image_key = ?, updated_at = datetime('now') WHERE id = ?`)
    .bind(key, id)
    .run();

  return c.json({ image_key: key, url: `/api/files/${key}` });
});

productRoutes.post('/:id/alert-toggle', async (c) => {
  const id = Number.parseInt(c.req.param('id'), 10);
  if (!Number.isFinite(id)) return c.json({ error: 'Invalid product ID' }, 400);

  const body: { muted?: boolean } = await c.req.json<{ muted?: boolean }>().catch(() => ({}));
  const muted = body.muted ? 1 : 0;

  await c.env.DB
    .prepare(`UPDATE products SET alert_muted = ?, updated_at = datetime('now') WHERE id = ?`)
    .bind(muted, id)
    .run();

  const product = await c.env.DB
    .prepare(
      `SELECT p.*, c.name AS category_name
       FROM products p LEFT JOIN categories c ON c.id = p.category_id
       WHERE p.id = ?`
    )
    .bind(id)
    .first<ProductRow>();

  if (!product) return c.json({ error: 'Product not found' }, 404);
  return c.json({ product });
});

productRoutes.delete('/:id', async (c) => {
  const id = Number.parseInt(c.req.param('id'), 10);
  if (!Number.isFinite(id)) return c.json({ error: 'Invalid product ID' }, 400);

  // Soft delete preserves invoice history & stock movement audit trail
  await c.env.DB
    .prepare(`UPDATE products SET is_active = 0, updated_at = datetime('now') WHERE id = ?`)
    .bind(id)
    .run();

  return c.json({ deleted: true });
});
