import { useEffect, useState } from 'react';
import {
  ShoppingCart,
  RefreshCw,
  ArrowRight,
  Send,
  Loader2,
  BellOff,
  Bell,
  AlertTriangle,
  FileText,
  MessageCircle,
  ShieldCheck,
} from 'lucide-react';
import { useMemo } from 'react';
import type { DashboardData, PageKey } from '../types';
import { api, formatDateTime, formatMoney } from '../api';
import { StatCard } from '../components/StatCard';
import { StatusBadge, StockLevelBadge } from '../components/StatusBadge';
import { DitherGrowthChart } from '@/components/ui/dither-growth-chart';
import { NotificationStackCard, type NotificationItem } from '@/components/ui/card-26';

interface DashboardProps {
  currency: string;
  onNavigate: (page: PageKey) => void;
  notify: (type: 'success' | 'error' | 'info' | 'warning', message: string) => void;
  onCountsChange: (counts: { lowStockCount: number; waConnected: boolean; waReachable: boolean }) => void;
}

export function Dashboard({ currency, onNavigate, notify, onCountsChange }: DashboardProps) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [sendingSummary, setSendingSummary] = useState(false);
  const [togglingId, setTogglingId] = useState<number | null>(null);
  const [togglingLoop, setTogglingLoop] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.dashboard();
      setData(res);
      onCountsChange({
        lowStockCount: res.kpis.alertTotalCount,
        waConnected: res.whatsapp.connected,
        waReachable: res.whatsapp.reachable,
      });
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const sendSummary = async () => {
    setSendingSummary(true);
    try {
      const res = await api.sendLowStockSummary();
      if (!res.result) {
        notify('info', res.message || 'No low-stock items right now');
      } else if (res.result.sent > 0) {
        notify('success', `Low-stock summary sent on WhatsApp (${res.count} items)`);
      } else {
        const err = res.result.details[0]?.error || 'Check WhatsApp settings & Baileys connection';
        notify('warning', `Summary not delivered: ${err}`);
      }
      load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to send WhatsApp summary');
    } finally {
      setSendingSummary(false);
    }
  };

  const turnOffProductAlert = async (id: number, name: string) => {
    setTogglingId(id);
    try {
      await api.toggleProductAlert(id, true);
      notify('success', `Alert turned OFF for "${name}" — removed from Dashboard & 5-min loop.`);
      load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to turn off alert');
    } finally {
      setTogglingId(null);
    }
  };

  const toggleMasterLoop = async () => {
    if (!data) return;
    setTogglingLoop(true);
    try {
      const nextEnabled = !data.alertLoop.enabled;
      await api.saveSettings({ alert_loop_enabled: nextEnabled ? 'true' : 'false' });
      notify(
        nextEnabled ? 'success' : 'info',
        nextEnabled
          ? `5-minute WhatsApp reminder loop turned ON`
          : `5-minute WhatsApp reminder loop turned OFF`
      );
      load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to toggle reminder loop');
    } finally {
      setTogglingLoop(false);
    }
  };

  const alertNotifications = useMemo<NotificationItem[]>(() => {
    const list = data?.recentAlerts ?? [];
    return list.slice(0, 5).map((a) => {
      const normalized = a.created_at
        ? a.created_at.includes('T')
          ? a.created_at
          : a.created_at.replace(' ', 'T') + 'Z'
        : '';
      const ts = normalized ? new Date(normalized).getTime() : Date.now();
      const failed = a.status === 'failed';
      const tone: NotificationItem['tone'] = failed
        ? 'red'
        : a.alert_type === 'bill' || a.alert_type === 'backup'
          ? 'forest'
          : a.alert_type === 'out_of_stock'
            ? 'red'
            : a.alert_type === 'low_stock' || a.alert_type === 'summary'
              ? 'orange'
              : 'teal';
      const icon =
        a.alert_type === 'bill'
          ? FileText
          : a.alert_type === 'backup'
            ? ShieldCheck
            : a.alert_type === 'out_of_stock'
              ? AlertTriangle
              : a.alert_type === 'low_stock' || a.alert_type === 'summary'
                ? Bell
                : MessageCircle;
      const appLabel =
        a.alert_type === 'bill'
          ? 'Invoice PDF'
          : a.alert_type === 'backup'
            ? 'Auto Backup'
            : a.alert_type === 'out_of_stock'
              ? 'Out of Stock'
              : a.alert_type === 'low_stock'
                ? 'Low Stock'
                : a.alert_type === 'summary'
                  ? 'Stock Summary'
                  : 'WhatsApp Test';
      return {
        id: a.id,
        app: appLabel,
        title: a.product_name || appLabel,
        message: a.recipient || '-',
        icon,
        tone,
        arrivedAt: Number.isFinite(ts) ? ts : Date.now(),
        unread: failed || a.alert_type === 'out_of_stock',
        statusLabel: a.status.charAt(0).toUpperCase() + a.status.slice(1),
      };
    });
  }, [data?.recentAlerts]);

  if (loading && !data) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-indigo-600" />
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">Dashboard</h1>
          <p className="mt-0.5 text-xs sm:text-sm text-slate-500">
            Sales summary, live stock status, and automated WhatsApp alerts.
          </p>
        </div>
        <div className="flex w-full sm:w-auto items-center gap-2">
          <button
            type="button"
            onClick={load}
            className="inline-flex flex-1 sm:flex-none items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 sm:py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => onNavigate('billing')}
            className="inline-flex flex-1 sm:flex-none items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 sm:py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
          >
            <ShoppingCart className="h-4 w-4" />
            New Bill
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-4 xl:grid-cols-4">
        <StatCard
          title="Today's Sales"
          value={formatMoney(data.kpis.todayRevenue, currency)}
          subtitle={`${data.kpis.todayBills} bill(s) today · Month: ${formatMoney(data.kpis.monthRevenue, currency)}`}
          imageSrc="/images/stat-sales.jpg"
          tone="emerald"
          onClick={() => onNavigate('bills')}
        />
        <StatCard
          title="Total Products"
          value={String(data.kpis.totalProducts)}
          subtitle={`Stock value: ${formatMoney(data.kpis.stockCostValue, currency)}`}
          imageSrc="/images/stat-products.jpg"
          tone="indigo"
          onClick={() => onNavigate('products')}
        />
        <StatCard
          title="Low / Out of Stock"
          value={String(data.kpis.alertTotalCount)}
          subtitle={`${data.kpis.outOfStockCount} out of stock · ${data.kpis.lowStockCount} low stock`}
          imageSrc="/images/stat-lowstock.jpg"
          tone={data.kpis.alertTotalCount > 0 ? 'amber' : 'emerald'}
          onClick={() => onNavigate('products')}
        />
        <StatCard
          title="Pending Credit Due"
          value={formatMoney(data.kpis.pendingAmount, currency)}
          subtitle={`${data.kpis.pendingCount} unpaid/partial bill(s)`}
          imageSrc="/images/stat-pending.svg"
          tone={data.kpis.pendingAmount > 0 ? 'rose' : 'slate'}
          onClick={() => onNavigate('bills')}
        />
      </div>

      {/* Sales Chart & WhatsApp Card */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <DitherGrowthChart
            theme="light"
            points={data.salesLast90Days ?? data.salesLast7Days}
            currency={currency}
            monthBills={data.kpis.monthBills}
          />
        </div>

        <div className="flex flex-col rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs">
          <div className="flex items-center gap-3">
            <img
              src="/images/whatsapp-badge.svg"
              alt="WhatsApp Alerts"
              className="h-11 w-11 shrink-0 rounded-xl object-cover ring-1 ring-slate-200"
            />
            <div>
              <h2 className="text-base font-semibold text-slate-900">WhatsApp Alerts</h2>
              <p className="text-xs text-slate-500">
                {data.whatsapp.connected
                  ? 'Connected & ready for alerts'
                  : data.whatsapp.reachable
                    ? 'Waiting for QR scan'
                    : 'Service not running'}
              </p>
            </div>
          </div>

          <div className="mt-4 flex-1">
            <NotificationStackCard
              notifications={alertNotifications}
              title="Recent Alerts"
              autoCycle={false}
              compact
            />
          </div>

          <div className="mt-4 flex flex-col gap-2">
            <button
              type="button"
              onClick={sendSummary}
              disabled={sendingSummary || data.kpis.alertTotalCount === 0}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-3.5 py-2.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
            >
              {sendingSummary ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              Send Low-Stock Summary Now
            </button>
            <button
              type="button"
              onClick={() => onNavigate('alerts')}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Open WhatsApp Center <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Low Stock Alert Table & Recent Bills */}
      <div className="grid grid-cols-1 gap-4 sm:gap-6 xl:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3.5 sm:px-5 sm:py-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Low Stock Alerts ({data.alertLoop.minutes}-Min Loop)
              </h2>
              <p className="text-xs text-slate-500">
                Click <strong>OFF</strong> to hide a product & stop its 5-min WhatsApp alerts.
                {data.kpis.mutedLowStockCount > 0 && (
                  <button
                    type="button"
                    onClick={() => onNavigate('products')}
                    className="ml-1.5 font-semibold text-indigo-600 hover:underline"
                  >
                    ({data.kpis.mutedLowStockCount} turned OFF)
                  </button>
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={toggleMasterLoop}
              disabled={togglingLoop}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${data.alertLoop.enabled
                ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-100'
                : 'bg-slate-100 text-slate-600 ring-1 ring-slate-200 hover:bg-slate-200'
                }`}
            >
              {data.alertLoop.enabled ? (
                <Bell className="h-3.5 w-3.5" />
              ) : (
                <BellOff className="h-3.5 w-3.5" />
              )}
              Loop: {data.alertLoop.enabled ? 'ON' : 'OFF'}
            </button>
          </div>
          {data.lowStockItems.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No active low-stock alerts right now!
            </div>
          ) : (
            <>
              {/* Mobile card list */}
              <div className="divide-y divide-slate-100 md:hidden">
                {data.lowStockItems.map((item) => (
                  <div key={item.id} className="flex items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate text-sm font-semibold text-slate-900">{item.name}</p>
                        <StockLevelBadge qty={item.stock_qty} minQty={item.min_stock_qty} />
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Qty: <strong className="text-slate-900">{item.stock_qty} {item.unit}</strong> · min {item.min_stock_qty}
                        {item.supplier_name ? ` · ${item.supplier_name}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => turnOffProductAlert(item.id, item.name)}
                      disabled={togglingId === item.id}
                      className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 ring-1 ring-rose-200 active:scale-95 disabled:opacity-50"
                    >
                      {togglingId === item.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <BellOff className="h-3.5 w-3.5" />
                      )}
                      OFF
                    </button>
                  </div>
                ))}
              </div>

              {/* Desktop table */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-left text-[11px] uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Product</th>
                      <th className="px-3 py-3 text-right">Qty</th>
                      <th className="px-3 py-3 text-right">Status</th>
                      <th className="px-5 py-3 text-right">Admin Alert</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.lowStockItems.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3">
                          <p className="font-medium text-slate-900">{item.name}</p>
                          <p className="text-xs text-slate-400">
                            {item.sku} · min {item.min_stock_qty} {item.unit}
                            {item.supplier_name ? ` · ${item.supplier_name}` : ''}
                          </p>
                        </td>
                        <td className="px-3 py-3 text-right font-bold text-slate-900 whitespace-nowrap">
                          {item.stock_qty} {item.unit}
                        </td>
                        <td className="px-3 py-3 text-right whitespace-nowrap">
                          <StockLevelBadge qty={item.stock_qty} minQty={item.min_stock_qty} />
                        </td>
                        <td className="px-5 py-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => turnOffProductAlert(item.id, item.name)}
                            disabled={togglingId === item.id}
                            title="Turn OFF alert — hides from dashboard & stops 5-min WhatsApp reminders"
                            className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-700 ring-1 ring-rose-200 transition hover:bg-rose-600 hover:text-white disabled:opacity-50"
                          >
                            {togglingId === item.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <BellOff className="h-3.5 w-3.5" />
                            )}
                            OFF
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3.5 sm:px-5 sm:py-4">
            <h2 className="text-base font-semibold text-slate-900">Recent Bills</h2>
            <button
              type="button"
              onClick={() => onNavigate('bills')}
              className="text-xs font-semibold text-indigo-600 hover:underline"
            >
              View All →
            </button>
          </div>
          {data.recentBills.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No bills created yet. Click <strong>New Bill</strong> to make your first invoice!
            </div>
          ) : (
            <>
              {/* Mobile card list */}
              <div className="divide-y divide-slate-100 md:hidden">
                {data.recentBills.map((bill) => (
                  <div key={bill.id} className="flex items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-slate-900">{bill.invoice_no}</p>
                      <p className="truncate text-xs text-slate-600">{bill.customer_name}</p>
                      <p className="mt-0.5 text-[11px] text-slate-400">{formatDateTime(bill.created_at)}</p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <p className="text-sm font-bold text-slate-900 tabular-nums">
                        {formatMoney(bill.grand_total, currency)}
                      </p>
                      <StatusBadge
                        label={bill.payment_status}
                        tone={
                          bill.payment_status === 'paid'
                            ? 'emerald'
                            : bill.payment_status === 'cancelled'
                              ? 'rose'
                              : 'amber'
                        }
                      />
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop table */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-left text-[11px] uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Invoice</th>
                      <th className="px-3 py-3">Customer</th>
                      <th className="px-3 py-3 text-right">Total</th>
                      <th className="px-5 py-3 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.recentBills.map((bill) => (
                      <tr key={bill.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3">
                          <p className="font-semibold text-slate-900">{bill.invoice_no}</p>
                          <p className="text-xs text-slate-400">{formatDateTime(bill.created_at)}</p>
                        </td>
                        <td className="px-3 py-3 text-slate-700">{bill.customer_name}</td>
                        <td className="px-3 py-3 text-right font-semibold text-slate-900 whitespace-nowrap">
                          {formatMoney(bill.grand_total, currency)}
                        </td>
                        <td className="px-5 py-3 text-right whitespace-nowrap">
                          <StatusBadge
                            label={bill.payment_status}
                            tone={
                              bill.payment_status === 'paid'
                                ? 'emerald'
                                : bill.payment_status === 'cancelled'
                                  ? 'rose'
                                  : 'amber'
                            }
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
