import { useEffect, useMemo, useState } from 'react';
import {
  Search,
  Plus,
  Minus,
  Trash2,
  ShoppingCart,
  CheckCircle2,
  MessageCircle,
  Loader2,
  AlertTriangle,
  UserPlus,
  BookmarkPlus,
  X,
} from 'lucide-react';
import type { Bill, BillItem, Category, Customer, Product, SettingsMap } from '../types';
import { api, formatMoney } from '../api';
import { Modal } from '../components/Modal';
import { InvoicePreview } from '../components/InvoicePreview';

interface CartItem {
  product: Product;
  qty: number;
  unit_price: number;
  discount_percent: number;
}

interface BillingProps {
  settings: SettingsMap;
  notify: (type: 'success' | 'error' | 'info' | 'warning', message: string) => void;
  onDataChanged: () => void;
}

export function Billing({ settings, notify, onDataChanged }: BillingProps) {
  const currency = settings.currency_symbol || '₹';
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState('all');
  const [showAllCatalog, setShowAllCatalog] = useState(false);
  const [loading, setLoading] = useState(true);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [customerGstin, setCustomerGstin] = useState('');
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [billDiscount, setBillDiscount] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [paymentStatus, setPaymentStatus] = useState('paid');
  const [paidAmount, setPaidAmount] = useState('');
  const [notes, setNotes] = useState('');
  const [sendWhatsAppBill, setSendWhatsAppBill] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [invoiceModal, setInvoiceModal] = useState<{ bill: Bill; items: BillItem[] } | null>(null);
  const [custModalOpen, setCustModalOpen] = useState(false);
  const [savingCustomer, setSavingCustomer] = useState(false);
  const [newCust, setNewCust] = useState({
    name: '',
    phone: '',
    whatsapp: '',
    email: '',
    gstin: '',
    address: '',
  });

  const openAddCustomerModal = () => {
    setNewCust({
      name: customerName.trim(),
      phone: customerPhone.trim(),
      whatsapp: customerPhone.trim(),
      email: '',
      gstin: customerGstin.trim().toUpperCase(),
      address: customerAddress.trim(),
    });
    setCustModalOpen(true);
  };

  const handleSaveCustomerFromModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCust.name.trim()) {
      notify('warning', 'Customer name is required');
      return;
    }
    setSavingCustomer(true);
    try {
      const res = await api.createCustomer({
        name: newCust.name.trim(),
        phone: newCust.phone.trim(),
        whatsapp: newCust.whatsapp.trim() || newCust.phone.trim(),
        email: newCust.email.trim(),
        gstin: newCust.gstin.trim().toUpperCase(),
        address: newCust.address.trim(),
      });
      const c = res.customer;
      setCustomers((prev) => [...prev, c].sort((a, b) => a.name.localeCompare(b.name)));
      setSelectedCustomerId(String(c.id));
      setCustomerName(c.name);
      setCustomerPhone(c.whatsapp || c.phone || '');
      setCustomerAddress(c.address || '');
      setCustomerGstin(c.gstin || '');
      setCustModalOpen(false);
      notify('success', `Customer "${c.name}" saved & selected!`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save customer');
    } finally {
      setSavingCustomer(false);
    }
  };

  const handleQuickSaveTypedCustomer = async () => {
    if (!customerName.trim()) {
      notify('warning', 'Enter a customer name first');
      return;
    }
    setSavingCustomer(true);
    try {
      const res = await api.createCustomer({
        name: customerName.trim(),
        phone: customerPhone.trim(),
        whatsapp: customerPhone.trim(),
        gstin: customerGstin.trim().toUpperCase(),
        address: customerAddress.trim(),
      });
      const c = res.customer;
      setCustomers((prev) => [...prev, c].sort((a, b) => a.name.localeCompare(b.name)));
      setSelectedCustomerId(String(c.id));
      notify('success', `Customer "${c.name}" saved to Customers!`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save customer');
    } finally {
      setSavingCustomer(false);
    }
  };

  const loadData = async () => {
    setLoading(true);
    try {
      const [pRes, cRes, custRes] = await Promise.all([
        api.getProducts({ filter: 'active' }),
        api.getCategories(),
        api.getCustomers(),
      ]);
      setProducts(pRes.products);
      setCategories(cRes.categories);
      setCustomers(custRes.customers);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load billing catalog');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const shouldShowProducts =
    showAllCatalog || search.trim().length > 0 || categoryId !== 'all';

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryId !== 'all' && String(p.category_id) !== categoryId) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        (p.hsn_code || '').toLowerCase().includes(q) ||
        (p.supplier_name || '').toLowerCase().includes(q)
      );
    });
  }, [products, search, categoryId]);

  const addToCart = (product: Product) => {
    const allowNeg = settings.allow_negative_stock === 'true';
    setCart((prev) => {
      const existing = prev.find((i) => i.product.id === product.id);
      if (existing) {
        if (!allowNeg && existing.qty + 1 > product.stock_qty) {
          notify('warning', `Only ${product.stock_qty} ${product.unit} available for ${product.name}`);
          return prev;
        }
        return prev.map((i) =>
          i.product.id === product.id ? { ...i, qty: Number((i.qty + 1).toFixed(2)) } : i
        );
      }
      if (!allowNeg && product.stock_qty <= 0) {
        notify('warning', `"${product.name}" is out of stock!`);
        return prev;
      }
      return [...prev, { product, qty: 1, unit_price: product.selling_price, discount_percent: 0 }];
    });
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && search.trim()) {
      const q = search.trim().toLowerCase();
      const exact = products.find(
        (p) => p.barcode.toLowerCase() === q || p.sku.toLowerCase() === q
      );
      if (exact) {
        addToCart(exact);
        setSearch('');
      } else if (filteredProducts.length === 1) {
        addToCart(filteredProducts[0]);
        setSearch('');
      }
    }
  };

  const updateCartQty = (productId: number, qty: number) => {
    const allowNeg = settings.allow_negative_stock === 'true';
    setCart((prev) =>
      prev
        .map((i) => {
          if (i.product.id !== productId) return i;
          if (!allowNeg && qty > i.product.stock_qty) {
            notify('warning', `Max stock available: ${i.product.stock_qty} ${i.product.unit}`);
            return { ...i, qty: i.product.stock_qty };
          }
          return { ...i, qty };
        })
        .filter((i) => i.qty > 0)
    );
  };

  const updateCartField = (
    productId: number,
    field: 'unit_price' | 'discount_percent',
    val: number
  ) => {
    setCart((prev) =>
      prev.map((i) => (i.product.id === productId ? { ...i, [field]: Math.max(0, val) } : i))
    );
  };

  const removeFromCart = (productId: number) => {
    setCart((prev) => prev.filter((i) => i.product.id !== productId));
  };

  const totals = useMemo(() => {
    let subtotal = 0;
    let itemDiscount = 0;
    let tax = 0;
    for (const item of cart) {
      const gross = item.unit_price * item.qty;
      const disc = (gross * item.discount_percent) / 100;
      const taxable = gross - disc;
      const t = (taxable * item.product.gst_rate) / 100;
      subtotal += gross;
      itemDiscount += disc;
      tax += t;
    }
    const extraDisc = Math.max(0, Number(billDiscount) || 0);
    const rawGrand = Math.max(0, subtotal - itemDiscount - extraDisc + tax);
    const grand = Math.round(rawGrand);
    const roundOff = grand - rawGrand;
    return {
      subtotal,
      discount: itemDiscount + extraDisc,
      tax,
      roundOff,
      grand,
    };
  }, [cart, billDiscount]);

  const handleCustomerSelect = (idStr: string) => {
    setSelectedCustomerId(idStr);
    if (!idStr) {
      setCustomerName('');
      setCustomerPhone('');
      setCustomerAddress('');
      setCustomerGstin('');
      return;
    }
    const cust = customers.find((c) => String(c.id) === idStr);
    if (cust) {
      setCustomerName(cust.name);
      setCustomerPhone(cust.whatsapp || cust.phone);
      setCustomerAddress(cust.address || '');
      setCustomerGstin(cust.gstin || '');
    }
  };

  const handleCreateBill = async () => {
    if (cart.length === 0) {
      notify('warning', 'Add at least one product to create a bill');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.createBill({
        customer_id: selectedCustomerId ? Number(selectedCustomerId) : null,
        customer_name: customerName.trim() || 'Walk-in Customer',
        customer_phone: customerPhone.trim(),
        customer_address: customerAddress.trim(),
        customer_gstin: customerGstin.trim().toUpperCase(),
        vehicle_number: vehicleNumber.trim().toUpperCase(),
        place_of_supply: settings.shop_state || 'Gujarat',
        state_code: settings.shop_state_code || settings.shop_gstin?.slice(0, 2) || '24',
        items: cart.map((i) => ({
          product_id: i.product.id,
          qty: i.qty,
          unit_price: i.unit_price,
          discount_percent: i.discount_percent,
        })),
        bill_discount: Math.max(0, Number(billDiscount) || 0),
        payment_method: paymentMethod,
        payment_status: paymentStatus,
        paid_amount:
          paymentStatus === 'partial'
            ? Number(paidAmount) || 0
            : paymentStatus === 'pending'
              ? 0
              : totals.grand,
        notes: notes.trim(),
        send_whatsapp_bill: sendWhatsAppBill,
      });

      let msg = `Bill ${res.bill.invoice_no} saved!`;
      if (res.lowStockAlerts.triggered > 0) {
        if (res.lowStockAlerts.sent > 0) {
          notify(
            'warning',
            `${msg} Low-stock WhatsApp alert sent for ${res.lowStockAlerts.triggered} item(s).`
          );
        } else {
          notify(
            'warning',
            `${msg} ${res.lowStockAlerts.triggered} item(s) hit low stock (WhatsApp alert not delivered — check WhatsApp Alerts).`
          );
        }
      } else {
        notify('success', msg);
      }

      if (sendWhatsAppBill && customerPhone.trim() && res.customerBillWhatsApp) {
        if (res.customerBillWhatsApp.sent > 0) {
          notify('success', `Bill sent to customer ${customerPhone} on WhatsApp`);
        } else {
          notify('warning', `Could not send bill to customer WhatsApp (check connection)`);
        }
      }

      setInvoiceModal({ bill: res.bill, items: res.items });
      setCart([]);
      setBillDiscount('0');
      setNotes('');
      setPaidAmount('');
      setSelectedCustomerId('');
      setCustomerName('');
      setCustomerPhone('');
      setCustomerAddress('');
      setCustomerGstin('');
      setVehicleNumber('');
      loadData();
      onDataChanged();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to create bill');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-3.5 sm:space-y-4">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
          New Bill (POS)
        </h1>
        <p className="mt-0.5 text-xs sm:text-sm text-slate-500">
          Search or scan barcode to add items. Stock &amp; alerts update automatically.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:gap-5 xl:grid-cols-12">
        {/* Left: Product Selector */}
        <div className="space-y-3 xl:col-span-7">
          <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-3 sm:p-4 shadow-xs">
            <div className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={handleSearchKeyDown}
                  placeholder="Search part, SKU or HSN..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-9 text-sm text-slate-900 placeholder:text-slate-400 transition focus:border-indigo-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                    aria-label="Clear search"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {products.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowAllCatalog((v) => !v)}
                  className={`shrink-0 rounded-xl px-3 py-2.5 text-xs font-bold transition active:scale-95 ${
                    showAllCatalog && !search.trim() && categoryId === 'all'
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
                  }`}
                >
                  {showAllCatalog && !search.trim() && categoryId === 'all'
                    ? 'Hide'
                    : `All (${products.length})`}
                </button>
              )}
            </div>

            {categories.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                <button
                  type="button"
                  onClick={() => setCategoryId('all')}
                  className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition ${
                    categoryId === 'all'
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  All
                </button>
                {categories.map((c) => {
                  const active = categoryId === String(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setCategoryId(active ? 'all' : String(c.id))}
                      className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition ${
                        active
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {c.name}
                    </button>
                  );
                })}
              </div>
            )}

            {!shouldShowProducts && !loading && (
              <p className="px-0.5 text-[11px] text-slate-500 xl:hidden">
                Type a product name, SKU, or tap a category pill to add items.
              </p>
            )}
          </div>

          {loading ? (
            <div className="flex h-36 items-center justify-center rounded-2xl border border-slate-200 bg-white">
              <Loader2 className="h-6 w-6 animate-spin text-indigo-600" />
            </div>
          ) : !shouldShowProducts ? (
            <div className="hidden xl:flex items-center justify-between gap-4 rounded-2xl border border-dashed border-slate-300 bg-white px-5 py-5">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 ring-1 ring-indigo-100">
                  <Search className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">Ready to add parts</p>
                  <p className="text-xs text-slate-500">
                    Type name, SKU, barcode, or HSN/SAC above — or pick a category.
                  </p>
                </div>
              </div>
              {products.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowAllCatalog(true)}
                  className="shrink-0 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-700"
                >
                  Browse All ({products.length})
                </button>
              )}
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-xs sm:text-sm text-slate-500">
              No matching products found for &ldquo;{search || 'selected category'}&rdquo;.
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between px-1 text-xs text-slate-500">
                <span>
                  Showing <strong className="text-slate-900">{filteredProducts.length}</strong>{' '}
                  product(s)
                </span>
                {(search.trim() || categoryId !== 'all' || showAllCatalog) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearch('');
                      setCategoryId('all');
                      setShowAllCatalog(false);
                    }}
                    className="font-semibold text-indigo-600 hover:underline"
                  >
                    Clear
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:max-h-[68vh] xl:overflow-y-auto xl:pr-1">
              {filteredProducts.map((p) => {
                const inCart = cart.find((i) => i.product.id === p.id);
                const isLow = p.stock_qty <= p.min_stock_qty;
                const isOut = p.stock_qty <= 0;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => addToCart(p)}
                    className={`group flex flex-col rounded-2xl border bg-white p-3.5 text-left transition ${
                      inCart
                        ? 'border-indigo-500 ring-2 ring-indigo-100'
                        : 'border-slate-200 hover:border-indigo-300 hover:shadow-sm'
                    } ${isOut ? 'opacity-65' : ''}`}
                  >
                    <div className="flex items-start gap-3">
                      {p.image_key ? (
                        <img
                          src={`/api/files/${p.image_key}`}
                          alt={p.name}
                          className="h-12 w-12 shrink-0 rounded-xl object-cover ring-1 ring-slate-200"
                        />
                      ) : (
                        <img
                          src="/images/part-placeholder.svg"
                          alt={p.name}
                          className="h-12 w-12 shrink-0 rounded-xl object-cover ring-1 ring-slate-200"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-2 text-sm font-semibold leading-snug text-slate-900">
                          {p.name}
                        </p>
                        <p className="mt-0.5 truncate text-[11px] text-slate-400">{p.sku}</p>
                      </div>
                    </div>

                    <div className="mt-3 flex items-end justify-between gap-2 pt-2 border-t border-slate-100">
                      <div>
                        <p className="text-base font-bold text-slate-900">
                          {formatMoney(p.selling_price, currency)}
                        </p>
                        {p.gst_rate > 0 && (
                          <p className="text-[10px] text-slate-400">+{p.gst_rate}% GST</p>
                        )}
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          isOut
                            ? 'bg-rose-50 text-rose-700'
                            : isLow
                              ? 'bg-amber-50 text-amber-700'
                              : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {isLow && <AlertTriangle className="h-3 w-3" />}
                        {p.stock_qty} {p.unit}
                      </span>
                    </div>
                    {inCart && (
                      <div className="mt-2 rounded-lg bg-indigo-50 px-2 py-1 text-center text-[11px] font-bold text-indigo-700">
                        In Bill: {inCart.qty} {p.unit}
                      </div>
                    )}
                  </button>
                );
              })}
              </div>
            </div>
          )}
        </div>

        {/* Right: Current Bill Cart */}
        <div id="mobile-bill-section" className="scroll-mt-16 xl:col-span-5">
          <div className="sticky top-4 flex flex-col rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-900 px-5 py-3.5 text-white">
              <div className="flex items-center gap-2">
                <ShoppingCart className="h-4 w-4 text-indigo-400" />
                <h2 className="text-sm font-semibold">Current Bill ({cart.length} items)</h2>
              </div>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCart([])}
                  className="text-xs text-slate-300 hover:text-white"
                >
                  Clear
                </button>
              )}
            </div>

            {/* Customer Info */}
            <div className="space-y-2.5 border-b border-slate-100 bg-slate-50/70 p-4">
              <div className="flex items-center gap-2">
                <select
                  value={selectedCustomerId}
                  onChange={(e) => handleCustomerSelect(e.target.value)}
                  className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium focus:border-indigo-500 focus:outline-none"
                >
                  <option value="">Walk-in Customer (or select saved)</option>
                  {customers.map((c) => (
                    <option key={c.id} value={String(c.id)}>
                      {c.name} {c.phone ? `(${c.phone})` : ''}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={openAddCustomerModal}
                  title="Add new customer"
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-700"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Add
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => {
                    setCustomerName(e.target.value);
                    if (selectedCustomerId) setSelectedCustomerId('');
                  }}
                  placeholder="Customer name"
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                />
                <input
                  type="text"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="Phone / WhatsApp"
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={vehicleNumber}
                  onChange={(e) => setVehicleNumber(e.target.value.toUpperCase())}
                  placeholder="Vehicle No (e.g. GJ 15 XX 8837)"
                  className="rounded-lg border border-amber-300 bg-amber-50/50 px-3 py-1.5 text-xs font-mono font-bold uppercase focus:border-amber-500 focus:outline-none"
                />
                <input
                  type="text"
                  value={customerGstin}
                  onChange={(e) => setCustomerGstin(e.target.value.toUpperCase())}
                  placeholder="Customer GSTIN (optional)"
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-mono uppercase focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={customerAddress}
                  onChange={(e) => setCustomerAddress(e.target.value)}
                  placeholder="Customer address (optional, printed on Tax Invoice)"
                  className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                />
                {!selectedCustomerId && customerName.trim().length > 0 && (
                  <button
                    type="button"
                    disabled={savingCustomer}
                    onClick={handleQuickSaveTypedCustomer}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-[11px] font-bold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-50"
                  >
                    {savingCustomer ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <BookmarkPlus className="h-3.5 w-3.5" />
                    )}
                    Save
                  </button>
                )}
              </div>
            </div>

            {/* Cart Items */}
            <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 px-4">
              {cart.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  Click products on the left to add them to this bill.
                </div>
              ) : (
                cart.map((item) => {
                  const gross = item.unit_price * item.qty;
                  const disc = (gross * item.discount_percent) / 100;
                  const taxable = gross - disc;
                  const lineTotal = taxable + (taxable * item.product.gst_rate) / 100;
                  const willTriggerLow = item.product.stock_qty - item.qty <= item.product.min_stock_qty;

                  return (
                    <div key={item.product.id} className="py-3 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900">
                            {item.product.name}
                          </p>
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                            <span>Stock: {item.product.stock_qty}</span>
                            {item.product.gst_rate > 0 && <span>GST {item.product.gst_rate}%</span>}
                            {willTriggerLow && (
                              <span className="font-semibold text-amber-600">
                                Will trigger low-stock alert
                              </span>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeFromCart(item.product.id)}
                          className="text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50">
                          <button
                            type="button"
                            onClick={() => updateCartQty(item.product.id, Number((item.qty - 1).toFixed(2)))}
                            className="p-1.5 text-slate-600 hover:bg-slate-200 rounded-l-lg"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <input
                            type="number"
                            step="any"
                            min="0.01"
                            value={item.qty}
                            onChange={(e) => updateCartQty(item.product.id, Number(e.target.value) || 0)}
                            className="w-12 bg-transparent text-center text-xs font-semibold focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => updateCartQty(item.product.id, Number((item.qty + 1).toFixed(2)))}
                            className="p-1.5 text-slate-600 hover:bg-slate-200 rounded-r-lg"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <div className="flex items-center gap-1.5 text-xs">
                          <input
                            type="number"
                            step="any"
                            min="0"
                            value={item.unit_price}
                            onChange={(e) =>
                              updateCartField(item.product.id, 'unit_price', Number(e.target.value) || 0)
                            }
                            title="Unit price"
                            className="w-18 rounded-md border border-slate-200 px-2 py-1 text-right text-xs"
                          />
                          <input
                            type="number"
                            step="any"
                            min="0"
                            max="100"
                            value={item.discount_percent}
                            onChange={(e) =>
                              updateCartField(
                                item.product.id,
                                'discount_percent',
                                Math.min(100, Number(e.target.value) || 0)
                              )
                            }
                            title="Discount %"
                            placeholder="%"
                            className="w-12 rounded-md border border-slate-200 px-1.5 py-1 text-right text-xs"
                          />
                        </div>

                        <p className="w-20 text-right text-sm font-bold text-slate-900">
                          {formatMoney(lineTotal, currency)}
                        </p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Payment & Totals */}
            <div className="space-y-3 border-t border-slate-200 bg-slate-50/70 p-4">
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-[10px] font-semibold uppercase text-slate-500">Method</label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => {
                      setPaymentMethod(e.target.value);
                      if (e.target.value === 'credit') setPaymentStatus('pending');
                    }}
                    className="mt-0.5 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-medium"
                  >
                    <option value="cash">Cash</option>
                    <option value="upi">UPI</option>
                    <option value="card">Card</option>
                    <option value="bank">Bank</option>
                    <option value="credit">Credit</option>
                  </select>
                </div>
                <div>
                  <label className="text-[10px] font-semibold uppercase text-slate-500">Status</label>
                  <select
                    value={paymentStatus}
                    onChange={(e) => setPaymentStatus(e.target.value)}
                    className="mt-0.5 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-medium"
                  >
                    <option value="paid">Paid</option>
                    <option value="partial">Partial</option>
                    <option value="pending">Pending</option>
                  </select>
                </div>
                <div>
                  <label className="text-[10px] font-semibold uppercase text-slate-500">Extra Disc</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={billDiscount}
                    onChange={(e) => setBillDiscount(e.target.value)}
                    className="mt-0.5 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-right text-xs"
                  />
                </div>
              </div>

              {paymentStatus === 'partial' && (
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={paidAmount}
                  onChange={(e) => setPaidAmount(e.target.value)}
                  placeholder="Amount paid now"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs"
                />
              )}

              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional bill note..."
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs"
              />

              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={sendWhatsAppBill}
                  onChange={(e) => setSendWhatsAppBill(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                <MessageCircle className="h-3.5 w-3.5 text-emerald-600" />
                Send bill receipt to customer WhatsApp
              </label>

              <div className="space-y-1 border-t border-slate-200 pt-2.5 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal</span>
                  <span>{formatMoney(totals.subtotal, currency)}</span>
                </div>
                {totals.discount > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Discount</span>
                    <span>- {formatMoney(totals.discount, currency)}</span>
                  </div>
                )}
                <div className="flex justify-between text-slate-600">
                  <span>GST / Tax</span>
                  <span>{formatMoney(totals.tax, currency)}</span>
                </div>
                <div className="flex justify-between pt-1.5 text-lg font-bold text-slate-900">
                  <span>Grand Total</span>
                  <span>{formatMoney(totals.grand, currency)}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleCreateBill}
                disabled={submitting || cart.length === 0}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-50"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" />
                )}
                Complete Bill · {formatMoney(totals.grand, currency)}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile floating Jump-to-Bill bar */}
      {cart.length > 0 && (
        <div className="fixed inset-x-3 bottom-[4.5rem] z-20 xl:hidden no-print">
          <button
            type="button"
            onClick={() =>
              document.getElementById('mobile-bill-section')?.scrollIntoView({ behavior: 'smooth' })
            }
            className="flex w-full items-center justify-between rounded-2xl bg-indigo-600 px-4 py-3 text-sm font-bold text-white shadow-xl shadow-indigo-900/25 active:scale-[0.99]"
          >
            <span className="inline-flex items-center gap-2">
              <ShoppingCart className="h-4 w-4" />
              {cart.length} item{cart.length > 1 ? 's' : ''} in bill
            </span>
            <span>{formatMoney(totals.grand, currency)} · View Bill ↓</span>
          </button>
        </div>
      )}

      {/* Quick Add Customer Modal */}
      <Modal
        open={custModalOpen}
        onClose={() => setCustModalOpen(false)}
        title="Add New Customer"
        subtitle="Saves directly to your Customers list and selects them on this bill"
        size="md"
      >
        <form onSubmit={handleSaveCustomerFromModal} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="text-xs font-semibold text-slate-700">Customer Name *</label>
              <input
                type="text"
                required
                autoFocus
                value={newCust.name}
                onChange={(e) => setNewCust({ ...newCust, name: e.target.value })}
                placeholder="e.g. Trupal Enterprises"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">Phone</label>
              <input
                type="text"
                value={newCust.phone}
                onChange={(e) => setNewCust({ ...newCust, phone: e.target.value })}
                placeholder="e.g. 9925044645"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">WhatsApp Number</label>
              <input
                type="text"
                value={newCust.whatsapp}
                onChange={(e) => setNewCust({ ...newCust, whatsapp: e.target.value })}
                placeholder="Defaults to phone"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">Email</label>
              <input
                type="email"
                value={newCust.email}
                onChange={(e) => setNewCust({ ...newCust, email: e.target.value })}
                placeholder="Optional email"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">GSTIN</label>
              <input
                type="text"
                value={newCust.gstin}
                onChange={(e) => setNewCust({ ...newCust, gstin: e.target.value.toUpperCase() })}
                placeholder="e.g. 24AFBPN9816R1ZS"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-mono uppercase"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="text-xs font-semibold text-slate-700">Address</label>
              <textarea
                rows={2}
                value={newCust.address}
                onChange={(e) => setNewCust({ ...newCust, address: e.target.value })}
                placeholder="Shop / Street, City, State, Pincode"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCustModalOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingCustomer}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {savingCustomer && <Loader2 className="h-4 w-4 animate-spin" />}
              Save &amp; Select Customer
            </button>
          </div>
        </form>
      </Modal>

      {/* Created Invoice Modal */}
      <Modal
        open={Boolean(invoiceModal)}
        onClose={() => setInvoiceModal(null)}
        title={invoiceModal ? `Invoice ${invoiceModal.bill.invoice_no}` : 'Invoice'}
        subtitle="Review, print, or share this invoice on WhatsApp"
        size="lg"
      >
        {invoiceModal && (
          <InvoicePreview
            bill={invoiceModal.bill}
            items={invoiceModal.items}
            settings={settings}
            onSendWhatsApp={async (phone) => {
              const res = await api.sendBillWhatsApp(invoiceModal.bill.id, phone);
              if (res.result.sent > 0) {
                notify('success', `Invoice sent to ${phone} on WhatsApp`);
              } else {
                notify('warning', res.result.details[0]?.error || 'Failed to send on WhatsApp');
              }
            }}
          />
        )}
      </Modal>
    </div>
  );
}
