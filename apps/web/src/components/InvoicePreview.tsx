import { Fragment, useState } from 'react';
import { Printer, ExternalLink, MessageCircle, Loader2, FileText, Receipt } from 'lucide-react';
import type { Bill, BillItem, SettingsMap } from '../types';
import { formatMoney } from '../api';
import { amountInWordsINR, derivePanFromGstin } from '../utils/numberToWords';

interface InvoicePreviewProps {
  bill: Bill;
  items: BillItem[];
  settings: SettingsMap;
  onSendWhatsApp?: (phone: string) => Promise<void>;
}

function fmtShortDate(value: string): string {
  if (!value) return '-';
  const normalized = value.includes('T') ? value : value.replace(' ', 'T') + 'Z';
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function numFmt(value: number): string {
  return value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function InvoicePreview({ bill, items, settings, onSendWhatsApp }: InvoicePreviewProps) {
  const symbol = settings.currency_symbol || '₹';
  const [waPhone, setWaPhone] = useState(bill.customer_phone || '');
  const [sending, setSending] = useState(false);
  const [mode, setMode] = useState<'invoice' | 'receipt'>('invoice');

  const shopName = settings.shop_name || 'Gurukrupa Auto Parts';
  const shopPan = settings.shop_pan || derivePanFromGstin(settings.shop_gstin);
  const placeOfSupply = bill.place_of_supply || settings.shop_state || 'Gujarat';
  const stateCode =
    bill.state_code || settings.shop_state_code || settings.shop_gstin?.slice(0, 2) || '24';

  const custPan = bill.customer_pan || derivePanFromGstin(bill.customer_gstin);
  const shipName = bill.ship_to_name || bill.customer_name;
  const shipAddr = bill.ship_to_address || bill.customer_address || '';
  const shipPhone = bill.ship_to_phone || bill.customer_phone || '';
  const shipGstin = bill.ship_to_gstin || bill.customer_gstin || '';
  const shipPan = derivePanFromGstin(shipGstin);

  let totalQty = 0;
  let taxableTotal = 0;
  const taxGroups = new Map<number, number>();

  const computedLines = items.map((item) => {
    totalQty += item.qty;
    const gross = item.unit_price * item.qty;
    const disc = (gross * (item.discount_percent || 0)) / 100;
    const taxable = gross - disc;
    taxableTotal += taxable;
    if (item.gst_rate > 0 && item.tax_amount > 0) {
      taxGroups.set(item.gst_rate, (taxGroups.get(item.gst_rate) ?? 0) + item.tax_amount);
    }
    return { item, taxable };
  });

  const sortedTaxGroups = [...taxGroups.entries()].sort((a, b) => a[0] - b[0]);

  const handleSend = async () => {
    if (!onSendWhatsApp || !waPhone.trim()) return;
    setSending(true);
    try {
      await onSendWhatsApp(waPhone.trim());
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-3 no-print">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
            <button
              type="button"
              onClick={() => setMode('invoice')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${mode === 'invoice' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
            >
              <FileText className="h-3.5 w-3.5" />
              Tax Invoice
            </button>
            <button
              type="button"
              onClick={() => setMode('receipt')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${mode === 'receipt' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
            >
              <Receipt className="h-3.5 w-3.5" />
              Receipt
            </button>
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-indigo-700"
          >
            <Printer className="h-3.5 w-3.5" />
            Print
          </button>
          {bill.invoice_r2_key && (
            <a
              href={`/api/files/${bill.invoice_r2_key}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Open Copy
            </a>
          )}
        </div>

        {onSendWhatsApp && (
          <div className="flex w-full sm:w-auto items-center gap-2">
            <input
              type="text"
              value={waPhone}
              onChange={(e) => setWaPhone(e.target.value)}
              placeholder="WhatsApp number"
              className="min-w-0 flex-1 sm:w-36 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={handleSend}
              disabled={sending || !waPhone.trim()}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
            >
              {sending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <MessageCircle className="h-3.5 w-3.5" />
              )}
              Send
            </button>
          </div>
        )}
      </div>

      {mode === 'invoice' ? (
        /* Classic Indian GST Tax Invoice (matches uploaded layout) */
        <>
          <div className="rounded-lg bg-amber-50 px-3 py-1.5 text-[11px] font-medium text-amber-900 ring-1 ring-amber-200 sm:hidden no-print">
            Swipe left/right to view full A4 Tax Invoice — or tap <strong>Receipt</strong> above for mobile view.
          </div>
          <div
            id="printable-invoice"
            className="rounded-lg bg-white p-3 sm:p-5 text-black shadow-xs overflow-x-auto"
            style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}
          >
            <div className="min-w-[660px]">
              <div className="mb-1.5 flex items-center justify-between">
                <div className="w-36" />
                <div className="text-center text-base font-extrabold tracking-wider">TAX INVOICE</div>
                <div className="w-36 text-right text-[11px] font-medium text-neutral-700">
                  Original for Customer
                </div>
              </div>

              {/* Header Grid */}
              <table className="w-full border-collapse border border-black text-[11.5px]">
                <tbody>
                  <tr>
                    <td rowSpan={3} className="w-[52%] border border-black p-2 align-top">
                      <div className="flex items-start gap-2.5">
                        <img
                          src="/logo.jpg"
                          alt="Logo"
                          className="h-14 w-14 shrink-0 rounded-md border border-neutral-300 object-cover"
                        />
                        <div className="leading-snug">
                          <div className="text-[15px] font-extrabold">{shopName}</div>
                          {settings.shop_address && <div>{settings.shop_address}</div>}
                          {settings.shop_city && <div>{settings.shop_city}</div>}
                          <div>
                            {placeOfSupply}
                            {stateCode ? ` (${stateCode})` : ''}, India
                          </div>
                        </div>
                      </div>
                      <div className="mt-2 space-y-0.5 text-[11px] leading-tight">
                        {settings.shop_gstin && (
                          <div>
                            GSTIN: <strong>{settings.shop_gstin}</strong>
                          </div>
                        )}
                        {shopPan && (
                          <div>
                            PAN: <strong>{shopPan}</strong>
                          </div>
                        )}
                        {settings.shop_msme_type && (
                          <div>
                            MSME/Udyam Type: <strong>{settings.shop_msme_type}</strong>
                          </div>
                        )}
                        {settings.shop_msme_no && (
                          <div>
                            MSME/Udyam No: <strong>{settings.shop_msme_no}</strong>
                          </div>
                        )}
                        {settings.shop_email && (
                          <div>
                            Email: <strong>{settings.shop_email}</strong>
                          </div>
                        )}
                        {settings.shop_phone && (
                          <div>
                            Phone: <strong>{settings.shop_phone}</strong>
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="w-[24%] border border-black p-1.5 align-top">
                      <div className="text-[10px] text-neutral-600">Invoice No.:</div>
                      <div className="mt-0.5 text-[13px] font-bold">{bill.invoice_no}</div>
                    </td>
                    <td className="w-[24%] border border-black p-1.5 align-top">
                      <div className="text-[10px] text-neutral-600">Date:</div>
                      <div className="mt-0.5 text-[13px] font-bold">{fmtShortDate(bill.created_at)}</div>
                    </td>
                  </tr>
                  <tr>
                    <td colSpan={2} className="border border-black p-1.5 align-top">
                      <div className="text-[10px] text-neutral-600">Vehicle Number:</div>
                      <div className="mt-0.5 text-[13px] font-bold tracking-wider">
                        {bill.vehicle_number || '-'}
                      </div>
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-black p-1.5 align-top">
                      <div className="text-[10px] text-neutral-600">Place of Supply:</div>
                      <div className="mt-0.5 text-[12.5px] font-bold">{placeOfSupply}</div>
                    </td>
                    <td className="border border-black p-1.5 align-top">
                      <div className="text-[10px] text-neutral-600">State Code:</div>
                      <div className="mt-0.5 text-[12.5px] font-bold">{stateCode}</div>
                    </td>
                  </tr>
                  <tr className="bg-neutral-200 font-bold">
                    <td className="border border-black px-2 py-1">Bill To</td>
                    <td colSpan={2} className="border border-black px-2 py-1">
                      Ship To
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-black p-2 align-top">
                      <div className="text-[12.5px] font-bold">{bill.customer_name}</div>
                      {bill.customer_address && (
                        <div className="mt-0.5 whitespace-pre-line">{bill.customer_address}</div>
                      )}
                      <div className="mt-2 flex justify-between gap-2 text-[11px]">
                        <div className="space-y-0.5">
                          {bill.customer_phone && <div>Phone:</div>}
                          {bill.customer_gstin && <div>GSTIN:</div>}
                          {custPan && <div>PAN:</div>}
                        </div>
                        <div className="space-y-0.5 text-right font-bold">
                          {bill.customer_phone && <div>{bill.customer_phone}</div>}
                          {bill.customer_gstin && <div>{bill.customer_gstin}</div>}
                          {custPan && <div>{custPan}</div>}
                        </div>
                      </div>
                    </td>
                    <td colSpan={2} className="border border-black p-2 align-top">
                      <div className="text-[12.5px] font-bold">{shipName}</div>
                      {shipAddr && <div className="mt-0.5 whitespace-pre-line">{shipAddr}</div>}
                      <div className="mt-2 flex justify-between gap-2 text-[11px]">
                        <div className="space-y-0.5">
                          {shipPhone && <div>Phone:</div>}
                          {shipGstin && <div>GSTIN:</div>}
                          {shipPan && <div>PAN:</div>}
                        </div>
                        <div className="space-y-0.5 text-right font-bold">
                          {shipPhone && <div>{shipPhone}</div>}
                          {shipGstin && <div>{shipGstin}</div>}
                          {shipPan && <div>{shipPan}</div>}
                        </div>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>

              {/* Items Grid */}
              <table className="w-full border-collapse border border-t-0 border-black text-[11.5px]">
                <thead>
                  <tr className="bg-neutral-200 font-bold">
                    <th className="w-8 border border-t-0 border-black px-1.5 py-1.5 text-center">#</th>
                    <th className="border border-t-0 border-black px-2 py-1.5 text-left">
                      Item &amp; Description
                    </th>
                    <th className="w-20 border border-t-0 border-black px-1.5 py-1.5 text-center">
                      HSN/SAC
                    </th>
                    <th className="w-14 border border-t-0 border-black px-1.5 py-1.5 text-right">
                      Tax%
                    </th>
                    <th className="w-14 border border-t-0 border-black px-1.5 py-1.5 text-right">
                      Qty.
                    </th>
                    <th className="w-14 border border-t-0 border-black px-1.5 py-1.5 text-center">
                      Per
                    </th>
                    <th className="w-20 border border-t-0 border-black px-1.5 py-1.5 text-right">
                      Rate/Item
                    </th>
                    <th className="w-24 border border-t-0 border-black px-2 py-1.5 text-right">
                      Amount
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {computedLines.map(({ item, taxable }, idx) => (
                    <tr key={item.id ?? idx}>
                      <td className="border-x border-black px-1.5 py-1 text-center">{idx + 1}</td>
                      <td className="border-x border-black px-2 py-1">
                        <div className="font-bold">{item.product_name}</div>
                        {item.sku && (
                          <div className="text-[10px] text-neutral-500">SKU: {item.sku}</div>
                        )}
                      </td>
                      <td className="border-x border-black px-1.5 py-1 text-center font-mono text-[11px]">
                        {item.hsn_code || '-'}
                      </td>
                      <td className="border-x border-black px-1.5 py-1 text-right">
                        {(item.gst_rate || 0).toFixed(1)}%
                      </td>
                      <td className="border-x border-black px-1.5 py-1 text-right">
                        {item.qty.toFixed(2)}
                      </td>
                      <td className="border-x border-black px-1.5 py-1 text-center">{item.unit}</td>
                      <td className="border-x border-black px-1.5 py-1 text-right">
                        {numFmt(item.unit_price)}
                      </td>
                      <td className="border-x border-black px-2 py-1 text-right">
                        {numFmt(taxable)}
                      </td>
                    </tr>
                  ))}

                  {/* Spacer */}
                  <tr>
                    <td colSpan={8} className="h-3 border-x border-black" />
                  </tr>

                  {/* Taxable & Tax Rows */}
                  <tr>
                    <td colSpan={2} className="border-x border-black px-2 py-0.5 text-right italic font-bold">
                      Taxable Amount
                    </td>
                    <td className="border-x border-black" />
                    <td className="border-x border-black" />
                    <td className="border-x border-black" />
                    <td className="border-x border-black" />
                    <td className="border-x border-black" />
                    <td className="border-x border-black px-2 py-0.5 text-right font-bold">
                      {numFmt(taxableTotal)}
                    </td>
                  </tr>

                  {bill.discount_amount > 0 && (
                    <tr>
                      <td colSpan={2} className="border-x border-black px-2 py-0.5 text-right italic font-bold">
                        Discount
                      </td>
                      <td className="border-x border-black" />
                      <td className="border-x border-black" />
                      <td className="border-x border-black" />
                      <td className="border-x border-black" />
                      <td className="border-x border-black" />
                      <td className="border-x border-black px-2 py-0.5 text-right font-bold">
                        - {numFmt(bill.discount_amount)}
                      </td>
                    </tr>
                  )}

                  {sortedTaxGroups.map(([rate, amt]) => {
                    const halfRate = (rate / 2).toFixed(1);
                    const halfAmt = Math.round((amt / 2) * 100) / 100;
                    const otherHalf = Math.round((amt - halfAmt) * 100) / 100;
                    return (
                      <Fragment key={rate}>
                        <tr>
                          <td colSpan={2} className="border-x border-black px-2 py-0.5 text-right italic font-bold">
                            CGST {halfRate}%
                          </td>
                          <td className="border-x border-black" />
                          <td className="border-x border-black" />
                          <td className="border-x border-black" />
                          <td className="border-x border-black" />
                          <td className="border-x border-black" />
                          <td className="border-x border-black px-2 py-0.5 text-right font-bold">
                            {numFmt(halfAmt)}
                          </td>
                        </tr>
                        <tr>
                          <td colSpan={2} className="border-x border-black px-2 py-0.5 text-right italic font-bold">
                            SGST {halfRate}%
                          </td>
                          <td className="border-x border-black" />
                          <td className="border-x border-black" />
                          <td className="border-x border-black" />
                          <td className="border-x border-black" />
                          <td className="border-x border-black" />
                          <td className="border-x border-black px-2 py-0.5 text-right font-bold">
                            {numFmt(otherHalf)}
                          </td>
                        </tr>
                      </Fragment>
                    );
                  })}

                  <tr>
                    <td colSpan={2} className="border-x border-black px-2 py-0.5 text-right italic font-bold">
                      Round off
                    </td>
                    <td className="border-x border-black" />
                    <td className="border-x border-black" />
                    <td className="border-x border-black" />
                    <td className="border-x border-black" />
                    <td className="border-x border-black" />
                    <td className="border-x border-black px-2 py-0.5 text-right font-bold">
                      {bill.round_off.toFixed(2)}
                    </td>
                  </tr>

                  <tr className="bg-neutral-100 font-extrabold text-[12.5px]">
                    <td colSpan={2} className="border border-black px-2 py-1.5 text-right italic">
                      Total
                    </td>
                    <td className="border border-black" />
                    <td className="border border-black" />
                    <td className="border border-black px-1.5 py-1.5 text-right">
                      {totalQty.toFixed(2)}
                    </td>
                    <td className="border border-black" />
                    <td className="border border-black" />
                    <td className="border border-black px-2 py-1.5 text-right">
                      {formatMoney(bill.grand_total, symbol)}
                    </td>
                  </tr>
                </tbody>
              </table>

              {/* Amount in Words */}
              <div className="flex flex-wrap items-center justify-between gap-2 border border-t-0 border-black px-2 py-1.5 text-[11px]">
                <span>
                  Amount Chargeable (in Words):{' '}
                  <strong>{amountInWordsINR(bill.grand_total)}</strong>
                </span>
                <span className="font-bold italic">E &amp; O.E</span>
              </div>

              {/* Footer */}
              <div className="flex min-h-[76px] justify-between gap-4 border border-t-0 border-black p-2 text-[11px]">
                <div className="max-w-[62%] space-y-1">
                  {settings.bank_details && (
                    <div>
                      <strong>Bank Details:</strong> {settings.bank_details}
                    </div>
                  )}
                  {bill.notes && (
                    <div>
                      <strong>Notes:</strong> {bill.notes}
                    </div>
                  )}
                  <div className="text-neutral-600">
                    {settings.invoice_footer || 'Thank you for your business!'}
                  </div>
                </div>
                <div className="flex flex-col justify-between text-right">
                  <div className="font-bold">For {shopName}</div>
                  <div className="pt-6 font-semibold">Authorised Signatory</div>
                </div>
              </div>
            </div>
          </div>
        </>
      ) : (
        /* Compact 80mm Thermal Bill Receipt */
        <div
          id="printable-invoice"
          className="mx-auto max-w-[340px] rounded-xl border border-dashed border-slate-400 bg-white p-4 font-mono text-xs text-black shadow-xs"
        >
          <div className="text-center border-b border-dashed border-slate-400 pb-2.5">
            <img
              src="/logo.jpg"
              alt="Logo"
              className="mx-auto mb-1.5 h-12 w-12 rounded-lg object-cover ring-1 ring-slate-200"
            />
            <p className="text-sm font-extrabold uppercase">{shopName}</p>
            {settings.shop_address && <p className="text-[10px]">{settings.shop_address}</p>}
            {settings.shop_phone && <p className="text-[10px]">Ph: {settings.shop_phone}</p>}
            {settings.shop_gstin && <p className="text-[10px] font-bold">GSTIN: {settings.shop_gstin}</p>}
          </div>

          <div className="border-b border-dashed border-slate-400 py-2 text-[10.5px] space-y-0.5">
            <div className="flex justify-between">
              <span>Bill: <strong>{bill.invoice_no}</strong></span>
              <span>{fmtShortDate(bill.created_at)}</span>
            </div>
            <div>Customer: <strong>{bill.customer_name}</strong></div>
            {bill.vehicle_number && (
              <div>Vehicle No: <strong>{bill.vehicle_number}</strong></div>
            )}
            <div>Pay: {bill.payment_method.toUpperCase()} ({bill.payment_status.toUpperCase()})</div>
          </div>

          <div className="border-b border-dashed border-slate-400 py-2 space-y-1.5 text-[10.5px]">
            {computedLines.map(({ item, taxable }, idx) => (
              <div key={item.id ?? idx}>
                <div className="font-bold">
                  {idx + 1}. {item.product_name}
                </div>
                <div className="flex justify-between text-neutral-700">
                  <span>
                    {item.qty} {item.unit} × {numFmt(item.unit_price)}
                    {item.hsn_code ? ` [HSN ${item.hsn_code}]` : ''}
                  </span>
                  <span className="font-bold text-black">{numFmt(taxable)}</span>
                </div>
              </div>
            ))}
          </div>

          <div className="space-y-1 py-2 text-[11px]">
            <div className="flex justify-between">
              <span>Taxable Amt</span>
              <span>{numFmt(taxableTotal)}</span>
            </div>
            {bill.discount_amount > 0 && (
              <div className="flex justify-between">
                <span>Discount</span>
                <span>- {numFmt(bill.discount_amount)}</span>
              </div>
            )}
            {sortedTaxGroups.map(([rate, amt]) => (
              <div key={rate} className="flex justify-between text-[10px]">
                <span>CGST+SGST ({rate}%)</span>
                <span>{numFmt(amt)}</span>
              </div>
            ))}
            <div className="flex justify-between text-[10px]">
              <span>Round Off</span>
              <span>{bill.round_off.toFixed(2)}</span>
            </div>
            <div className="flex justify-between border-t border-dashed border-slate-400 pt-1.5 text-sm font-extrabold">
              <span>TOTAL</span>
              <span>{formatMoney(bill.grand_total, symbol)}</span>
            </div>
          </div>

          <p className="border-t border-dashed border-slate-400 pt-2 text-center text-[10px] text-neutral-600">
            {settings.invoice_footer || 'Thank you for visiting!'}
          </p>
        </div>
      )}
    </div>
  );
}
