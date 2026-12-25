export type PageKey =
  | 'dashboard'
  | 'billing'
  | 'bills'
  | 'products'
  | 'stock'
  | 'customers'
  | 'alerts'
  | 'settings';

export interface Category {
  id: number;
  name: string;
  product_count?: number;
  created_at?: string;
}

export interface Product {
  id: number;
  sku: string;
  barcode: string;
  hsn_code: string;
  name: string;
  description: string;
  category_id: number | null;
  category_name?: string | null;
  unit: string;
  purchase_price: number;
  selling_price: number;
  gst_rate: number;
  stock_qty: number;
  min_stock_qty: number;
  supplier_name: string;
  image_key: string;
  alert_muted: number;
  is_active: number;
  created_at: string;
  updated_at: string;
}

export interface Customer {
  id: number;
  name: string;
  phone: string;
  whatsapp: string;
  email: string;
  gstin: string;
  address: string;
  total_bills?: number;
  total_spent?: number;
  pending_due?: number;
  created_at: string;
}

export interface BillItem {
  id?: number;
  bill_id?: number;
  product_id: number | null;
  product_name: string;
  sku: string;
  hsn_code?: string;
  unit: string;
  qty: number;
  unit_price: number;
  discount_percent: number;
  gst_rate: number;
  tax_amount: number;
  line_total: number;
}

export interface Bill {
  id: number;
  invoice_no: string;
  customer_id: number | null;
  customer_name: string;
  customer_phone: string;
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
  subtotal: number;
  discount_amount: number;
  tax_amount: number;
  round_off: number;
  grand_total: number;
  payment_method: string;
  payment_status: 'paid' | 'pending' | 'partial' | 'cancelled';
  paid_amount: number;
  notes: string;
  invoice_r2_key: string;
  whatsapp_sent: number;
  item_count?: number;
  created_at: string;
}

export interface StockMovement {
  id: number;
  product_id: number;
  product_name: string;
  sku: string;
  hsn_code?: string;
  unit: string;
  type: 'IN' | 'OUT' | 'SALE' | 'RETURN' | 'ADJUST';
  qty_change: number;
  before_qty: number;
  after_qty: number;
  unit_cost: number;
  reference_type: string;
  reference_id: string;
  note: string;
  created_at: string;
}

export interface WhatsAppAlert {
  id: number;
  product_id: number | null;
  product_name: string;
  alert_type: 'low_stock' | 'out_of_stock' | 'summary' | 'bill' | 'test' | 'backup';
  recipient: string;
  message: string;
  status: 'sent' | 'failed' | 'queued' | 'skipped';
  error_message: string;
  created_at: string;
}

export interface WhatsAppStatus {
  configured?: boolean;
  serviceUrl?: string;
  reachable: boolean;
  connected: boolean;
  status: string;
  phone?: string | null;
  name?: string | null;
  qrDataUrl?: string | null;
  lastError?: string | null;
  error?: string;
}

export type SettingsMap = Record<string, string>;

export interface DashboardData {
  kpis: {
    todayRevenue: number;
    todayBills: number;
    monthRevenue: number;
    monthBills: number;
    totalProducts: number;
    lowStockCount: number;
    outOfStockCount: number;
    mutedLowStockCount: number;
    alertTotalCount: number;
    stockCostValue: number;
    stockRetailValue: number;
    pendingAmount: number;
    pendingCount: number;
  };
  alertLoop: {
    enabled: boolean;
    minutes: number;
  };
  whatsapp: {
    reachable: boolean;
    connected: boolean;
    status: string;
  };
  lowStockItems: Array<{
    id: number;
    sku: string;
    name: string;
    unit: string;
    stock_qty: number;
    min_stock_qty: number;
    supplier_name: string;
    alert_muted: number;
    category_name: string | null;
  }>;
  recentBills: Bill[];
  salesLast7Days: Array<{
    day: string;
    label: string;
    revenue: number;
    bills: number;
  }>;
  salesLast90Days?: Array<{
    day: string;
    label: string;
    revenue: number;
    bills: number;
  }>;
  recentAlerts: WhatsAppAlert[];
}
