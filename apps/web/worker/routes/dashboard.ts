import { Hono } from 'hono';
import type { Env } from '../types';
import { callWhatsAppService } from '../lib/whatsapp';
import { getSettingsMap } from '../lib/utils';

export const dashboardRoutes = new Hono<{ Bindings: Env }>();

dashboardRoutes.get('/', async (c) => {
  const db = c.env.DB;

  const [
    todaySales,
    monthSales,
    totalProducts,
    lowStockCount,
    outOfStockCount,
    mutedLowStockCount,
    stockValuation,
    pendingBills,
    lowStockItems,
    recentBills,
    salesLast7Days,
    recentAlerts,
    settings,
  ] = await Promise.all([
    db
      .prepare(
        `SELECT COALESCE(SUM(grand_total), 0) AS revenue, COUNT(*) AS count
         FROM bills
         WHERE payment_status != 'cancelled' AND date(created_at) = date('now')`
      )
      .first<{ revenue: number; count: number }>(),
    db
      .prepare(
        `SELECT COALESCE(SUM(grand_total), 0) AS revenue, COUNT(*) AS count
         FROM bills
         WHERE payment_status != 'cancelled' AND strftime('%Y-%m', created_at) = strftime('%Y-%m', 'now')`
      )
      .first<{ revenue: number; count: number }>(),
    db
      .prepare(`SELECT COUNT(*) AS count FROM products WHERE is_active = 1`)
      .first<{ count: number }>(),
    db
      .prepare(
        `SELECT COUNT(*) AS count FROM products
         WHERE is_active = 1 AND alert_muted = 0 AND stock_qty > 0 AND stock_qty <= min_stock_qty`
      )
      .first<{ count: number }>(),
    db
      .prepare(
        `SELECT COUNT(*) AS count FROM products
         WHERE is_active = 1 AND alert_muted = 0 AND stock_qty <= 0`
      )
      .first<{ count: number }>(),
    db
      .prepare(
        `SELECT COUNT(*) AS count FROM products
         WHERE is_active = 1 AND alert_muted = 1 AND stock_qty <= min_stock_qty`
      )
      .first<{ count: number }>(),
    db
      .prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN stock_qty > 0 THEN stock_qty * purchase_price ELSE 0 END), 0) AS cost_value,
           COALESCE(SUM(CASE WHEN stock_qty > 0 THEN stock_qty * selling_price ELSE 0 END), 0) AS retail_value
         FROM products
         WHERE is_active = 1`
      )
      .first<{ cost_value: number; retail_value: number }>(),
    db
      .prepare(
        `SELECT COALESCE(SUM(grand_total - paid_amount), 0) AS amount, COUNT(*) AS count
         FROM bills
         WHERE payment_status IN ('pending', 'partial')`
      )
      .first<{ amount: number; count: number }>(),
    db
      .prepare(
        `SELECT p.id, p.sku, p.name, p.unit, p.stock_qty, p.min_stock_qty, p.supplier_name,
                p.alert_muted, c.name AS category_name
         FROM products p
         LEFT JOIN categories c ON c.id = p.category_id
         WHERE p.is_active = 1 AND p.alert_muted = 0 AND p.stock_qty <= p.min_stock_qty
         ORDER BY p.stock_qty ASC, p.name ASC
         LIMIT 25`
      )
      .all(),
    db
      .prepare(
        `SELECT id, invoice_no, customer_name, grand_total, payment_method, payment_status, created_at
         FROM bills
         ORDER BY id DESC
         LIMIT 8`
      )
      .all(),
    db
      .prepare(
        `SELECT date(created_at) AS day, COALESCE(SUM(grand_total), 0) AS revenue, COUNT(*) AS bills
         FROM bills
         WHERE payment_status != 'cancelled' AND date(created_at) >= date('now', '-89 days')
         GROUP BY date(created_at)
         ORDER BY day ASC`
      )
      .all<{ day: string; revenue: number; bills: number }>(),
    db
      .prepare(
        `SELECT id, product_name, alert_type, recipient, status, created_at
         FROM whatsapp_alerts
         ORDER BY id DESC
         LIMIT 6`
      )
      .all(),
    getSettingsMap(db),
  ]);

  const waStatus = await callWhatsAppService<{ status?: string; connected?: boolean }>(
    c.env,
    '/status',
    { method: 'GET' },
    2000
  );

  // Fill in missing days for a continuous 90-day chart (7D slice used for backwards compatibility)
  const dayMap = new Map<string, { revenue: number; bills: number }>();
  for (const row of salesLast7Days.results ?? []) {
    dayMap.set(row.day, { revenue: row.revenue, bills: row.bills });
  }
  const chartDays90: Array<{ day: string; label: string; revenue: number; bills: number }> = [];
  for (let i = 89; i >= 0; i--) {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - i);
    const key = d.toISOString().slice(0, 10);
    const hit = dayMap.get(key) ?? { revenue: 0, bills: 0 };
    chartDays90.push({
      day: key,
      label: d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric' }),
      revenue: hit.revenue,
      bills: hit.bills,
    });
  }
  const chartDays = chartDays90.slice(-7);

  return c.json({
    kpis: {
      todayRevenue: todaySales?.revenue ?? 0,
      todayBills: todaySales?.count ?? 0,
      monthRevenue: monthSales?.revenue ?? 0,
      monthBills: monthSales?.count ?? 0,
      totalProducts: totalProducts?.count ?? 0,
      lowStockCount: lowStockCount?.count ?? 0,
      outOfStockCount: outOfStockCount?.count ?? 0,
      mutedLowStockCount: mutedLowStockCount?.count ?? 0,
      alertTotalCount: (lowStockCount?.count ?? 0) + (outOfStockCount?.count ?? 0),
      stockCostValue: stockValuation?.cost_value ?? 0,
      stockRetailValue: stockValuation?.retail_value ?? 0,
      pendingAmount: pendingBills?.amount ?? 0,
      pendingCount: pendingBills?.count ?? 0,
    },
    alertLoop: {
      enabled: settings.alert_loop_enabled !== 'false',
      minutes: Number.parseInt(settings.alert_loop_minutes || '5', 10) || 5,
    },
    whatsapp: {
      reachable: waStatus.ok,
      connected: Boolean(waStatus.data?.connected),
      status: waStatus.data?.status ?? 'offline',
    },
    lowStockItems: lowStockItems.results ?? [],
    recentBills: recentBills.results ?? [],
    salesLast7Days: chartDays,
    salesLast90Days: chartDays90,
    recentAlerts: recentAlerts.results ?? [],
  });
});
