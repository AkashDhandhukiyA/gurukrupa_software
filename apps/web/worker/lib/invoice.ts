import type { BillItemRow, BillRow, SettingsMap } from '../types';
import { escapeHtml, formatCurrency, round2 } from './utils';

const ONES = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
  'Seventeen', 'Eighteen', 'Nineteen',
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function twoDigits(n: number): string {
  if (n < 20) return ONES[n] || '';
  const t = Math.floor(n / 10);
  const o = n % 10;
  return `${TENS[t]}${o ? ' ' + ONES[o] : ''}`.trim();
}

function threeDigits(n: number): string {
  const h = Math.floor(n / 100);
  const rem = n % 100;
  if (h && rem) return `${ONES[h]} Hundred and ${twoDigits(rem)}`;
  if (h) return `${ONES[h]} Hundred`;
  return twoDigits(rem);
}

function intToIndianWords(num: number): string {
  const n = Math.floor(Math.abs(num));
  if (n === 0) return 'Zero';
  const crore = Math.floor(n / 10000000);
  const lakh = Math.floor((n % 10000000) / 100000);
  const thousand = Math.floor((n % 100000) / 1000);
  const rest = n % 1000;
  const parts: string[] = [];
  if (crore) parts.push(`${intToIndianWords(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (rest) parts.push(threeDigits(rest));
  return parts.join(' ').trim();
}

export function amountInWordsINR(amount: number): string {
  const safe = Number.isFinite(Number(amount)) ? Math.max(0, Number(amount)) : 0;
  const totalPaise = Math.round(safe * 100);
  const rupees = Math.floor(totalPaise / 100);
  const paise = totalPaise % 100;
  const rWords = intToIndianWords(rupees);
  return paise > 0
    ? `Rupees ${rWords} and ${twoDigits(paise)} Paisa Only`
    : `Rupees ${rWords} Only`;
}

function derivePan(gstin?: string | null): string {
  const clean = (gstin || '').trim().toUpperCase();
  return clean.length === 15 ? clean.slice(2, 12) : '';
}

function fmtDate(val: string): string {
  if (!val) return '-';
  const d = new Date(val.includes('T') ? val : val.replace(' ', 'T') + 'Z');
  if (Number.isNaN(d.getTime())) return val;
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export async function generateInvoiceNumber(db: D1Database, prefix = 'GK'): Promise<string> {
  const cleanPrefix = (prefix || 'GK').replace(/[^A-Za-z0-9-]/g, '').toUpperCase() || 'GK';
  const year = new Date().getFullYear();
  const pattern = `${cleanPrefix}-${year}-%`;
  const row = await db
    .prepare(`SELECT invoice_no FROM bills WHERE invoice_no LIKE ? ORDER BY id DESC LIMIT 1`)
    .bind(pattern)
    .first<{ invoice_no: string }>();

  let nextSeq = 1;
  if (row?.invoice_no) {
    const parts = row.invoice_no.split('-');
    const lastNum = Number.parseInt(parts[parts.length - 1] ?? '0', 10);
    if (Number.isFinite(lastNum) && lastNum > 0) {
      nextSeq = lastNum + 1;
    }
  }
  return `${cleanPrefix}-${year}-${String(nextSeq).padStart(4, '0')}`;
}

export function renderInvoiceHtml(
  bill: BillRow,
  items: BillItemRow[],
  settings: SettingsMap
): string {
  const symbol = settings.currency_symbol || '₹';
  const shopName = settings.shop_name || 'Gurukrupa Auto Parts';
  const shopPan = settings.shop_pan || derivePan(settings.shop_gstin);
  const placeOfSupply = bill.place_of_supply || settings.shop_state || 'Gujarat';
  const stateCode = bill.state_code || settings.shop_state_code || (settings.shop_gstin?.slice(0, 2) || '24');
  const custPan = bill.customer_pan || derivePan(bill.customer_gstin);
  const shipName = bill.ship_to_name || bill.customer_name;
  const shipAddr = bill.ship_to_address || bill.customer_address || '';
  const shipPhone = bill.ship_to_phone || bill.customer_phone || '';
  const shipGstin = bill.ship_to_gstin || bill.customer_gstin || '';
  const shipPan = derivePan(shipGstin);

  let totalQty = 0;
  let taxableTotal = 0;
  const taxGroups = new Map<number, number>();

  const rowsHtml = items
    .map((item, idx) => {
      totalQty = round2(totalQty + item.qty);
      const gross = round2(item.unit_price * item.qty);
      const disc = round2((gross * (item.discount_percent || 0)) / 100);
      const taxable = round2(gross - disc);
      taxableTotal = round2(taxableTotal + taxable);
      if (item.gst_rate > 0 && item.tax_amount > 0) {
        taxGroups.set(item.gst_rate, round2((taxGroups.get(item.gst_rate) ?? 0) + item.tax_amount));
      }
      return `
      <tr>
        <td class="c">${idx + 1}</td>
        <td>
          <div style="font-weight:700;">${escapeHtml(item.product_name)}</div>
          ${item.sku ? `<div style="font-size:10px;color:#555;">SKU: ${escapeHtml(item.sku)}</div>` : ''}
        </td>
        <td class="c mono">${escapeHtml(item.hsn_code || '-')}</td>
        <td class="r">${item.gst_rate ? `${item.gst_rate.toFixed(1)}%` : '0.0%'}</td>
        <td class="r">${item.qty.toFixed(2)}</td>
        <td class="c">${escapeHtml(item.unit)}</td>
        <td class="r">${item.unit_price.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
        <td class="r">${taxable.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
      </tr>`;
    })
    .join('');

  const taxRowsHtml = [...taxGroups.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([rate, amt]) => {
      const halfRate = (rate / 2).toFixed(1);
      const halfAmt = round2(amt / 2);
      const otherHalf = round2(amt - halfAmt);
      return `
      <tr class="summary-row">
        <td colspan="2" class="r italic">CGST ${halfRate}%</td>
        <td></td><td></td><td></td><td></td><td></td>
        <td class="r bold">${halfAmt.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
      </tr>
      <tr class="summary-row">
        <td colspan="2" class="r italic">SGST ${halfRate}%</td>
        <td></td><td></td><td></td><td></td><td></td>
        <td class="r bold">${otherHalf.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
      </tr>`;
    })
    .join('');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Tax Invoice ${escapeHtml(bill.invoice_no)} — ${escapeHtml(shopName)}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: Arial, Helvetica, sans-serif; color: #111; margin: 0; padding: 18px; background: #f2f2f2; font-size: 12px; }
    .sheet { max-width: 820px; margin: 0 auto; background: #fff; padding: 18px; }
    .title-bar { display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; }
    .title-bar .center { flex: 1; text-align: center; font-size: 16px; font-weight: 800; letter-spacing: 0.04em; }
    .title-bar .side { width: 150px; font-size: 11px; text-align: right; }
    .box { border: 1px solid #222; border-collapse: collapse; width: 100%; }
    .box td, .box th { border: 1px solid #222; padding: 5px 7px; vertical-align: top; }
    .label { font-size: 10px; color: #444; }
    .big-val { font-size: 13px; font-weight: 700; margin-top: 2px; }
    .items { width: 100%; border-collapse: collapse; border: 1px solid #222; border-top: none; }
    .items th { background: #e9e9e9; border: 1px solid #222; padding: 6px 6px; font-size: 11px; font-weight: 700; }
    .items td { border-left: 1px solid #222; border-right: 1px solid #222; padding: 4px 6px; font-size: 11.5px; }
    .summary-row td { border-top: none; border-bottom: none; padding-top: 3px; padding-bottom: 3px; }
    .total-row td { border-top: 1px solid #222; border-bottom: 1px solid #222; font-weight: 800; font-size: 12.5px; background: #f5f5f5; }
    .c { text-align: center; } .r { text-align: right; } .bold { font-weight: 700; } .italic { font-style: italic; font-weight: 700; } .mono { font-family: monospace; font-size: 11px; }
    .words { border: 1px solid #222; border-top: none; padding: 6px 8px; font-size: 11px; }
    .footer { border: 1px solid #222; border-top: none; display: flex; justify-content: space-between; min-height: 76px; padding: 8px; font-size: 11px; }
    @media print { body { background: #fff; padding: 0; } .sheet { padding: 4px; } .no-print { display: none; } }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="no-print" style="text-align:right;margin-bottom:10px;">
      <button onclick="window.print()" style="background:#111;color:#fff;border:none;padding:8px 16px;border-radius:6px;cursor:pointer;font-weight:700;">Print Tax Invoice</button>
    </div>

    <div class="title-bar">
      <div class="side" style="text-align:left;"></div>
      <div class="center">TAX INVOICE</div>
      <div class="side">Original for Customer</div>
    </div>

    <table class="box">
      <tr>
        <td rowspan="3" style="width:52%;">
          <div style="display:flex;gap:10px;align-items:flex-start;">
            <img src="/logo.jpg" alt="Logo" style="width:56px;height:56px;border-radius:6px;object-fit:cover;border:1px solid #ccc;" />
            <div>
              <div style="font-size:15px;font-weight:800;">${escapeHtml(shopName)}</div>
              ${settings.shop_address ? `<div>${escapeHtml(settings.shop_address)}</div>` : ''}
              ${settings.shop_city ? `<div>${escapeHtml(settings.shop_city)}</div>` : ''}
              <div>${escapeHtml(placeOfSupply)}${stateCode ? ` (${escapeHtml(stateCode)})` : ''}, India</div>
            </div>
          </div>
          <div style="margin-top:8px;line-height:1.45;font-size:11px;">
            ${settings.shop_gstin ? `<div>GSTIN: <strong>${escapeHtml(settings.shop_gstin)}</strong></div>` : ''}
            ${shopPan ? `<div>PAN: <strong>${escapeHtml(shopPan)}</strong></div>` : ''}
            ${settings.shop_msme_type ? `<div>MSME/Udyam Type: <strong>${escapeHtml(settings.shop_msme_type)}</strong></div>` : ''}
            ${settings.shop_msme_no ? `<div>MSME/Udyam No: <strong>${escapeHtml(settings.shop_msme_no)}</strong></div>` : ''}
            ${settings.shop_email ? `<div>Email: <strong>${escapeHtml(settings.shop_email)}</strong></div>` : ''}
            ${settings.shop_phone ? `<div>Phone: <strong>${escapeHtml(settings.shop_phone)}</strong></div>` : ''}
          </div>
        </td>
        <td style="width:24%;">
          <div class="label">Invoice No.:</div>
          <div class="big-val">${escapeHtml(bill.invoice_no)}</div>
        </td>
        <td style="width:24%;">
          <div class="label">Date:</div>
          <div class="big-val">${escapeHtml(fmtDate(bill.created_at))}</div>
        </td>
      </tr>
      <tr>
        <td colspan="2">
          <div class="label">Vehicle Number:</div>
          <div class="big-val" style="letter-spacing:0.04em;">${escapeHtml(bill.vehicle_number || '-')}</div>
        </td>
      </tr>
      <tr>
        <td>
          <div class="label">Place of Supply:</div>
          <div class="big-val">${escapeHtml(placeOfSupply)}</div>
        </td>
        <td>
          <div class="label">State Code:</div>
          <div class="big-val">${escapeHtml(stateCode)}</div>
        </td>
      </tr>
      <tr style="background:#e9e9e9;">
        <td class="bold">Bill To</td>
        <td colspan="2" class="bold">Ship To</td>
      </tr>
      <tr>
        <td>
          <div style="font-weight:700;font-size:12.5px;">${escapeHtml(bill.customer_name)}</div>
          ${bill.customer_address ? `<div style="margin-top:2px;">${escapeHtml(bill.customer_address)}</div>` : ''}
          <div style="margin-top:6px;display:flex;justify-content:space-between;font-size:11px;">
            <div>
              ${bill.customer_phone ? `<div>Phone:</div>` : ''}
              ${bill.customer_gstin ? `<div>GSTIN:</div>` : ''}
              ${custPan ? `<div>PAN:</div>` : ''}
            </div>
            <div style="text-align:right;font-weight:700;">
              ${bill.customer_phone ? `<div>${escapeHtml(bill.customer_phone)}</div>` : ''}
              ${bill.customer_gstin ? `<div>${escapeHtml(bill.customer_gstin)}</div>` : ''}
              ${custPan ? `<div>${escapeHtml(custPan)}</div>` : ''}
            </div>
          </div>
        </td>
        <td colspan="2">
          <div style="font-weight:700;font-size:12.5px;">${escapeHtml(shipName)}</div>
          ${shipAddr ? `<div style="margin-top:2px;">${escapeHtml(shipAddr)}</div>` : ''}
          <div style="margin-top:6px;display:flex;justify-content:space-between;font-size:11px;">
            <div>
              ${shipPhone ? `<div>Phone:</div>` : ''}
              ${shipGstin ? `<div>GSTIN:</div>` : ''}
              ${shipPan ? `<div>PAN:</div>` : ''}
            </div>
            <div style="text-align:right;font-weight:700;">
              ${shipPhone ? `<div>${escapeHtml(shipPhone)}</div>` : ''}
              ${shipGstin ? `<div>${escapeHtml(shipGstin)}</div>` : ''}
              ${shipPan ? `<div>${escapeHtml(shipPan)}</div>` : ''}
            </div>
          </div>
        </td>
      </tr>
    </table>

    <table class="items">
      <thead>
        <tr>
          <th style="width:28px;">#</th>
          <th style="text-align:left;">Item &amp; Description</th>
          <th style="width:78px;">HSN/SAC</th>
          <th style="width:52px;text-align:right;">Tax%</th>
          <th style="width:54px;text-align:right;">Qty.</th>
          <th style="width:48px;">Per</th>
          <th style="width:78px;text-align:right;">Rate/Item</th>
          <th style="width:90px;text-align:right;">Amount</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
        <tr class="summary-row" style="height:10px;"><td colspan="8"></td></tr>
        <tr class="summary-row">
          <td colspan="2" class="r italic">Taxable Amount</td>
          <td></td><td></td><td></td><td></td><td></td>
          <td class="r bold">${taxableTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
        </tr>
        ${bill.discount_amount > 0 ? `
        <tr class="summary-row">
          <td colspan="2" class="r italic">Discount</td>
          <td></td><td></td><td></td><td></td><td></td>
          <td class="r bold">- ${bill.discount_amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
        </tr>` : ''}
        ${taxRowsHtml}
        <tr class="summary-row">
          <td colspan="2" class="r italic">Round off</td>
          <td></td><td></td><td></td><td></td><td></td>
          <td class="r bold">${bill.round_off.toFixed(2)}</td>
        </tr>
        <tr class="total-row">
          <td colspan="2" class="r italic">Total</td>
          <td></td><td></td>
          <td class="r">${totalQty.toFixed(2)}</td>
          <td></td><td></td>
          <td class="r">${escapeHtml(formatCurrency(bill.grand_total, symbol))}</td>
        </tr>
      </tbody>
    </table>

    <div class="words">
      Amount Chargeable (in Words): <strong>${escapeHtml(amountInWordsINR(bill.grand_total))}</strong>
      <span style="float:right;font-style:italic;font-weight:700;">E &amp; O.E</span>
    </div>

    <div class="footer">
      <div style="max-width:62%;">
        ${settings.bank_details ? `<div style="margin-bottom:4px;"><strong>Bank Details:</strong> ${escapeHtml(settings.bank_details)}</div>` : ''}
        ${bill.notes ? `<div style="margin-bottom:4px;"><strong>Notes:</strong> ${escapeHtml(bill.notes)}</div>` : ''}
        <div style="color:#555;">${escapeHtml(settings.invoice_footer || 'Thank you for your business!')}</div>
      </div>
      <div style="text-align:right;display:flex;flex-direction:column;justify-content:space-between;">
        <div style="font-weight:700;">For ${escapeHtml(shopName)}</div>
        <div style="padding-top:26px;font-weight:600;">Authorised Signatory</div>
      </div>
    </div>
  </div>
</body>
</html>`;
}

export function buildBillWhatsAppMessage(
  bill: BillRow,
  items: BillItemRow[],
  settings: SettingsMap
): string {
  const symbol = settings.currency_symbol || '₹';
  const shopName = settings.shop_name || 'Gurukrupa Auto Parts';
  const lines = [
    `*${shopName}*`,
    `🧾 *Tax Invoice:* ${bill.invoice_no}`,
    `📅 *Date:* ${fmtDate(bill.created_at)}`,
  ];
  if (bill.vehicle_number) {
    lines.push(`🚚 *Vehicle No:* ${bill.vehicle_number}`);
  }
  lines.push(
    `👤 *Customer:* ${bill.customer_name}`,
    `-------------------------`,
    ...items.map(
      (i) =>
        `• ${i.product_name}${i.hsn_code ? ` [HSN ${i.hsn_code}]` : ''} (${i.qty} ${i.unit}) = ${formatCurrency(i.line_total, symbol)}`
    ),
    `-------------------------`
  );
  if (bill.discount_amount > 0) {
    lines.push(`Discount: -${formatCurrency(bill.discount_amount, symbol)}`);
  }
  if (bill.tax_amount > 0) {
    lines.push(`GST (CGST+SGST): ${formatCurrency(bill.tax_amount, symbol)}`);
  }
  lines.push(`*Grand Total: ${formatCurrency(bill.grand_total, symbol)}*`);
  lines.push(`Payment: ${bill.payment_method.toUpperCase()} (${bill.payment_status.toUpperCase()})`);
  if (settings.invoice_footer) {
    lines.push('', settings.invoice_footer);
  }
  return lines.join('\n');
}
