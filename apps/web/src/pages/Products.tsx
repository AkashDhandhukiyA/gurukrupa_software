import { useEffect, useState } from 'react';
import {
  Plus,
  Minus,
  Search,
  Pencil,
  Trash2,
  ArrowUpDown,
  Upload,
  Loader2,
  FolderPlus,
  Bell,
  BellOff,
} from 'lucide-react';
import type { Category, Product } from '../types';
import { api, formatMoney } from '../api';
import { Modal } from '../components/Modal';
import { StockLevelBadge } from '../components/StatusBadge';
import { searchHsnSuggestions, type HsnSacFilter, type HsnSacSuggestion } from '../data/hsnCodes';

interface ProductsProps {
  currency: string;
  notify: (type: 'success' | 'error' | 'info' | 'warning', message: string) => void;
  onDataChanged: () => void;
}

const EMPTY_FORM = {
  sku: '',
  barcode: '',
  hsn_code: '',
  name: '',
  description: '',
  category_id: '',
  unit: 'pcs',
  purchase_price: '0',
  selling_price: '0',
  gst_rate: '0',
  stock_qty: '0',
  min_stock_qty: '5',
  supplier_name: '',
};

const UNITS = ['pcs', 'kg', 'g', 'ltr', 'ml', 'box', 'pack', 'dozen', 'meter', 'set'];

export function Products({ currency, notify, onDataChanged }: ProductsProps) {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState('all');
  const [stockFilter, setStockFilter] = useState('active');
  const [loading, setLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  const [adjustProduct, setAdjustProduct] = useState<Product | null>(null);
  const [adjustType, setAdjustType] = useState<'IN' | 'OUT' | 'ADJUST' | 'RETURN'>('IN');
  const [adjustQty, setAdjustQty] = useState('10');
  const [adjustNote, setAdjustNote] = useState('');
  const [adjustSaving, setAdjustSaving] = useState(false);

  const [catModalOpen, setCatModalOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [inlineCatOpen, setInlineCatOpen] = useState(false);
  const [inlineCatName, setInlineCatName] = useState('');
  const [inlineCatSaving, setInlineCatSaving] = useState(false);
  const [steppingId, setSteppingId] = useState<number | null>(null);
  const [hsnOpen, setHsnOpen] = useState(false);
  const [hsnFilter, setHsnFilter] = useState<HsnSacFilter>('ALL');

  const hsnQuery = form.hsn_code.trim() || form.name.trim();
  const hsnSuggestions = searchHsnSuggestions(hsnQuery, 12, hsnFilter);

  const applyHsnSuggestion = (item: HsnSacSuggestion) => {
    setForm((prev) => ({
      ...prev,
      hsn_code: item.code,
      gst_rate: String(item.gstRate),
    }));
    setHsnOpen(false);
    notify('info', `${item.kind} ${item.code} selected (GST auto-set to ${item.gstRate}%)`);
  };

  const handleInlineAddCategory = async () => {
    const trimmed = inlineCatName.trim();
    if (!trimmed) return;
    setInlineCatSaving(true);
    try {
      const created = await api.createCategory(trimmed);
      setCategories((prev) => [...prev, { id: created.id, name: created.name, product_count: 0 }].sort((a, b) => a.name.localeCompare(b.name)));
      setForm((prev) => ({ ...prev, category_id: String(created.id) }));
      setInlineCatName('');
      setInlineCatOpen(false);
      notify('success', `Category "${created.name}" created & selected!`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to create category');
    } finally {
      setInlineCatSaving(false);
    }
  };

  const quickStepQty = async (p: Product, delta: 1 | -1) => {
    if (delta === -1 && p.stock_qty <= 0) return;
    setSteppingId(p.id);
    try {
      const res = await api.adjustStock(p.id, {
        type: delta === 1 ? 'IN' : 'OUT',
        qty: 1,
        note: delta === 1 ? 'Quick +1 button' : 'Quick -1 button',
      });
      setProducts((prev) => prev.map((item) => (item.id === p.id ? res.product : item)));
      onDataChanged();
      if (res.alertSummary?.triggered) {
        notify(
          'warning',
          `"${p.name}" is now ${res.product.stock_qty} ${res.product.unit}. Low-stock alert ${
            res.alertSummary.sent > 0 ? 'sent on WhatsApp!' : 'logged.'
          }`
        );
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to update quantity');
    } finally {
      setSteppingId(null);
    }
  };

  const load = async () => {
    setLoading(true);
    try {
      const [pRes, cRes] = await Promise.all([
        api.getProducts({ search: search.trim(), categoryId, filter: stockFilter }),
        api.getCategories(),
      ]);
      setProducts(pRes.products);
      setCategories(cRes.categories);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load products');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [search, categoryId, stockFilter]);

  const openAdd = () => {
    setEditingProduct(null);
    setForm(EMPTY_FORM);
    setImageFile(null);
    setHsnOpen(false);
    setFormOpen(true);
  };

  const openEdit = (p: Product) => {
    setEditingProduct(p);
    setForm({
      sku: p.sku,
      barcode: p.barcode,
      hsn_code: p.hsn_code || '',
      name: p.name,
      description: p.description,
      category_id: p.category_id ? String(p.category_id) : '',
      unit: p.unit,
      purchase_price: String(p.purchase_price),
      selling_price: String(p.selling_price),
      gst_rate: String(p.gst_rate),
      stock_qty: String(p.stock_qty),
      min_stock_qty: String(p.min_stock_qty),
      supplier_name: p.supplier_name,
    });
    setImageFile(null);
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      notify('warning', 'Product name is required');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        sku: form.sku.trim(),
        barcode: form.barcode.trim(),
        hsn_code: form.hsn_code.trim(),
        name: form.name.trim(),
        description: form.description.trim(),
        category_id: form.category_id ? Number(form.category_id) : null,
        unit: form.unit,
        purchase_price: Number(form.purchase_price) || 0,
        selling_price: Number(form.selling_price) || 0,
        gst_rate: Number(form.gst_rate) || 0,
        stock_qty: Number(form.stock_qty) || 0,
        min_stock_qty: Number(form.min_stock_qty) || 0,
        supplier_name: form.supplier_name.trim(),
      };

      const res = editingProduct
        ? await api.updateProduct(editingProduct.id, payload)
        : await api.createProduct(payload);

      if (imageFile && res.product?.id) {
        await api.uploadProductImage(res.product.id, imageFile);
      }

      if (res.alertSummary?.triggered) {
        notify(
          'warning',
          `Product saved! Low-stock WhatsApp alert ${
            res.alertSummary.sent > 0 ? 'sent' : 'logged (check Baileys connection)'
          }.`
        );
      } else {
        notify('success', editingProduct ? 'Product updated' : 'Product added to stock');
      }

      setFormOpen(false);
      load();
      onDataChanged();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save product');
    } finally {
      setSaving(false);
    }
  };

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustProduct) return;
    setAdjustSaving(true);
    try {
      const res = await api.adjustStock(adjustProduct.id, {
        type: adjustType,
        qty: Number(adjustQty),
        note: adjustNote.trim(),
      });
      if (res.alertSummary?.triggered) {
        notify(
          'warning',
          `Stock updated (${res.product.stock_qty} ${res.product.unit}). Low-stock alert ${
            res.alertSummary.sent > 0 ? 'sent on WhatsApp!' : 'failed (check WhatsApp tab).'
          }`
        );
      } else {
        notify('success', `Stock updated to ${res.product.stock_qty} ${res.product.unit}`);
      }
      setAdjustProduct(null);
      setAdjustNote('');
      load();
      onDataChanged();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to adjust stock');
    } finally {
      setAdjustSaving(false);
    }
  };

  const handleDelete = async (p: Product) => {
    if (!confirm(`Delete "${p.name}" from active stock catalog?`)) return;
    try {
      await api.deleteProduct(p.id);
      notify('success', `"${p.name}" removed`);
      load();
      onDataChanged();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to delete product');
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    try {
      await api.createCategory(newCatName.trim());
      setNewCatName('');
      notify('success', 'Category added');
      load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to add category');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Products & Stock</h1>
          <p className="text-sm text-slate-500">
            Manage product names, SKUs, quantities, GST rates, low-stock thresholds, and photos.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setCatModalOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <FolderPlus className="h-4 w-4" />
            Categories{categories.length > 0 ? ` (${categories.length})` : ''}
          </button>
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            Add Product
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by product name, SKU, barcode, HSN/SAC code, supplier..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm focus:border-indigo-500 focus:bg-white focus:outline-none"
          />
        </div>
        <select
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
        >
          <option value="all">All Categories</option>
          {categories.map((c) => (
            <option key={c.id} value={String(c.id)}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          value={stockFilter}
          onChange={(e) => setStockFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
        >
          <option value="active">All Active</option>
          <option value="low">Low / Out of Stock</option>
          <option value="out">Out of Stock Only</option>
          <option value="muted">Alerts Turned OFF (Admin)</option>
        </select>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        {loading && products.length === 0 ? (
          <div className="flex h-48 items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-indigo-600" />
          </div>
        ) : products.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No products found. Click <strong>Add Product</strong> to add your first item!
          </div>
        ) : (
          <>
          {/* Mobile Card View */}
          <div className="divide-y divide-slate-100 md:hidden">
            {products.map((p) => (
              <div key={p.id} className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {p.image_key ? (
                      <img
                        src={`/api/files/${p.image_key}`}
                        alt={p.name}
                        className="h-11 w-11 shrink-0 rounded-xl object-cover ring-1 ring-slate-200"
                      />
                    ) : (
                      <img
                        src="/images/part-placeholder.svg"
                        alt={p.name}
                        className="h-11 w-11 shrink-0 rounded-xl object-cover ring-1 ring-slate-200"
                      />
                    )}
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-900">{p.name}</p>
                      <p className="truncate text-xs text-slate-400">
                        {p.sku}
                        {p.hsn_code ? ` · HSN ${p.hsn_code}` : ''}
                        {p.category_name ? ` · ${p.category_name}` : ''}
                      </p>
                    </div>
                  </div>
                  <StockLevelBadge qty={p.stock_qty} minQty={p.min_stock_qty} />
                </div>

                <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-2.5 text-center text-xs items-center">
                  <div>
                    <p className="text-[10px] uppercase text-slate-400">Sell</p>
                    <p className="font-bold text-slate-900">{formatMoney(p.selling_price, currency)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase text-slate-400 mb-0.5">Qty ({p.unit})</p>
                    <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white">
                      <button
                        type="button"
                        disabled={steppingId === p.id || p.stock_qty <= 0}
                        onClick={() => quickStepQty(p, -1)}
                        className="flex h-7 w-7 items-center justify-center rounded-l-lg text-slate-700 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-40"
                        title="Subtract 1"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="min-w-7 px-1 text-center font-bold text-slate-900">
                        {steppingId === p.id ? '…' : p.stock_qty}
                      </span>
                      <button
                        type="button"
                        disabled={steppingId === p.id}
                        onClick={() => quickStepQty(p, 1)}
                        className="flex h-7 w-7 items-center justify-center rounded-r-lg text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 disabled:opacity-40"
                        title="Add 1"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase text-slate-400">Alert Min</p>
                    <p className="font-semibold text-slate-600">{p.min_stock_qty} {p.unit}</p>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const nextMuted = !p.alert_muted;
                      try {
                        await api.toggleProductAlert(p.id, nextMuted);
                        notify(nextMuted ? 'info' : 'success', nextMuted ? `Alert OFF for "${p.name}"` : `Alert ON for "${p.name}"`);
                        load();
                        onDataChanged();
                      } catch (err) {
                        notify('error', err instanceof Error ? err.message : 'Failed to toggle alert');
                      }
                    }}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
                      p.alert_muted ? 'bg-slate-100 text-slate-500' : 'bg-amber-50 text-amber-700'
                    }`}
                  >
                    {p.alert_muted ? <BellOff className="h-3.5 w-3.5" /> : <Bell className="h-3.5 w-3.5" />}
                    {p.alert_muted ? 'Off' : 'Alert'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAdjustProduct(p);
                      setAdjustType('IN');
                      setAdjustQty('10');
                      setAdjustNote('');
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700"
                  >
                    <ArrowUpDown className="h-3.5 w-3.5" />
                    Stock
                  </button>
                  <button
                    type="button"
                    onClick={() => openEdit(p)}
                    className="rounded-lg bg-slate-100 p-1.5 text-slate-700"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(p)}
                    className="rounded-lg bg-rose-50 p-1.5 text-rose-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table View */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-[11px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3">Product</th>
                  <th className="px-3 py-3">Category</th>
                  <th className="px-3 py-3 text-right">Buy / Sell</th>
                  <th className="px-3 py-3 text-right">GST</th>
                  <th className="px-3 py-3 text-right">Qty</th>
                  <th className="px-3 py-3 text-right">Alert Min</th>
                  <th className="px-3 py-3 text-center">Status</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {products.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3">
                        {p.image_key ? (
                          <img
                            src={`/api/files/${p.image_key}`}
                            alt={p.name}
                            className="h-10 w-10 shrink-0 rounded-xl object-cover ring-1 ring-slate-200"
                          />
                        ) : (
                          <img
                            src="/images/part-placeholder.svg"
                            alt={p.name}
                            className="h-10 w-10 shrink-0 rounded-xl object-cover ring-1 ring-slate-200"
                          />
                        )}
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900">{p.name}</p>
                          <p className="text-xs text-slate-400">
                            {p.sku}
                            {p.hsn_code ? ` · HSN ${p.hsn_code}` : ''}
                            {p.supplier_name ? ` · ${p.supplier_name}` : ''}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-slate-600">{p.category_name || '-'}</td>
                    <td className="px-3 py-3 text-right whitespace-nowrap">
                      <p className="font-semibold text-slate-900">
                        {formatMoney(p.selling_price, currency)}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        Cost: {formatMoney(p.purchase_price, currency)}
                      </p>
                    </td>
                    <td className="px-3 py-3 text-right text-slate-600">{p.gst_rate}%</td>
                    <td className="px-3 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50">
                          <button
                            type="button"
                            disabled={steppingId === p.id || p.stock_qty <= 0}
                            onClick={() => quickStepQty(p, -1)}
                            title="Decrease qty by 1"
                            className="flex h-7 w-7 items-center justify-center rounded-l-lg text-slate-700 transition hover:bg-rose-50 hover:text-rose-700 disabled:opacity-40"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="min-w-8 px-1.5 text-center text-sm font-bold text-slate-900">
                            {steppingId === p.id ? '…' : p.stock_qty}
                          </span>
                          <button
                            type="button"
                            disabled={steppingId === p.id}
                            onClick={() => quickStepQty(p, 1)}
                            title="Increase qty by 1"
                            className="flex h-7 w-7 items-center justify-center rounded-r-lg text-slate-700 transition hover:bg-indigo-50 hover:text-indigo-700 disabled:opacity-40"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <span className="text-xs text-slate-500">{p.unit}</span>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right text-slate-500 whitespace-nowrap">
                      {p.min_stock_qty} {p.unit}
                    </td>
                    <td className="px-3 py-3 text-center whitespace-nowrap">
                      <StockLevelBadge qty={p.stock_qty} minQty={p.min_stock_qty} />
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={async () => {
                            const nextMuted = !p.alert_muted;
                            try {
                              await api.toggleProductAlert(p.id, nextMuted);
                              notify(
                                nextMuted ? 'info' : 'success',
                                nextMuted
                                  ? `Alert turned OFF for "${p.name}"`
                                  : `Alert turned ON for "${p.name}"`
                              );
                              load();
                              onDataChanged();
                            } catch (err) {
                              notify('error', err instanceof Error ? err.message : 'Failed to toggle alert');
                            }
                          }}
                          title={
                            p.alert_muted
                              ? 'Alert is OFF — click to turn ON again'
                              : 'Alert is ON — click to turn OFF (hide from dashboard & 5-min loop)'
                          }
                          className={`rounded-lg p-1.5 transition ${
                            p.alert_muted
                              ? 'bg-slate-100 text-slate-400 hover:bg-emerald-50 hover:text-emerald-600'
                              : 'text-amber-600 hover:bg-amber-50'
                          }`}
                        >
                          {p.alert_muted ? (
                            <BellOff className="h-4 w-4" />
                          ) : (
                            <Bell className="h-4 w-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAdjustProduct(p);
                            setAdjustType('IN');
                            setAdjustQty('10');
                            setAdjustNote('');
                          }}
                          title="Adjust Stock (IN / OUT)"
                          className="rounded-lg p-1.5 text-indigo-600 hover:bg-indigo-50"
                        >
                          <ArrowUpDown className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(p)}
                          title="Edit Product"
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(p)}
                          title="Delete Product"
                          className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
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

      {/* Add/Edit Product Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingProduct ? `Edit Product — ${editingProduct.name}` : 'Add New Product'}
        subtitle="When stock qty drops at or below Alert Min Level, WhatsApp alerts trigger automatically."
        size="lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="text-xs font-semibold text-slate-700">Product Name *</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Brake Shoe Set (Tata 1613)"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div className="relative sm:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-700">
                  HSN / SAC Code (Goods &amp; Services GST)
                </label>
                <div className="flex items-center gap-2">
                  <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[10px] font-bold">
                    {(['ALL', 'HSN', 'SAC'] as const).map((tab) => (
                      <button
                        key={tab}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          setHsnFilter(tab);
                          setHsnOpen(true);
                        }}
                        className={`rounded px-2 py-0.5 transition ${
                          hsnFilter === tab
                            ? tab === 'SAC'
                              ? 'bg-amber-600 text-white'
                              : 'bg-indigo-600 text-white'
                            : 'text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {tab === 'ALL' ? 'All' : tab === 'HSN' ? 'HSN (Parts)' : 'SAC (Service)'}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setHsnOpen((v) => !v)}
                    className="text-[11px] font-bold text-indigo-600 hover:underline"
                  >
                    {hsnOpen ? 'Hide' : 'Browse'}
                  </button>
                </div>
              </div>
              <input
                type="text"
                value={form.hsn_code}
                onFocus={() => setHsnOpen(true)}
                onBlur={() => setTimeout(() => setHsnOpen(false), 180)}
                onChange={(e) => {
                  setForm({ ...form, hsn_code: e.target.value });
                  setHsnOpen(true);
                }}
                placeholder="Type HSN/SAC (e.g. 87083000, 998714) or keyword (brake, oil, repair, labour, fitting...)"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-mono focus:border-indigo-500 focus:outline-none"
              />
              {hsnOpen && (
                <div className="absolute left-0 right-0 z-30 mt-1 max-h-64 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl">
                  <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    <span>
                      {hsnQuery
                        ? `${hsnFilter} suggestions for "${hsnQuery}"`
                        : hsnFilter === 'SAC'
                          ? 'Common Workshop & Service SAC Codes'
                          : 'Common Truck Spare Parts HSN & SAC'}
                    </span>
                    <span>Tap to auto-fill</span>
                  </div>
                  {hsnSuggestions.length === 0 ? (
                    <p className="p-3 text-xs text-slate-400">
                      No preset match — try switching between All / HSN / SAC or keep your custom code.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {hsnSuggestions.map((item) => (
                        <button
                          key={`${item.kind}-${item.code}`}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            applyHsnSuggestion(item);
                          }}
                          className="flex w-full items-start justify-between gap-3 px-3 py-2.5 text-left transition hover:bg-indigo-50"
                        >
                          <div className="min-w-0">
                            <p className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`rounded px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider ${
                                  item.kind === 'SAC'
                                    ? 'bg-amber-100 text-amber-800 ring-1 ring-amber-300'
                                    : 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200'
                                }`}
                              >
                                {item.kind}
                              </span>
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs font-bold text-slate-900 ring-1 ring-slate-200">
                                {item.code}
                              </span>
                              <span className="text-[11px] font-semibold text-slate-500">
                                {item.category}
                              </span>
                            </p>
                            <p className="mt-0.5 text-xs text-slate-700">{item.title}</p>
                          </div>
                          <span className="shrink-0 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800 ring-1 ring-amber-200">
                            {item.gstRate}% GST
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                  <p className="border-t border-slate-100 bg-slate-50 px-3 py-1.5 text-[10px] text-slate-400">
                    HSN = Spare Parts / Goods · SAC = Labour / Repair / Transport Services. Verify exact code for GSTR-1.
                  </p>
                </div>
              )}
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700">SKU (auto if empty)</label>
              <input
                type="text"
                value={form.sku}
                onChange={(e) => setForm({ ...form, sku: e.target.value })}
                placeholder="e.g. GK-1011"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700">Barcode</label>
              <input
                type="text"
                value={form.barcode}
                onChange={(e) => setForm({ ...form, barcode: e.target.value })}
                placeholder="Optional scanner barcode"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700">Category</label>
                <button
                  type="button"
                  onClick={() => {
                    setInlineCatOpen((v) => !v);
                    setInlineCatName('');
                  }}
                  className="text-[11px] font-bold text-indigo-600 hover:underline"
                >
                  {inlineCatOpen ? 'Cancel' : '+ Create New'}
                </button>
              </div>
              {inlineCatOpen ? (
                <div className="mt-1 flex gap-1.5">
                  <input
                    type="text"
                    value={inlineCatName}
                    onChange={(e) => setInlineCatName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleInlineAddCategory();
                      }
                    }}
                    placeholder="Type new category name..."
                    autoFocus
                    className="min-w-0 flex-1 rounded-xl border border-indigo-400 bg-indigo-50/40 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={inlineCatSaving || !inlineCatName.trim()}
                    onClick={handleInlineAddCategory}
                    className="rounded-xl bg-indigo-600 px-3 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                  >
                    {inlineCatSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Add'}
                  </button>
                </div>
              ) : (
                <select
                  value={form.category_id}
                  onChange={(e) => setForm({ ...form, category_id: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                >
                  <option value="">Uncategorized</option>
                  {categories.map((c) => (
                    <option key={c.id} value={String(c.id)}>
                      {c.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700">Unit</label>
              <select
                value={form.unit}
                onChange={(e) => setForm({ ...form, unit: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              >
                {UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700">Purchase Price ({currency})</label>
              <input
                type="number"
                step="any"
                min="0"
                value={form.purchase_price}
                onChange={(e) => setForm({ ...form, purchase_price: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700">Selling Price ({currency}) *</label>
              <input
                type="number"
                step="any"
                min="0"
                required
                value={form.selling_price}
                onChange={(e) => setForm({ ...form, selling_price: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700">GST Rate (%)</label>
              <input
                type="number"
                step="any"
                min="0"
                max="100"
                value={form.gst_rate}
                onChange={(e) => setForm({ ...form, gst_rate: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700">Supplier Name</label>
              <input
                type="text"
                value={form.supplier_name}
                onChange={(e) => setForm({ ...form, supplier_name: e.target.value })}
                placeholder="e.g. Shree Traders"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700">Current Stock Qty</label>
              <input
                type="number"
                step="any"
                value={form.stock_qty}
                onChange={(e) => setForm({ ...form, stock_qty: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-amber-700">
                Low-Stock Alert Min Qty (WhatsApp)
              </label>
              <input
                type="number"
                step="any"
                min="0"
                value={form.min_stock_qty}
                onChange={(e) => setForm({ ...form, min_stock_qty: e.target.value })}
                className="mt-1 w-full rounded-xl border border-amber-300 bg-amber-50/40 px-3 py-2 text-sm font-semibold focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="text-xs font-semibold text-slate-700">
                Product Image
              </label>
              <label className="mt-1 flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-3 text-sm text-slate-600 hover:border-indigo-400">
                <Upload className="h-4 w-4 text-indigo-600" />
                <span className="truncate">
                  {imageFile
                    ? imageFile.name
                    : editingProduct?.image_key
                      ? 'Choose a new image to replace current photo'
                      : 'Click to upload JPEG, PNG, or WebP (max 5 MB)'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => setImageFile(e.target.files?.[0] || null)}
                />
              </label>
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {editingProduct ? 'Save Changes' : 'Create Product'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Adjust Stock Modal */}
      <Modal
        open={Boolean(adjustProduct)}
        onClose={() => setAdjustProduct(null)}
        title={adjustProduct ? `Adjust Stock — ${adjustProduct.name}` : 'Adjust Stock'}
        subtitle={
          adjustProduct
            ? `Current Qty: ${adjustProduct.stock_qty} ${adjustProduct.unit} · Alert Min: ${adjustProduct.min_stock_qty} ${adjustProduct.unit}`
            : ''
        }
        size="sm"
      >
        <form onSubmit={handleAdjust} className="space-y-4">
          <div>
            <label className="text-xs font-semibold text-slate-700">Movement Type</label>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              {(['IN', 'OUT', 'RETURN', 'ADJUST'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setAdjustType(t)}
                  className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                    adjustType === t
                      ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {t === 'IN'
                    ? 'Stock IN (Add)'
                    : t === 'OUT'
                      ? 'Stock OUT (Remove)'
                      : t === 'RETURN'
                        ? 'Return (Add)'
                        : 'Set Exact Qty'}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-700">
              {adjustType === 'ADJUST' ? 'New Exact Quantity' : 'Quantity'}
            </label>
            <input
              type="number"
              step="any"
              required
              min={adjustType === 'ADJUST' ? 0 : 0.01}
              value={adjustQty}
              onChange={(e) => setAdjustQty(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-700">Note</label>
            <input
              type="text"
              value={adjustNote}
              onChange={(e) => setAdjustNote(e.target.value)}
              placeholder="e.g. Purchase bill #42 or damaged item"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAdjustProduct(null)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={adjustSaving}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              {adjustSaving && <Loader2 className="h-4 w-4 animate-spin" />}
              Update Stock
            </button>
          </div>
        </form>
      </Modal>

      {/* Categories Modal */}
      <Modal
        open={catModalOpen}
        onClose={() => setCatModalOpen(false)}
        title="Manage Categories"
        size="sm"
      >
        <div className="space-y-4">
          <form onSubmit={handleAddCategory} className="flex gap-2">
            <input
              type="text"
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              placeholder="New category name"
              className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              Add
            </button>
          </form>

          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {categories.length === 0 ? (
              <p className="p-5 text-center text-xs text-slate-400">
                No categories yet. Type a category name above and click <strong>Add</strong>!
              </p>
            ) : (
              categories.map((c) => (
                <div key={c.id} className="flex items-center justify-between px-3.5 py-2.5 text-sm">
                  <div>
                    <span className="font-medium text-slate-800">{c.name}</span>
                    <span className="ml-2 text-xs text-slate-400">({c.product_count ?? 0})</span>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await api.deleteCategory(c.id);
                      load();
                    }}
                    className="text-slate-400 hover:text-rose-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </Modal>
    </div>
  );
}
