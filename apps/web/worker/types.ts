export interface Env {
  DB: D1Database;
  BUCKET?: R2Bucket;
  ASSETS: Fetcher;
  APP_NAME?: string;
  WHATSAPP_SERVICE_URL?: string;
  WHATSAPP_API_KEY?: string;
}

export interface ProductRow {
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

export interface BillItemRow {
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

export interface BillRow {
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
  payment_status: string;
  paid_amount: number;
  notes: string;
  invoice_r2_key: string;
  whatsapp_sent: number;
  created_at: string;
}

export type SettingsMap = Record<string, string>;
