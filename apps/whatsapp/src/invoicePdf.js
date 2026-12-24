import PDFDocument from 'pdfkit';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_LOGO_PATH = path.resolve(__dirname, '../../web/public/logo.jpg');

const ONES = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
  'Seventeen', 'Eighteen', 'Nineteen',
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function twoDigits(n) {
  if (n < 20) return ONES[n] || '';
  const t = Math.floor(n / 10);
  const o = n % 10;
  return `${TENS[t]}${o ? ' ' + ONES[o] : ''}`.trim();
}

function threeDigits(n) {
  const h = Math.floor(n / 100);
  const rem = n % 100;
  if (h && rem) return `${ONES[h]} Hundred and ${twoDigits(rem)}`;
  if (h) return `${ONES[h]} Hundred`;
  return twoDigits(rem);
}

function intToIndianWords(num) {
  const n = Math.floor(Math.abs(num));
  if (n === 0) return 'Zero';
  const crore = Math.floor(n / 10000000);
  const lakh = Math.floor((n % 10000000) / 100000);
  const thousand = Math.floor((n % 100000) / 1000);
  const rest = n % 1000;
  const parts = [];
  if (crore) parts.push(`${intToIndianWords(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (rest) parts.push(threeDigits(rest));
  return parts.join(' ').trim();
}

function amountInWords(amount) {
  const safe = Number.isFinite(Number(amount)) ? Math.max(0, Number(amount)) : 0;
  const totalPaise = Math.round(safe * 100);
  const rupees = Math.floor(totalPaise / 100);
  const paise = totalPaise % 100;
  const rWords = intToIndianWords(rupees);
  return paise > 0
    ? `Rupees ${rWords} and ${twoDigits(paise)} Paisa Only`
    : `Rupees ${rWords} Only`;
}

function round2(v) {
  return Math.round((Number(v || 0) + Number.EPSILON) * 100) / 100;
}

function fmtNum(v) {
  return Number(v || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function fmtRs(v) {
  return `Rs. ${fmtNum(v)}`;
}

function derivePan(gstin) {
  const clean = String(gstin || '').trim().toUpperCase();
  return clean.length === 15 ? clean.slice(2, 12) : '';
}

function fmtDate(val) {
  if (!val) return new Date().toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const str = String(val);
  const d = new Date(str.includes('T') ? str : str.replace(' ', 'T') + 'Z');
  if (Number.isNaN(d.getTime())) return str;
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function fmtDateTimeIst() {
  return new Date().toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function collectPdfBuffer(buildFn) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 28 });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    try {
      buildFn(doc);
      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

export async function generateTaxInvoicePdf(bill = {}, items = [], settings = {}) {
  return collectPdfBuffer((doc) => {
    const left = 28;
    const width = doc.page.width - left * 2; // 539.28 pt
    const right = left + width;
    const colMid = left + width * 0.52;
    const colRightSplit = colMid + (right - colMid) * 0.5;
    const pageBottom = doc.page.height - 32;

    const shopName = settings.shop_name || 'Gurukrupa Auto Parts';
    const shopPan = settings.shop_pan || derivePan(settings.shop_gstin);
    const placeOfSupply = bill.place_of_supply || settings.shop_state || 'Gujarat';
    const stateCode = bill.state_code || settings.shop_state_code || (settings.shop_gstin?.slice(0, 2) || '24');
    const custPan = bill.customer_pan || derivePan(bill.customer_gstin);
    const shipName = bill.ship_to_name || bill.customer_name || 'Walk-in Customer';
    const shipAddr = bill.ship_to_address || bill.customer_address || '';
    const shipPhone = bill.ship_to_phone || bill.customer_phone || '';
    const shipGstin = bill.ship_to_gstin || bill.customer_gstin || '';
    const shipPan = derivePan(shipGstin);

    let y = 24;

    // Title Bar
    doc.font('Helvetica-Bold').fontSize(14).fillColor('#111111')
      .text('TAX INVOICE', left, y, { width, align: 'center' });
    doc.font('Helvetica').fontSize(9).fillColor('#444444')
      .text('Original for Customer', left, y + 3, { width, align: 'right' });
    y += 22;

    // Top Seller + Meta Box
    const sellerStartY = y;
    const logoSize = 48;
    let sellerTextX = left + 8;
    let sellerTextY = y + 8;
    if (fs.existsSync(DEFAULT_LOGO_PATH)) {
      try {
        doc.image(DEFAULT_LOGO_PATH, left + 8, y + 8, { width: logoSize, height: logoSize, fit: [logoSize, logoSize] });
        sellerTextX = left + 8 + logoSize + 8;
      } catch {
        // ignore logo read error
      }
    }
    const sellerTextW = colMid - sellerTextX - 6;
    doc.font('Helvetica-Bold').fontSize(12).fillColor('#111111')
      .text(shopName, sellerTextX, sellerTextY, { width: sellerTextW });
    sellerTextY = doc.y + 1;
    doc.font('Helvetica').fontSize(8.5).fillColor('#222222');
    if (settings.shop_address) {
      doc.text(settings.shop_address, sellerTextX, sellerTextY, { width: sellerTextW });
      sellerTextY = doc.y;
    }
    if (settings.shop_city) {
      doc.text(settings.shop_city, sellerTextX, sellerTextY, { width: sellerTextW });
      sellerTextY = doc.y;
    }
    doc.text(`${placeOfSupply}${stateCode ? ` (${stateCode})` : ''}, India`, sellerTextX, sellerTextY, { width: sellerTextW });
    sellerTextY = Math.max(doc.y + 6, y + logoSize + 14);

    // Seller tax IDs
    const idLines = [
      settings.shop_gstin ? ['GSTIN:', settings.shop_gstin] : null,
      shopPan ? ['PAN:', shopPan] : null,
      settings.shop_msme_type ? ['MSME/Udyam Type:', settings.shop_msme_type] : null,
      settings.shop_msme_no ? ['MSME/Udyam No:', settings.shop_msme_no] : null,
      settings.shop_email ? ['Email:', settings.shop_email] : null,
      settings.shop_phone ? ['Phone:', settings.shop_phone] : null,
    ].filter(Boolean);

    for (const [k, v] of idLines) {
      doc.font('Helvetica').fontSize(8).fillColor('#333333').text(`${k} `, left + 8, sellerTextY, { continued: true });
      doc.font('Helvetica-Bold').fillColor('#111111').text(v);
      sellerTextY = doc.y + 0.5;
    }

    const row1H = 34;
    const row2H = 34;
    const row3H = 34;
    const sellerBoxH = Math.max(sellerTextY - sellerStartY + 8, row1H + row2H + row3H);
    const metaRow3H = sellerBoxH - row1H - row2H;

    // Draw top box lines
    doc.lineWidth(0.7).strokeColor('#222222');
    doc.rect(left, sellerStartY, width, sellerBoxH).stroke();
    doc.moveTo(colMid, sellerStartY).lineTo(colMid, sellerStartY + sellerBoxH).stroke();
    doc.moveTo(colMid, sellerStartY + row1H).lineTo(right, sellerStartY + row1H).stroke();
    doc.moveTo(colMid, sellerStartY + row1H + row2H).lineTo(right, sellerStartY + row1H + row2H).stroke();
    doc.moveTo(colRightSplit, sellerStartY).lineTo(colRightSplit, sellerStartY + row1H).stroke();
    doc.moveTo(colRightSplit, sellerStartY + row1H + row2H).lineTo(colRightSplit, sellerStartY + sellerBoxH).stroke();

    // Right meta cells
    const drawCell = (cx, cy, cw, label, value) => {
      doc.font('Helvetica').fontSize(7.5).fillColor('#555555').text(label, cx + 6, cy + 5, { width: cw - 12 });
      doc.font('Helvetica-Bold').fontSize(10).fillColor('#111111').text(value || '-', cx + 6, cy + 16, { width: cw - 12 });
    };
    drawCell(colMid, sellerStartY, colRightSplit - colMid, 'Invoice No.:', bill.invoice_no);
    drawCell(colRightSplit, sellerStartY, right - colRightSplit, 'Date:', fmtDate(bill.created_at));
    drawCell(colMid, sellerStartY + row1H, right - colMid, 'Vehicle Number:', bill.vehicle_number || '-');
    drawCell(colMid, sellerStartY + row1H + row2H, colRightSplit - colMid, 'Place of Supply:', placeOfSupply);
    drawCell(colRightSplit, sellerStartY + row1H + row2H, right - colRightSplit, 'State Code:', stateCode);
    void metaRow3H;

    y = sellerStartY + sellerBoxH;

    // Bill To / Ship To Header
    doc.rect(left, y, width, 18).fillAndStroke('#e9e9e9', '#222222');
    doc.moveTo(colMid, y).lineTo(colMid, y + 18).stroke();
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#111111')
      .text('Bill To', left + 7, y + 5, { width: colMid - left - 14 })
      .text('Ship To', colMid + 7, y + 5, { width: right - colMid - 14 });
    y += 18;

    // Bill To / Ship To Content
    const drawParty = (px, py, pw, name, addr, phone, gstin, pan) => {
      let cy = py + 6;
      doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#111111').text(name || 'Walk-in Customer', px + 7, cy, { width: pw - 14 });
      cy = doc.y + 1;
      if (addr) {
        doc.font('Helvetica').fontSize(8).fillColor('#222222').text(addr, px + 7, cy, { width: pw - 14 });
        cy = doc.y + 3;
      } else {
        cy += 4;
      }
      const pairs = [
        phone ? ['Phone:', phone] : null,
        gstin ? ['GSTIN:', gstin] : null,
        pan ? ['PAN:', pan] : null,
      ].filter(Boolean);
      for (const [k, v] of pairs) {
        doc.font('Helvetica').fontSize(8).fillColor('#444444').text(k, px + 7, cy, { width: 50 });
        doc.font('Helvetica-Bold').fontSize(8).fillColor('#111111').text(v, px + 50, cy, { width: pw - 57, align: 'right' });
        cy += 11;
      }
      return cy + 5;
    };

    const billEndY = drawParty(left, y, colMid - left, bill.customer_name, bill.customer_address, bill.customer_phone, bill.customer_gstin, custPan);
    const shipEndY = drawParty(colMid, y, right - colMid, shipName, shipAddr, shipPhone, shipGstin, shipPan);
    const partyH = Math.max(billEndY, shipEndY) - y;
    doc.rect(left, y, width, partyH).stroke();
    doc.moveTo(colMid, y).lineTo(colMid, y + partyH).stroke();
    y += partyH;

    // Items Table Columns
    const cols = [
      { key: 'idx', label: '#', w: 24, align: 'center' },
      { key: 'name', label: 'Item & Description', w: 215, align: 'left' },
      { key: 'hsn', label: 'HSN/SAC', w: 62, align: 'center' },
      { key: 'tax', label: 'Tax%', w: 40, align: 'right' },
      { key: 'qty', label: 'Qty.', w: 42, align: 'right' },
      { key: 'unit', label: 'Per', w: 38, align: 'center' },
      { key: 'rate', label: 'Rate/Item', w: 56, align: 'right' },
      { key: 'amt', label: 'Amount', w: width - (24 + 215 + 62 + 40 + 42 + 38 + 56), align: 'right' },
    ];

    const colX = [];
    let cxAcc = left;
    for (const c of cols) {
      colX.push(cxAcc);
      cxAcc += c.w;
    }

    const drawItemsHeader = (hy) => {
      doc.rect(left, hy, width, 20).fillAndStroke('#e9e9e9', '#222222');
      cols.forEach((c, i) => {
        if (i > 0) doc.moveTo(colX[i], hy).lineTo(colX[i], hy + 20).stroke();
        doc.font('Helvetica-Bold').fontSize(8).fillColor('#111111')
          .text(c.label, colX[i] + 3, hy + 6, { width: c.w - 6, align: c.align });
      });
      return hy + 20;
    };

    const drawTableBorders = (startY, endY) => {
      doc.rect(left, startY, width, endY - startY).stroke();
      for (let i = 1; i < cols.length; i++) {
        doc.moveTo(colX[i], startY).lineTo(colX[i], endY).stroke();
      }
    };

    y = drawItemsHeader(y);
    let tableBodyStartY = y;
    let totalQty = 0;
    let taxableTotal = 0;
    const taxGroups = new Map();

    items.forEach((item, idx) => {
      const qty = Number(item.qty || 0);
      const rate = Number(item.unit_price || 0);
      const discPct = Number(item.discount_percent || 0);
      const gstRate = Number(item.gst_rate || 0);
      const gross = round2(rate * qty);
      const disc = round2((gross * discPct) / 100);
      const taxable = round2(gross - disc);
      const taxAmt = round2(item.tax_amount != null ? item.tax_amount : (taxable * gstRate) / 100);

      totalQty = round2(totalQty + qty);
      taxableTotal = round2(taxableTotal + taxable);
      if (gstRate > 0 && taxAmt > 0) {
        taxGroups.set(gstRate, round2((taxGroups.get(gstRate) ?? 0) + taxAmt));
      }

      const nameText = String(item.product_name || '');
      const nameH = doc.font('Helvetica-Bold').fontSize(8.5).heightOfString(nameText, { width: cols[1].w - 6 });
      const rowH = Math.max(18, nameH + (item.sku ? 12 : 7));

      if (y + rowH > pageBottom - 130) {
        drawTableBorders(tableBodyStartY, y);
        doc.addPage();
        y = 28;
        y = drawItemsHeader(y);
        tableBodyStartY = y;
      }

      doc.font('Helvetica').fontSize(8).fillColor('#111111')
        .text(String(idx + 1), colX[0] + 2, y + 4, { width: cols[0].w - 4, align: 'center' });
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#111111')
        .text(nameText, colX[1] + 4, y + 4, { width: cols[1].w - 8 });
      if (item.sku) {
        doc.font('Helvetica').fontSize(6.8).fillColor('#666666')
          .text(`SKU: ${item.sku}`, colX[1] + 4, y + 4 + nameH + 1, { width: cols[1].w - 8 });
      }
      doc.font('Helvetica').fontSize(8).fillColor('#111111')
        .text(item.hsn_code || '-', colX[2] + 2, y + 4, { width: cols[2].w - 4, align: 'center' })
        .text(`${gstRate.toFixed(1)}%`, colX[3] + 2, y + 4, { width: cols[3].w - 4, align: 'right' })
        .text(qty.toFixed(2), colX[4] + 2, y + 4, { width: cols[4].w - 4, align: 'right' })
        .text(item.unit || 'pcs', colX[5] + 2, y + 4, { width: cols[5].w - 4, align: 'center' })
        .text(fmtNum(rate), colX[6] + 2, y + 4, { width: cols[6].w - 4, align: 'right' })
        .text(fmtNum(taxable), colX[7] + 2, y + 4, { width: cols[7].w - 5, align: 'right' });

      y += rowH;
    });

    // Summary rows inside table
    y += 8;
    const drawSummaryRow = (label, value) => {
      doc.font('Helvetica-BoldOblique').fontSize(8.5).fillColor('#111111')
        .text(label, colX[0] + 4, y + 2, { width: cols[0].w + cols[1].w - 8, align: 'right' });
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#111111')
        .text(value, colX[7] + 2, y + 2, { width: cols[7].w - 5, align: 'right' });
      y += 14;
    };

    drawSummaryRow('Taxable Amount', fmtNum(taxableTotal));
    if (Number(bill.discount_amount || 0) > 0) {
      drawSummaryRow('Discount', `- ${fmtNum(bill.discount_amount)}`);
    }
    for (const [rate, amt] of [...taxGroups.entries()].sort((a, b) => a[0] - b[0])) {
      const halfRate = (rate / 2).toFixed(1);
      const halfAmt = round2(amt / 2);
      const otherHalf = round2(amt - halfAmt);
      drawSummaryRow(`CGST ${halfRate}%`, fmtNum(halfAmt));
      drawSummaryRow(`SGST ${halfRate}%`, fmtNum(otherHalf));
    }
    drawSummaryRow('Round off', Number(bill.round_off || 0).toFixed(2));
    drawTableBorders(tableBodyStartY, y);

    // Total Row
    doc.rect(left, y, width, 20).fillAndStroke('#f3f3f3', '#222222');
    for (let i = 1; i < cols.length; i++) {
      doc.moveTo(colX[i], y).lineTo(colX[i], y + 20).stroke();
    }
    doc.font('Helvetica-BoldOblique').fontSize(9).fillColor('#111111')
      .text('Total', colX[0] + 4, y + 5, { width: cols[0].w + cols[1].w - 8, align: 'right' });
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#111111')
      .text(totalQty.toFixed(2), colX[4] + 2, y + 6, { width: cols[4].w - 4, align: 'right' })
      .text(fmtRs(bill.grand_total), colX[7] + 1, y + 6, { width: cols[7].w - 4, align: 'right' });
    y += 20;

    // Amount in Words
    doc.rect(left, y, width, 22).stroke();
    doc.font('Helvetica').fontSize(8).fillColor('#222222')
      .text('Amount Chargeable (in Words): ', left + 7, y + 7, { continued: true });
    doc.font('Helvetica-Bold').fillColor('#111111').text(amountInWords(bill.grand_total), { width: width - 90 });
    doc.font('Helvetica-BoldOblique').fontSize(8).fillColor('#111111')
      .text('E & O.E', left, y + 7, { width: width - 8, align: 'right' });
    y += 22;

    // Footer Box
    const footerH = 66;
    doc.rect(left, y, width, footerH).stroke();
    let fy = y + 7;
    if (settings.bank_details) {
      doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#111111').text('Bank Details: ', left + 7, fy, { continued: true });
      doc.font('Helvetica').fillColor('#333333').text(settings.bank_details, { width: width * 0.62 });
      fy = doc.y + 3;
    }
    if (bill.notes) {
      doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#111111').text('Notes: ', left + 7, fy, { continued: true });
      doc.font('Helvetica').fillColor('#333333').text(bill.notes, { width: width * 0.62 });
      fy = doc.y + 3;
    }
    doc.font('Helvetica').fontSize(7.5).fillColor('#555555')
      .text(settings.invoice_footer || 'Thank you for your business!', left + 7, fy, { width: width * 0.62 });

    doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#111111')
      .text(`For ${shopName}`, colMid, y + 7, { width: right - colMid - 8, align: 'right' });
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#222222')
      .text('Authorised Signatory', colMid, y + footerH - 16, { width: right - colMid - 8, align: 'right' });
  });
}

export async function generateStockAlertPdf(products = [], settings = {}, title = 'LOW STOCK ALERT REPORT') {
  return collectPdfBuffer((doc) => {
    const left = 28;
    const width = doc.page.width - left * 2;
    const right = left + width;
    const shopName = settings.shop_name || 'Gurukrupa Auto Parts';
    const outCount = products.filter((p) => Number(p.stock_qty) <= 0).length;
    const lowCount = products.filter((p) => Number(p.stock_qty) > 0).length;

    let y = 26;

    // Header banner (Forest Green matching GuruKrupa brand!)
    doc.rect(left, y, width, 68).fill('#141916');
    let textX = left + 14;
    if (fs.existsSync(DEFAULT_LOGO_PATH)) {
      try {
        doc.image(DEFAULT_LOGO_PATH, left + 12, y + 10, { width: 48, height: 48, fit: [48, 48] });
        textX = left + 70;
      } catch {
        // ignore logo read error
      }
    }
    doc.font('Helvetica-Bold').fontSize(15).fillColor('#f5c96a')
      .text(title, textX, y + 13, { width: right - textX - 12 });
    doc.font('Helvetica-Bold').fontSize(10).fillColor('#ffffff')
      .text(shopName, textX, y + 33, { width: right - textX - 12 });
    doc.font('Helvetica').fontSize(8.5).fillColor('#c5bdb0')
      .text(
        `${settings.shop_phone ? `Phone: ${settings.shop_phone}  |  ` : ''}Generated: ${fmtDateTimeIst()}`,
        textX,
        y + 47,
        { width: right - textX - 12 }
      );
    y += 78;

    // Summary pills
    const pillW = (width - 16) / 3;
    const drawPill = (px, bg, border, label, val, valColor) => {
      doc.roundedRect(px, y, pillW, 38, 6).fillAndStroke(bg, border);
      doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#6b6357').text(label, px + 10, y + 7, { width: pillW - 20 });
      doc.font('Helvetica-Bold').fontSize(14).fillColor(valColor).text(String(val), px + 10, y + 18, { width: pillW - 20 });
    };
    drawPill(left, '#f6f4ef', '#ddd7ca', 'TOTAL ALERTS', products.length, '#1c1916');
    drawPill(left + pillW + 8, '#fdf2f2', '#f4c3c3', 'OUT OF STOCK', outCount, '#9e2a2b');
    drawPill(left + (pillW + 8) * 2, '#fdf6ea', '#f1cc88', 'LOW STOCK', lowCount, '#a65f12');
    y += 50;

    // Table
    const cols = [
      { label: '#', w: 24, align: 'center' },
      { label: 'Product Name', w: 175, align: 'left' },
      { label: 'SKU', w: 72, align: 'left' },
      { label: 'HSN/SAC', w: 62, align: 'center' },
      { label: 'Current Qty', w: 68, align: 'right' },
      { label: 'Min Level', w: 62, align: 'right' },
      { label: 'Status', w: width - (24 + 175 + 72 + 62 + 68 + 62), align: 'center' },
    ];
    const colX = [];
    let acc = left;
    for (const c of cols) {
      colX.push(acc);
      acc += c.w;
    }

    const drawHeader = (hy) => {
      doc.rect(left, hy, width, 22).fillAndStroke('#1a5d45', '#144a37');
      cols.forEach((c, i) => {
        doc.font('Helvetica-Bold').fontSize(8).fillColor('#ffffff')
          .text(c.label, colX[i] + 4, hy + 7, { width: c.w - 8, align: c.align });
      });
      return hy + 22;
    };

    y = drawHeader(y);
    products.forEach((p, idx) => {
      const isOut = Number(p.stock_qty) <= 0;
      const rowH = 22;
      if (y + rowH > doc.page.height - 48) {
        doc.addPage();
        y = drawHeader(28);
      }
      doc.rect(left, y, width, rowH).fillAndStroke(idx % 2 === 0 ? '#ffffff' : '#faf8f4', '#ddd7ca');
      doc.font('Helvetica').fontSize(8).fillColor('#4f4940')
        .text(String(idx + 1), colX[0] + 2, y + 7, { width: cols[0].w - 4, align: 'center' });
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#1c1916')
        .text(String(p.name || ''), colX[1] + 4, y + 7, { width: cols[1].w - 8, ellipsis: true, lineBreak: false });
      doc.font('Helvetica').fontSize(7.5).fillColor('#4f4940')
        .text(String(p.sku || '-'), colX[2] + 4, y + 7, { width: cols[2].w - 8, ellipsis: true, lineBreak: false })
        .text(String(p.hsn_code || '-'), colX[3] + 2, y + 7, { width: cols[3].w - 4, align: 'center' });
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor(isOut ? '#9e2a2b' : '#a65f12')
        .text(`${p.stock_qty} ${p.unit || ''}`, colX[4] + 2, y + 7, { width: cols[4].w - 6, align: 'right' });
      doc.font('Helvetica').fontSize(8).fillColor('#4f4940')
        .text(`${p.min_stock_qty} ${p.unit || ''}`, colX[5] + 2, y + 7, { width: cols[5].w - 6, align: 'right' });

      // Status badge
      const badgeColor = isOut ? '#9e2a2b' : '#a65f12';
      const badgeBg = isOut ? '#fae1e1' : '#f9e7c5';
      doc.roundedRect(colX[6] + 6, y + 4, cols[6].w - 12, 14, 4).fill(badgeBg);
      doc.font('Helvetica-Bold').fontSize(6.8).fillColor(badgeColor)
        .text(isOut ? 'OUT OF STOCK' : 'LOW STOCK', colX[6] + 6, y + 7.5, { width: cols[6].w - 12, align: 'center' });

      y += rowH;
    });

    y += 14;
    doc.font('Helvetica').fontSize(8).fillColor('#6b6357')
      .text(
        'Please restock these items soon, or click the Admin OFF button on your Dashboard to mute alerts for any item.',
        left,
        y,
        { width }
      );
  });
}
