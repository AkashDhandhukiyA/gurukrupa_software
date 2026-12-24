import { useEffect, useState } from 'react';
import { RefreshCw, Loader2, ArrowDownRight, ArrowUpRight } from 'lucide-react';
import type { StockMovement } from '../types';
import { api, formatDateTime } from '../api';
import { StatusBadge } from '../components/StatusBadge';

export function StockMovements({
  notify,
}: {
  notify: (type: 'success' | 'error' | 'info' | 'warning', message: string) => void;
}) {
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [typeFilter, setTypeFilter] = useState('all');
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.getStockMovements({ type: typeFilter });
      setMovements(res.movements);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load stock movements');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [typeFilter]);

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">Stock Movement History</h1>
          <p className="text-xs sm:text-sm text-slate-500">
            Complete audit trail of every stock IN, OUT, SALE, RETURN, and manual adjustment.
          </p>
        </div>
        <div className="flex w-full sm:w-auto items-center gap-2">
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="flex-1 sm:flex-none rounded-xl border border-slate-200 bg-white px-3 py-2.5 sm:py-2 text-sm"
          >
            <option value="all">All Types</option>
            <option value="SALE">Sales</option>
            <option value="IN">Stock IN</option>
            <option value="OUT">Stock OUT</option>
            <option value="RETURN">Returns / Cancel</option>
            <option value="ADJUST">Adjustments</option>
          </select>
          <button
            type="button"
            onClick={load}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        {loading && movements.length === 0 ? (
          <div className="flex h-48 items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-indigo-600" />
          </div>
        ) : movements.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">No stock movements recorded yet.</div>
        ) : (
          <>
            {/* Mobile card list */}
            <div className="divide-y divide-slate-100 md:hidden">
              {movements.map((m) => {
                const positive = m.qty_change > 0;
                return (
                  <div key={m.id} className="space-y-1.5 px-4 py-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-slate-900">{m.product_name}</p>
                        <p className="text-[11px] text-slate-400">{m.sku} · {formatDateTime(m.created_at)}</p>
                      </div>
                      <span
                        className={`inline-flex shrink-0 items-center gap-0.5 text-sm font-bold tabular-nums ${
                          positive ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                      >
                        {positive ? (
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        ) : (
                          <ArrowDownRight className="h-3.5 w-3.5" />
                        )}
                        {positive ? `+${m.qty_change}` : m.qty_change} {m.unit}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <StatusBadge
                        label={m.type}
                        tone={
                          m.type === 'IN' || m.type === 'RETURN'
                            ? 'emerald'
                            : m.type === 'SALE' || m.type === 'OUT'
                              ? 'amber'
                              : 'indigo'
                        }
                      />
                      <span className="text-slate-600">
                        {m.before_qty} → <strong className="text-slate-900">{m.after_qty}</strong> {m.unit}
                      </span>
                    </div>
                    {(m.reference_id || m.note) && (
                      <p className="text-xs text-slate-500">
                        {m.reference_id && (
                          <span className="mr-1.5 rounded bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-700">
                            {m.reference_id}
                          </span>
                        )}
                        {m.note}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Desktop table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-[11px] uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Date & Time</th>
                    <th className="px-3 py-3">Product</th>
                    <th className="px-3 py-3">Type</th>
                    <th className="px-3 py-3 text-right">Change</th>
                    <th className="px-3 py-3 text-right">Before → After</th>
                    <th className="px-5 py-3">Reference / Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {movements.map((m) => {
                    const positive = m.qty_change > 0;
                    return (
                      <tr key={m.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3 text-xs text-slate-500 whitespace-nowrap">
                          {formatDateTime(m.created_at)}
                        </td>
                        <td className="px-3 py-3">
                          <p className="font-semibold text-slate-900">{m.product_name}</p>
                          <p className="text-xs text-slate-400">{m.sku}</p>
                        </td>
                        <td className="px-3 py-3">
                          <StatusBadge
                            label={m.type}
                            tone={
                              m.type === 'IN' || m.type === 'RETURN'
                                ? 'emerald'
                                : m.type === 'SALE' || m.type === 'OUT'
                                  ? 'amber'
                                  : 'indigo'
                            }
                          />
                        </td>
                        <td className="px-3 py-3 text-right whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-0.5 font-bold ${
                              positive ? 'text-emerald-700' : 'text-rose-600'
                            }`}
                          >
                            {positive ? (
                              <ArrowUpRight className="h-3.5 w-3.5" />
                            ) : (
                              <ArrowDownRight className="h-3.5 w-3.5" />
                            )}
                            {positive ? `+${m.qty_change}` : m.qty_change} {m.unit}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-right text-xs text-slate-600 whitespace-nowrap">
                          {m.before_qty} → <strong className="text-slate-900">{m.after_qty}</strong> {m.unit}
                        </td>
                        <td className="px-5 py-3 text-xs text-slate-600">
                          {m.reference_id && (
                            <span className="mr-2 rounded bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-700">
                              {m.reference_id}
                            </span>
                          )}
                          {m.note}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
