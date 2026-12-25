import type {
  Bill,
  BillItem,
  Category,
  Customer,
  DashboardData,
  Product,
  SettingsMap,
  StockMovement,
  WhatsAppAlert,
  WhatsAppStatus,
} from './types';

let onUnauthorizedHandler: (() => void) | null = null;
export function setOnUnauthorized(handler: (() => void) | null) {
  onUnauthorizedHandler = handler;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (!(init.body instanceof FormData) && init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`/api${path}`, { ...init, headers, credentials: 'same-origin' });
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }

  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/auth/')) {
      onUnauthorizedHandler?.();
    }
    const errMsg =
      data && typeof data === 'object' && 'error' in data
        ? String((data as Record<string, unknown>).error)
        : `Request failed (${res.status})`;
    throw new Error(errMsg);
  }
  return data as T;
}

export function formatMoney(amount: number, symbol = '₹'): string {
  const num = Number.isFinite(Number(amount)) ? Number(amount) : 0;
  return `${symbol}${num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatDateTime(value: string): string {
  if (!value) return '-';
  const normalized = value.includes('T') ? value : value.replace(' ', 'T') + 'Z';
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const api = {
  // Auth
  me: () => request<{ authenticated: boolean; email: string }>('/auth/me'),
  login: (payload: { email: string; password: string; remember?: boolean }) =>
    request<{ ok: boolean; email: string; expiresAt: string }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  logout: () => request<{ ok: boolean }>('/auth/logout', { method: 'POST' }),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ ok: boolean }>('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),

  dashboard: () => request<DashboardData>('/dashboard'),

  // Categories
  getCategories: () => request<{ categories: Category[] }>('/categories'),
  createCategory: (name: string) =>
    request<Category>('/categories', { method: 'POST', body: JSON.stringify({ name }) }),
  deleteCategory: (id: number) => request<{ deleted: boolean }>(`/categories/${id}`, { method: 'DELETE' }),

  // Products
  getProducts: (params: { search?: string; categoryId?: string; filter?: string } = {}) => {
    const q = new URLSearchParams();
    if (params.search) q.set('search', params.search);
    if (params.categoryId) q.set('categoryId', params.categoryId);
    if (params.filter) q.set('filter', params.filter);
    const qs = q.toString();
    return request<{ products: Product[] }>(`/products${qs ? `?${qs}` : ''}`);
  },
  createProduct: (payload: Partial<Product>) =>
    request<{ product: Product; alertSummary?: { triggered: number; sent: number; failed: number } | null }>(
      '/products',
      { method: 'POST', body: JSON.stringify(payload) }
    ),
  updateProduct: (id: number, payload: Partial<Product>) =>
    request<{ product: Product; alertSummary?: { triggered: number; sent: number; failed: number } | null }>(
      `/products/${id}`,
      { method: 'PUT', body: JSON.stringify(payload) }
    ),
  deleteProduct: (id: number) => request<{ deleted: boolean }>(`/products/${id}`, { method: 'DELETE' }),
  toggleProductAlert: (id: number, muted: boolean) =>
    request<{ product: Product }>(`/products/${id}/alert-toggle`, {
      method: 'POST',
      body: JSON.stringify({ muted }),
    }),
  adjustStock: (
    id: number,
    payload: { type: 'IN' | 'OUT' | 'ADJUST' | 'RETURN'; qty: number; unit_cost?: number; note?: string }
  ) =>
    request<{ product: Product; alertSummary?: { triggered: number; sent: number; failed: number } | null }>(
      `/products/${id}/adjust`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),
  uploadProductImage: (id: number, file: File) => {
    const fd = new FormData();
    fd.append('image', file);
    return request<{ image_key: string; url: string }>(`/products/${id}/image`, {
      method: 'POST',
      body: fd,
    });
  },

  // Stock movements
  getStockMovements: (params: { productId?: number; type?: string } = {}) => {
    const q = new URLSearchParams();
    if (params.productId) q.set('productId', String(params.productId));
    if (params.type) q.set('type', params.type);
    const qs = q.toString();
    return request<{ movements: StockMovement[] }>(`/stock/movements${qs ? `?${qs}` : ''}`);
  },

  // Customers
  getCustomers: (search = '') =>
    request<{ customers: Customer[] }>(`/customers${search ? `?search=${encodeURIComponent(search)}` : ''}`),
  createCustomer: (payload: Partial<Customer>) =>
    request<{ customer: Customer }>('/customers', { method: 'POST', body: JSON.stringify(payload) }),
  updateCustomer: (id: number, payload: Partial<Customer>) =>
    request<{ customer: Customer }>(`/customers/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteCustomer: (id: number) => request<{ deleted: boolean }>(`/customers/${id}`, { method: 'DELETE' }),

  // Bills
  getBills: (params: { search?: string; status?: string } = {}) => {
    const q = new URLSearchParams();
    if (params.search) q.set('search', params.search);
    if (params.status) q.set('status', params.status);
    const qs = q.toString();
    return request<{ bills: Bill[] }>(`/bills${qs ? `?${qs}` : ''}`);
  },
  getBill: (id: number) => request<{ bill: Bill; items: BillItem[] }>(`/bills/${id}`),
  createBill: (payload: {
    customer_id?: number | null;
    customer_name?: string;
    customer_phone?: string;
    customer_address?: string;
    customer_gstin?: string;
    vehicle_number?: string;
    place_of_supply?: string;
    state_code?: string;
    items: Array<{ product_id: number; qty: number; unit_price?: number; discount_percent?: number }>;
    bill_discount?: number;
    payment_method: string;
    payment_status: string;
    paid_amount?: number;
    notes?: string;
    send_whatsapp_bill?: boolean;
  }) =>
    request<{
      bill: Bill;
      items: BillItem[];
      r2Saved: boolean;
      lowStockAlerts: { triggered: number; sent: number; failed: number; skipped: number };
      customerBillWhatsApp: { sent: number; failed: number; skipped: number } | null;
    }>('/bills', { method: 'POST', body: JSON.stringify(payload) }),
  updateBillPayment: (
    id: number,
    payload: { paid_amount?: number; payment_status?: string; payment_method?: string }
  ) => request<{ bill: Bill }>(`/bills/${id}/payment`, { method: 'PATCH', body: JSON.stringify(payload) }),
  cancelBill: (id: number) =>
    request<{ bill: Bill; restocked: boolean }>(`/bills/${id}/cancel`, { method: 'POST' }),
  sendBillWhatsApp: (id: number, phone?: string) =>
    request<{ result: { sent: number; failed: number; skipped: number; details: Array<{ error?: string }> } }>(
      `/bills/${id}/send-whatsapp`,
      { method: 'POST', body: JSON.stringify({ phone }) }
    ),

  // Alerts & WhatsApp (Baileys)
  getAlerts: () => request<{ alerts: WhatsAppAlert[] }>('/alerts'),
  getWhatsAppStatus: () => request<WhatsAppStatus>('/alerts/whatsapp/status'),
  saveWhatsAppConfig: (payload: { url: string; apiKey?: string }) =>
    request<{ ok: boolean; serviceUrl: string }>('/alerts/whatsapp/config', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  logoutWhatsApp: () => request<{ ok: boolean }>('/alerts/whatsapp/logout', { method: 'POST' }),
  sendTestAlert: (recipient?: string, message?: string) =>
    request<{ result: { sent: number; failed: number; skipped: number; details: Array<{ error?: string }> } }>(
      '/alerts/test',
      { method: 'POST', body: JSON.stringify({ recipient, message }) }
    ),
  sendLowStockSummary: () =>
    request<{
      count: number;
      message?: string;
      result: { sent: number; failed: number; skipped: number; details: Array<{ error?: string }> } | null;
    }>('/alerts/send-low-stock-summary', { method: 'POST' }),

  // Settings
  getSettings: () => request<{ settings: SettingsMap }>('/settings'),
  saveSettings: (settings: SettingsMap) =>
    request<{ settings: SettingsMap }>('/settings', { method: 'PUT', body: JSON.stringify(settings) }),
  clearAllData: () => request<{ cleared: boolean }>('/settings/clear-data', { method: 'POST' }),

  // Backup & Restore
  listBackups: () =>
    request<{ backups: Array<{ filename: string; size: number; uploaded: string }> }>('/backup/list'),
  saveBackup: () =>
    request<{
      saved: boolean;
      filename: string;
      size: number;
      counts: Record<string, number>;
      createdAt: string;
    }>('/backup/save', { method: 'POST' }),
  restoreBackupFromSaved: (filename: string) =>
    request<{ restored: boolean; counts: Record<string, number> }>('/backup/restore', {
      method: 'POST',
      body: JSON.stringify({ filename }),
    }),
  restoreBackupFromJson: (backup: unknown) =>
    request<{ restored: boolean; counts: Record<string, number> }>('/backup/restore', {
      method: 'POST',
      body: JSON.stringify({ backup }),
    }),
  deleteBackup: (filename: string) =>
    request<{ deleted: boolean }>(`/backup/${encodeURIComponent(filename)}`, { method: 'DELETE' }),
  sendBackupWhatsApp: (to?: string) =>
    request<{
      triggered: boolean;
      filename?: string;
      size?: number;
      counts?: Record<string, number>;
      attempted: number;
      sent: number;
      failed: number;
      details: Array<{ recipient: string; status: string; error?: string }>;
    }>('/backup/send-whatsapp', { method: 'POST', body: JSON.stringify({ to }) }),
};
