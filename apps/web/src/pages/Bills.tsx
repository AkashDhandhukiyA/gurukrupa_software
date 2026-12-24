import { useEffect, useState } from 'react';
import {
  Search,
  Eye,
  Ban,
  CheckCircle2,
  ExternalLink,
  MessageCircle,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import type { Bill, BillItem, SettingsMap } from '../types';
import { api, formatDateTime, formatMoney } from '../api';
import { StatusBadge } from '../components/StatusBadge';
import { Modal } from '../components/Modal';
import { InvoicePreview } from '../components/InvoicePreview';

interface BillsProps {
  settings: SettingsMap;
  notify: (type: 'success' | 'error' | 'info' | 'warning', message: string) => void;
  onDataChanged: () => void;
}

export function Bills({ settings, notify, onDataChanged }: BillsProps) {
  const currency = settings.currency_symbol || '₹';
  const [bills, setBills] = useState<Bill[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<{ bill: Bill; items: BillItem[] } | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.getBills({ search: search.trim(), status: statusFilter });
      setBills(res.bills);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load bills');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [search, statusFilter]);

  const openBill = async (id: number) => {
    try {
      const res = await api.getBill(id);
      setSelected(res);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to open invoice');
    }
  };

  const markPaid = async (bill: Bill) => {
    try {
      await api.updateBillPayment(bill.id, {
        paid_amount: bill.grand_total,
        payment_status: 'paid',
      });
      notify('success', `${bill.invoice_no} marked as Paid`);
      load();
      onDataChanged();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to update payment');
    }
  };

  const cancelBill = async (bill: Bill) => {
    if (!confirm(`Cancel ${bill.invoice_no} and return all sold quantities back to stock?`)) return;
    try {
      await api.cancelBill(bill.id);
      notify('success', `${bill.invoice_no} cancelled & stock restored`);
      load();
      onDataChanged();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to cancel bill');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Bills & Invoices</h1>
          <p className="text-sm text-slate-500">
            View, print, share on WhatsApp, mark paid, or cancel past invoices.
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search invoice no, vehicle no, customer name, or phone..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm focus:border-indigo-500 focus:bg-white focus:outline-none"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
        >
          <option value="all">All Status</option>
          <option value="paid">Paid</option>
          <option value="partial">Partial</option>
          <option value="pending">Pending</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        {loading && bills.length === 0 ? (
          <div className="flex h-48 items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-indigo-600" />
          </div>
        ) : bills.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">No invoices found.</div>
        ) : (
          <>
          {/* Mobile Card View */}
          <div className="divide-y divide-slate-100 md:hidden">
            {bills.map((bill) => (
              <div key={bill.id} className="p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="font-bold text-slate-900">{bill.invoice_no}</p>
                      {bill.whatsapp_sent === 1 && (
                        <MessageCircle className="h-3.5 w-3.5 text-emerald-600" />
                      )}
                    </div>
                    <p className="text-xs text-slate-500">
                      {bill.customer_name}
                      {bill.vehicle_number ? ` · 🚚 ${bill.vehicle_number}` : ''}
                    </p>
                    <p className="text-[11px] text-slate-400">{formatDateTime(bill.created_at)}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-base font-bold text-slate-900">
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
                <div className="flex items-center justify-between pt-1">
                  <span className="text-[11px] font-semibold uppercase text-slate-500">
                    {bill.payment_method} · Paid {formatMoney(bill.paid_amount, currency)}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openBill(bill.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      View
                    </button>
                    {(bill.payment_status === 'pending' || bill.payment_status === 'partial') && (
                      <button
                        type="button"
                        onClick={() => markPaid(bill)}
                        className="rounded-lg bg-emerald-50 p-1.5 text-emerald-700"
                        title="Mark Paid"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                      </button>
                    )}
                    {bill.payment_status !== 'cancelled' && (
                      <button
                        type="button"
                        onClick={() => cancelBill(bill)}
                        className="rounded-lg bg-rose-50 p-1.5 text-rose-600"
                        title="Cancel"
                      >
                        <Ban className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table View */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-[11px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3">Invoice</th>
                  <th className="px-3 py-3">Customer</th>
                  <th className="px-3 py-3">Method</th>
                  <th className="px-3 py-3 text-right">Total</th>
                  <th className="px-3 py-3 text-right">Paid</th>
                  <th className="px-3 py-3 text-center">Status</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {bills.map((bill) => (
                  <tr key={bill.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-2">
                        <p className="font-semibold text-slate-900">{bill.invoice_no}</p>
                        {bill.whatsapp_sent === 1 && (
                          <span title="Sent on WhatsApp" className="text-emerald-600">
                            <MessageCircle className="h-3.5 w-3.5" />
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-400">
                        {formatDateTime(bill.created_at)} · {bill.item_count ?? 0} item(s)
                      </p>
                    </td>
                    <td className="px-3 py-3">
                      <p className="font-medium text-slate-800">{bill.customer_name}</p>
                      <p className="text-xs text-slate-400">
                        {bill.customer_phone || ''}
                        {bill.vehicle_number ? `${bill.customer_phone ? ' · ' : ''}${bill.vehicle_number}` : ''}
                      </p>
                    </td>
                    <td className="px-3 py-3 uppercase text-xs font-semibold text-slate-600">
                      {bill.payment_method}
                    </td>
                    <td className="px-3 py-3 text-right font-bold text-slate-900 whitespace-nowrap">
                      {formatMoney(bill.grand_total, currency)}
                    </td>
                    <td className="px-3 py-3 text-right text-slate-600 whitespace-nowrap">
                      {formatMoney(bill.paid_amount, currency)}
                    </td>
                    <td className="px-3 py-3 text-center">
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
                    <td className="px-5 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openBill(bill.id)}
                          title="View / Print / WhatsApp"
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-indigo-50 hover:text-indigo-600"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        {bill.invoice_r2_key && (
                          <a
                            href={`/api/files/${bill.invoice_r2_key}`}
                            target="_blank"
                            rel="noreferrer"
                            title="Open Printable Copy"
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                          >
                            <ExternalLink className="h-4 w-4" />
                          </a>
                        )}
                        {(bill.payment_status === 'pending' || bill.payment_status === 'partial') && (
                          <button
                            type="button"
                            onClick={() => markPaid(bill)}
                            title="Mark as Paid"
                            className="rounded-lg p-1.5 text-emerald-600 hover:bg-emerald-50"
                          >
                            <CheckCircle2 className="h-4 w-4" />
                          </button>
                        )}
                        {bill.payment_status !== 'cancelled' && (
                          <button
                            type="button"
                            onClick={() => cancelBill(bill)}
                            title="Cancel & Restock"
                            className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50"
                          >
                            <Ban className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </div>

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `Invoice ${selected.bill.invoice_no}` : 'Invoice'}
        subtitle="Preview, print, or share on WhatsApp"
        size="lg"
      >
        {selected && (
          <InvoicePreview
            bill={selected.bill}
            items={selected.items}
            settings={settings}
            onSendWhatsApp={async (phone) => {
              const res = await api.sendBillWhatsApp(selected.bill.id, phone);
              if (res.result.sent > 0) {
                notify('success', `Invoice sent to ${phone} on WhatsApp`);
                load();
              } else {
                notify('warning', res.result.details[0]?.error || 'WhatsApp delivery failed');
              }
            }}
          />
        )}
      </Modal>
    </div>
  );
}
