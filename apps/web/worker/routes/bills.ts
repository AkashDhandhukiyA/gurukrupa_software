import { Hono } from 'hono';
import type { BillItemRow, BillRow, Env, ProductRow } from '../types';
import { cleanText, getSettingsMap, round2, toNumber } from '../lib/utils';
import {
  generateInvoiceNumber,
  renderInvoiceHtml,
} from '../lib/invoice';
import {
  checkAndSendLowStockAlerts,
  dispatchInvoicePdfOnWhatsApp,
} from '../lib/whatsapp';

export const billRoutes = new Hono<{ Bindings: Env }>();

billRoutes.get('/', async (c) => {
  const search = cleanText(c.req.query('search'), 100);
  const status = cleanText(c.req.query('status'), 20);
  const limit = Math.min(200, Math.max(10, Number.parseInt(c.req.query('limit') || '100', 10) || 100));

  const conditions: string[] = [];
  const params: unknown[] = [];

  if (status && status !== 'all') {
    conditions.push('b.payment_status = ?');
    params.push(status);
  }
  if (search) {
    conditions.push('(b.invoice_no LIKE ? OR b.customer_name LIKE ? OR b.customer_phone LIKE ? OR b.vehicle_number LIKE ?)');
    const like = `%${search}%`;
    params.push(like, like, like, like);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const { results } = await c.env.DB
    .prepare(
      `SELECT b.*, (SELECT COUNT(*) FROM bill_items bi WHERE bi.bill_id = b.id) AS item_count
       FROM bills b
       ${where}
       ORDER BY b.id DESC
       LIMIT ?`
    )
    .bind(...params, limit)
    .all();

  return c.json({ bills: results ?? [] });
});

billRoutes.get('/:id', async (c) => {
  const id = Number.parseInt(c.req.param('id'), 10);
  if (!Number.isFinite(id)) return c.json({ error: 'Invalid bill ID' }, 400);

  const bill = await c.env.DB
    .prepare('SELECT * FROM bills WHERE id = ?')
    .bind(id)
    .first<BillRow>();
  if (!bill) return c.json({ error: 'Bill not found' }, 404);

  const { results: items } = await c.env.DB
    .prepare('SELECT * FROM bill_items WHERE bill_id = ? ORDER BY id ASC')
    .bind(id)
    .all<BillItemRow>();

  return c.json({ bill, items: items ?? [] });
});

billRoutes.post('/', async (c) => {
  const body: {
    customer_id?: number | null;
    customer_name?: string;
    customer_phone?: string;
    customer_address?: string;
    customer_gstin?: string;
    customer_pan?: string;
    vehicle_number?: string;
    place_of_supply?: string;
    state_code?: string;
    ship_to_name?: string;
    ship_to_address?: string;
    ship_to_phone?: string;
    ship_to_gstin?: string;
    items?: Array<{
      product_id: number;
      qty: number;
      unit_price?: number;
      discount_percent?: number;
    }>;
    bill_discount?: number;
    payment_method?: string;
    payment_status?: string;
    paid_amount?: number;
    notes?: string;
    send_whatsapp_bill?: boolean;
  } = await c.req.json<{
    customer_id?: number | null;
    customer_name?: string;
    customer_phone?: string;
    customer_address?: string;
    customer_gstin?: string;
    customer_pan?: string;
    vehicle_number?: string;
    place_of_supply?: string;
    state_code?: string;
    ship_to_name?: string;
    ship_to_address?: string;
    ship_to_phone?: string;
    ship_to_gstin?: string;
    items?: Array<{
      product_id: number;
      qty: number;
      unit_price?: number;
      discount_percent?: number;
    }>;
    bill_discount?: number;
    payment_method?: string;
    payment_status?: string;
    paid_amount?: number;
    notes?: string;
    send_whatsapp_bill?: boolean;
  }>().catch(() => ({}));

  const rawItems = Array.isArray(body.items) ? body.items : [];
  if (rawItems.length === 0) {
    return c.json({ error: 'Please add at least one product to the bill' }, 400);
  }

  const settings = await getSettingsMap(c.env.DB);
  const allowNegative = settings.allow_negative_stock === 'true';

  // Aggregate duplicate product rows so stock checks are accurate
  const merged = new Map<
    number,
    { product_id: number; qty: number; unit_price?: number; discount_percent: number }
  >();
  for (const row of rawItems) {
    const pid = Number.parseInt(String(row.product_id), 10);
    const qty = round2(toNumber(row.qty, 0));
    if (!Number.isFinite(pid) || qty <= 0) {
      return c.json({ error: 'Every bill item needs a valid product and positive quantity' }, 400);
    }
    const existing = merged.get(pid);
    if (existing) {
      existing.qty = round2(existing.qty + qty);
      if (row.discount_percent !== undefined) {
        existing.discount_percent = Math.min(100, Math.max(0, round2(toNumber(row.discount_percent, 0))));
      }
      if (row.unit_price !== undefined) {
        existing.unit_price = Math.max(0, round2(toNumber(row.unit_price, 0)));
      }
    } else {
      merged.set(pid, {
        product_id: pid,
        qty,
        unit_price: row.unit_price !== undefined ? Math.max(0, round2(toNumber(row.unit_price, 0))) : undefined,
        discount_percent: Math.min(100, Math.max(0, round2(toNumber(row.discount_percent, 0)))),
      });
    }
  }

  const productIds = [...merged.keys()];
  const placeholders = productIds.map(() => '?').join(',');
  const { results: dbProducts } = await c.env.DB
    .prepare(`SELECT * FROM products WHERE is_active = 1 AND id IN (${placeholders})`)
    .bind(...productIds)
    .all<ProductRow>();

  const productMap = new Map<number, ProductRow>();
  for (const p of dbProducts ?? []) {
    productMap.set(p.id, p);
  }

  const computedItems: Array<BillItemRow & { before_qty: number; after_qty: number; purchase_price: number }> = [];
  let subtotal = 0;
  let itemDiscountTotal = 0;
  let taxTotal = 0;

  for (const entry of merged.values()) {
    const product = productMap.get(entry.product_id);
    if (!product) {
      return c.json({ error: `Product ID ${entry.product_id} not found or inactive` }, 400);
    }
    if (!allowNegative && product.stock_qty < entry.qty) {
      return c.json(
        {
          error: `Insufficient stock for "${product.name}". Available: ${product.stock_qty} ${product.unit}, requested: ${entry.qty} ${product.unit}.`,
        },
        400
      );
    }

    const unitPrice = entry.unit_price ?? product.selling_price;
    const gross = round2(unitPrice * entry.qty);
    const disc = round2((gross * entry.discount_percent) / 100);
    const taxable = round2(gross - disc);
    const tax = round2((taxable * product.gst_rate) / 100);
    const lineTotal = round2(taxable + tax);

    subtotal = round2(subtotal + gross);
    itemDiscountTotal = round2(itemDiscountTotal + disc);
    taxTotal = round2(taxTotal + tax);

    computedItems.push({
      product_id: product.id,
      product_name: product.name,
      sku: product.sku,
      hsn_code: product.hsn_code || '',
      unit: product.unit,
      qty: entry.qty,
      unit_price: unitPrice,
      discount_percent: entry.discount_percent,
      gst_rate: product.gst_rate,
      tax_amount: tax,
      line_total: lineTotal,
      before_qty: product.stock_qty,
      after_qty: round2(product.stock_qty - entry.qty),
      purchase_price: product.purchase_price,
    });
  }

  const billDiscount = Math.max(0, round2(toNumber(body.bill_discount, 0)));
  const totalDiscount = round2(itemDiscountTotal + billDiscount);
  const rawGrand = Math.max(0, round2(subtotal - totalDiscount + taxTotal));
  const roundedGrand = Math.round(rawGrand);
  const roundOff = round2(roundedGrand - rawGrand);
  const grandTotal = roundedGrand;

  const allowedMethods = ['cash', 'upi', 'card', 'bank', 'credit'];
  const paymentMethod = allowedMethods.includes(String(body.payment_method))
    ? String(body.payment_method)
    : 'cash';

  const allowedStatuses = ['paid', 'pending', 'partial'];
  let paymentStatus = allowedStatuses.includes(String(body.payment_status))
    ? String(body.payment_status)
    : paymentMethod === 'credit'
      ? 'pending'
      : 'paid';

  let paidAmount =
    body.paid_amount !== undefined
      ? Math.max(0, round2(toNumber(body.paid_amount, 0)))
      : paymentStatus === 'paid'
        ? grandTotal
        : 0;

  if (paidAmount >= grandTotal && grandTotal > 0) {
    paymentStatus = 'paid';
    paidAmount = grandTotal;
  } else if (paidAmount > 0 && paidAmount < grandTotal) {
    paymentStatus = 'partial';
  }

  const customerId = body.customer_id ? Number.parseInt(String(body.customer_id), 10) || null : null;
  let customerName = cleanText(body.customer_name, 140) || 'Walk-in Customer';
  let customerPhone = cleanText(body.customer_phone, 30);
  let customerAddress = cleanText(body.customer_address, 300);
  let customerGstin = cleanText(body.customer_gstin, 30).toUpperCase();
  let customerPan = cleanText(body.customer_pan, 20).toUpperCase();

  if (customerId) {
    const cust = await c.env.DB
      .prepare('SELECT name, phone, whatsapp, address, gstin FROM customers WHERE id = ?')
      .bind(customerId)
      .first<{ name: string; phone: string; whatsapp: string; address: string; gstin: string }>();
    if (cust) {
      if (!body.customer_name) customerName = cust.name;
      if (!customerPhone) customerPhone = cust.whatsapp || cust.phone;
      if (!customerAddress) customerAddress = cust.address || '';
      if (!customerGstin) customerGstin = (cust.gstin || '').toUpperCase();
    }
  }
  if (!customerPan && customerGstin.length === 15) {
    customerPan = customerGstin.slice(2, 12);
  }

  const vehicleNumber = cleanText(body.vehicle_number, 40).toUpperCase();
  const placeOfSupply = cleanText(body.place_of_supply, 80) || settings.shop_state || 'Gujarat';
  const stateCode = cleanText(body.state_code, 10) || settings.shop_state_code || (settings.shop_gstin?.slice(0, 2) || '24');
  const shipToName = cleanText(body.ship_to_name, 140) || customerName;
  const shipToAddress = cleanText(body.ship_to_address, 300) || customerAddress;
  const shipToPhone = cleanText(body.ship_to_phone, 30) || customerPhone;
  const shipToGstin = cleanText(body.ship_to_gstin, 30).toUpperCase() || customerGstin;

  const notes = cleanText(body.notes, 400);
  const invoiceNo = await generateInvoiceNumber(c.env.DB, settings.invoice_prefix || 'GK');
  const invoiceR2Key = `invoices/${invoiceNo}.html`;

  // 1) Insert bill header first to obtain bill_id
  const billInsert = await c.env.DB
    .prepare(
      `INSERT INTO bills
        (invoice_no, customer_id, customer_name, customer_phone, customer_address, customer_gstin, customer_pan,
         vehicle_number, place_of_supply, state_code, ship_to_name, ship_to_address, ship_to_phone, ship_to_gstin,
         subtotal, discount_amount, tax_amount, round_off, grand_total, payment_method, payment_status,
         paid_amount, notes, invoice_r2_key)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      invoiceNo,
      customerId,
      customerName,
      customerPhone,
      customerAddress,
      customerGstin,
      customerPan,
      vehicleNumber,
      placeOfSupply,
      stateCode,
      shipToName,
      shipToAddress,
      shipToPhone,
      shipToGstin,
      subtotal,
      totalDiscount,
      taxTotal,
      roundOff,
      grandTotal,
      paymentMethod,
      paymentStatus,
      paidAmount,
      notes,
      invoiceR2Key
    )
    .run();

  const billId = Number(billInsert.meta.last_row_id);

  // 2) Atomically insert bill items, deduct stock, and record stock movements
  const stmts: D1PreparedStatement[] = [];
  for (const item of computedItems) {
    stmts.push(
      c.env.DB
        .prepare(
          `INSERT INTO bill_items
            (bill_id, product_id, product_name, sku, hsn_code, unit, qty, unit_price, discount_percent, gst_rate, tax_amount, line_total)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          billId,
          item.product_id,
          item.product_name,
          item.sku,
          item.hsn_code || '',
          item.unit,
          item.qty,
          item.unit_price,
          item.discount_percent,
          item.gst_rate,
          item.tax_amount,
          item.line_total
        )
    );
    stmts.push(
      c.env.DB
        .prepare(`UPDATE products SET stock_qty = stock_qty - ?, updated_at = datetime('now') WHERE id = ?`)
        .bind(item.qty, item.product_id)
    );
    stmts.push(
      c.env.DB
        .prepare(
          `INSERT INTO stock_movements (product_id, type, qty_change, before_qty, after_qty, unit_cost, reference_type, reference_id, note)
           VALUES (?, 'SALE', ?, ?, ?, ?, 'bill', ?, ?)`
        )
        .bind(
          item.product_id,
          -item.qty,
          item.before_qty,
          item.after_qty,
          item.purchase_price,
          invoiceNo,
          `Sold on bill ${invoiceNo}`
        )
    );
  }
  await c.env.DB.batch(stmts);

  const createdBill = await c.env.DB
    .prepare('SELECT * FROM bills WHERE id = ?')
    .bind(billId)
    .first<BillRow>();

  // 3) Store printable invoice HTML snapshot in Cloudflare R2
  let r2Saved = false;
  if (createdBill && c.env.BUCKET) {
    try {
      const html = renderInvoiceHtml(createdBill, computedItems, settings);
      await c.env.BUCKET.put(invoiceR2Key, html, {
        httpMetadata: {
          contentType: 'text/html; charset=utf-8',
        },
      });
      r2Saved = true;
    } catch {
      // Non-fatal: bill is already committed in D1
    }
  }

  // 4) Trigger WhatsApp low-stock alerts via Baileys service for any item now <= min_stock_qty
  const lowStockAlertResult = await checkAndSendLowStockAlerts(c.env, productIds);

  // 5) Optionally send the Tax Invoice PDF to customer's WhatsApp
  let customerBillResult = null;
  if (body.send_whatsapp_bill && customerPhone && createdBill) {
    customerBillResult = await dispatchInvoicePdfOnWhatsApp(c.env, {
      recipients: [customerPhone],
      bill: createdBill,
      items: computedItems,
      settings,
    });
    if (customerBillResult.sent > 0) {
      await c.env.DB
        .prepare('UPDATE bills SET whatsapp_sent = 1 WHERE id = ?')
        .bind(billId)
        .run();
      createdBill.whatsapp_sent = 1;
    }
  }

  return c.json(
    {
      bill: createdBill,
      items: computedItems,
      r2Saved,
      lowStockAlerts: lowStockAlertResult,
      customerBillWhatsApp: customerBillResult,
    },
    201
  );
});

billRoutes.patch('/:id/payment', async (c) => {
  const id = Number.parseInt(c.req.param('id'), 10);
  if (!Number.isFinite(id)) return c.json({ error: 'Invalid bill ID' }, 400);

  const bill = await c.env.DB
    .prepare('SELECT * FROM bills WHERE id = ?')
    .bind(id)
    .first<BillRow>();
  if (!bill) return c.json({ error: 'Bill not found' }, 404);
  if (bill.payment_status === 'cancelled') {
    return c.json({ error: 'Cannot update payment for a cancelled bill' }, 400);
  }

  const body: { paid_amount?: number; payment_status?: string; payment_method?: string } = await c.req.json<{ paid_amount?: number; payment_status?: string; payment_method?: string }>().catch(() => ({}));
  const paidAmount =
    body.paid_amount !== undefined
      ? Math.max(0, round2(toNumber(body.paid_amount, bill.grand_total)))
      : bill.grand_total;
  let status = body.payment_status || (paidAmount >= bill.grand_total ? 'paid' : paidAmount > 0 ? 'partial' : 'pending');
  if (!['paid', 'pending', 'partial'].includes(status)) status = 'paid';
  const method =
    body.payment_method && ['cash', 'upi', 'card', 'bank', 'credit'].includes(body.payment_method)
      ? body.payment_method
      : bill.payment_method;

  await c.env.DB
    .prepare(`UPDATE bills SET paid_amount = ?, payment_status = ?, payment_method = ? WHERE id = ?`)
    .bind(paidAmount, status, method, id)
    .run();

  const updated = await c.env.DB.prepare('SELECT * FROM bills WHERE id = ?').bind(id).first<BillRow>();
  return c.json({ bill: updated });
});

billRoutes.post('/:id/cancel', async (c) => {
  const id = Number.parseInt(c.req.param('id'), 10);
  if (!Number.isFinite(id)) return c.json({ error: 'Invalid bill ID' }, 400);

  const bill = await c.env.DB
    .prepare('SELECT * FROM bills WHERE id = ?')
    .bind(id)
    .first<BillRow>();
  if (!bill) return c.json({ error: 'Bill not found' }, 404);
  if (bill.payment_status === 'cancelled') {
    return c.json({ error: 'Bill is already cancelled' }, 400);
  }

  const { results: items } = await c.env.DB
    .prepare('SELECT * FROM bill_items WHERE bill_id = ?')
    .bind(id)
    .all<BillItemRow>();

  const stmts: D1PreparedStatement[] = [
    c.env.DB.prepare(`UPDATE bills SET payment_status = 'cancelled' WHERE id = ?`).bind(id),
  ];

  for (const item of items ?? []) {
    if (!item.product_id) continue;
    const prod = await c.env.DB
      .prepare('SELECT stock_qty, purchase_price, min_stock_qty, alert_muted FROM products WHERE id = ?')
      .bind(item.product_id)
      .first<{ stock_qty: number; purchase_price: number; min_stock_qty: number; alert_muted: number }>();
    if (!prod) continue;
    const afterQty = round2(prod.stock_qty + item.qty);
    const nextMuted = afterQty > prod.min_stock_qty ? 0 : prod.alert_muted;
    stmts.push(
      c.env.DB
        .prepare(`UPDATE products SET stock_qty = ?, alert_muted = ?, updated_at = datetime('now') WHERE id = ?`)
        .bind(afterQty, nextMuted, item.product_id)
    );
    stmts.push(
      c.env.DB
        .prepare(
          `INSERT INTO stock_movements (product_id, type, qty_change, before_qty, after_qty, unit_cost, reference_type, reference_id, note)
           VALUES (?, 'RETURN', ?, ?, ?, ?, 'cancel', ?, ?)`
        )
        .bind(
          item.product_id,
          item.qty,
          prod.stock_qty,
          afterQty,
          prod.purchase_price,
          bill.invoice_no,
          `Restocked from cancelled bill ${bill.invoice_no}`
        )
    );
  }

  await c.env.DB.batch(stmts);
  const updated = await c.env.DB.prepare('SELECT * FROM bills WHERE id = ?').bind(id).first<BillRow>();
  return c.json({ bill: updated, restocked: true });
});

billRoutes.post('/:id/send-whatsapp', async (c) => {
  const id = Number.parseInt(c.req.param('id'), 10);
  if (!Number.isFinite(id)) return c.json({ error: 'Invalid bill ID' }, 400);

  const body: { phone?: string } = await c.req.json<{ phone?: string }>().catch(() => ({}));
  const bill = await c.env.DB.prepare('SELECT * FROM bills WHERE id = ?').bind(id).first<BillRow>();
  if (!bill) return c.json({ error: 'Bill not found' }, 404);

  const phone = cleanText(body.phone, 30) || bill.customer_phone;
  if (!phone) {
    return c.json({ error: 'Customer WhatsApp number is required' }, 400);
  }

  const { results: items } = await c.env.DB
    .prepare('SELECT * FROM bill_items WHERE bill_id = ? ORDER BY id ASC')
    .bind(id)
    .all<BillItemRow>();

  const settings = await getSettingsMap(c.env.DB);
  const result = await dispatchInvoicePdfOnWhatsApp(c.env, {
    recipients: [phone],
    bill,
    items: items ?? [],
    settings,
  });

  if (result.sent > 0) {
    await c.env.DB.prepare('UPDATE bills SET whatsapp_sent = 1 WHERE id = ?').bind(id).run();
  }

  return c.json({ result });
});
