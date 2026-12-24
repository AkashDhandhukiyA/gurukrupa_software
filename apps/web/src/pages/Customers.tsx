import { useEffect, useState } from 'react';
import { Plus, Search, Pencil, Trash2, Loader2, MessageCircle } from 'lucide-react';
import type { Customer } from '../types';
import { api, formatMoney } from '../api';
import { Modal } from '../components/Modal';

const EMPTY = { name: '', phone: '', whatsapp: '', email: '', gstin: '', address: '' };

export function Customers({
  currency,
  notify,
}: {
  currency: string;
  notify: (type: 'success' | 'error' | 'info' | 'warning', message: string) => void;
}) {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.getCustomers(search.trim());
      setCustomers(res.customers);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load customers');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [search]);

  const openAdd = () => {
    setEditing(null);
    setForm(EMPTY);
    setModalOpen(true);
  };

  const openEdit = (c: Customer) => {
    setEditing(c);
    setForm({
      name: c.name,
      phone: c.phone,
      whatsapp: c.whatsapp,
      email: c.email,
      gstin: c.gstin,
      address: c.address,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    setSaving(true);
    try {
      if (editing) {
        await api.updateCustomer(editing.id, form);
        notify('success', 'Customer updated');
      } else {
        await api.createCustomer(form);
        notify('success', 'Customer added');
      }
      setModalOpen(false);
      load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save customer');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (c: Customer) => {
    if (!confirm(`Delete customer "${c.name}"?`)) return;
    try {
      await api.deleteCustomer(c.id);
      notify('success', 'Customer deleted');
      load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to delete customer');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Customers</h1>
          <p className="text-sm text-slate-500">
            Save customer WhatsApp numbers, GSTIN, and track total spend and pending credit.
          </p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" />
          Add Customer
        </button>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, phone, WhatsApp, or GSTIN..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm focus:border-indigo-500 focus:bg-white focus:outline-none"
          />
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        {loading && customers.length === 0 ? (
          <div className="flex h-48 items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-indigo-600" />
          </div>
        ) : customers.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">No customers found.</div>
        ) : (
          <>
          {/* Mobile Card View */}
          <div className="divide-y divide-slate-100 md:hidden">
            {customers.map((c) => (
              <div key={c.id} className="p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900">{c.name}</p>
                    <p className="text-xs text-slate-500">{c.phone || 'No phone'}</p>
                    {c.whatsapp && (
                      <p className="inline-flex items-center gap-1 text-xs text-emerald-700">
                        <MessageCircle className="h-3 w-3" /> {c.whatsapp}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEdit(c)}
                      className="rounded-lg bg-slate-100 p-1.5 text-slate-700"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(c)}
                      className="rounded-lg bg-rose-50 p-1.5 text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-2 text-center text-xs">
                  <div>
                    <p className="text-[10px] uppercase text-slate-400">Bills</p>
                    <p className="font-bold text-slate-900">{c.total_bills ?? 0}</p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase text-slate-400">Spent</p>
                    <p className="font-bold text-slate-900">{formatMoney(c.total_spent ?? 0, currency)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase text-slate-400">Due</p>
                    <p className={`font-bold ${(c.pending_due ?? 0) > 0 ? 'text-rose-600' : 'text-slate-400'}`}>
                      {formatMoney(c.pending_due ?? 0, currency)}
                    </p>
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
                  <th className="px-5 py-3">Customer</th>
                  <th className="px-3 py-3">Phone / WhatsApp</th>
                  <th className="px-3 py-3">GSTIN</th>
                  <th className="px-3 py-3 text-right">Bills</th>
                  <th className="px-3 py-3 text-right">Total Spent</th>
                  <th className="px-3 py-3 text-right">Pending Due</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {customers.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3">
                      <p className="font-semibold text-slate-900">{c.name}</p>
                      {c.address && <p className="text-xs text-slate-400 truncate max-w-xs">{c.address}</p>}
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-700">
                      <p>{c.phone || '-'}</p>
                      {c.whatsapp && (
                        <p className="inline-flex items-center gap-1 text-emerald-700">
                          <MessageCircle className="h-3 w-3" /> {c.whatsapp}
                        </p>
                      )}
                    </td>
                    <td className="px-3 py-3 text-xs font-mono text-slate-600">{c.gstin || '-'}</td>
                    <td className="px-3 py-3 text-right text-slate-700">{c.total_bills ?? 0}</td>
                    <td className="px-3 py-3 text-right font-semibold text-slate-900 whitespace-nowrap">
                      {formatMoney(c.total_spent ?? 0, currency)}
                    </td>
                    <td className="px-3 py-3 text-right whitespace-nowrap">
                      <span
                        className={`font-semibold ${
                          (c.pending_due ?? 0) > 0 ? 'text-rose-600' : 'text-slate-400'
                        }`}
                      >
                        {formatMoney(c.pending_due ?? 0, currency)}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEdit(c)}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(c)}
                        className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50"
                      >
                        <Trash2 className="h-4 w-4" />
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

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Customer' : 'Add Customer'}
        size="md"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="text-xs font-semibold text-slate-700">Customer Name *</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">Phone</label>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">WhatsApp Number</label>
              <input
                type="text"
                value={form.whatsapp}
                onChange={(e) => setForm({ ...form, whatsapp: e.target.value })}
                placeholder="Defaults to phone"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">Email</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">GSTIN</label>
              <input
                type="text"
                value={form.gstin}
                onChange={(e) => setForm({ ...form, gstin: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="text-xs font-semibold text-slate-700">Address</label>
              <textarea
                rows={2}
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Save Customer
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
