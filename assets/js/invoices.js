import { supabase, formatINR, formatQty } from "./supabase.js";

const LOGO_CANDIDATE_PATHS = [
  "assets/images/logo.png",
  "assets/images/logo.jpg",
  "assets/images/logo.jpeg",
  "assets/img/logo.png",
  "assets/img/logo.jpg",
  "./assets/images/logo.png",
];

const DEFAULT_SHOP_NAME = "GANESH SWEETS";
const DEFAULT_SHOP_TITLE_CASE = "Ganesh Sweets";
const DEFAULT_SHOP_ADDRESS =
  "Shop 8, Ayesha Complex, Rosvad Patiya, Kim-Mandvi Road, Tadkeshwar";
const DEFAULT_FROM_LINES = [
  "Ms. Saniya Vacchani,",
  "Clerical Worker,",
  "Ganesh Sweets",
];

export function buildWhatsAppThankYouMessage({
  customerName = "Valued Customer",
  invoiceNumber = "",
  grandTotal = 0,
  shopName = DEFAULT_SHOP_NAME,
}) {
  return (
    `Hello ${customerName},\n\n` +
    `Thank you for shopping with ${shopName}! ` +
    `Your invoice ${invoiceNumber} for ${formatINR(grandTotal)} has been generated.\n` +
    `We hope you enjoy your purchase. Visit us again soon!`
  );
}

export function openWhatsAppClickToChat({ phone = "", message = "" }) {
  const cleanPhone = String(phone || "").replace(/[^0-9]/g, "");
  const encodedText = encodeURIComponent(message || "");
  const url = cleanPhone
    ? `https://wa.me/${cleanPhone}?text=${encodedText}`
    : `https://wa.me/?text=${encodedText}`;
  window.open(url, "_blank", "noopener,noreferrer");
}

export async function sendWhatsAppCloudMessage({ phone = "", message = "" }) {
  const { data, error } = await supabase.functions.invoke("send-whatsapp", {
    body: { phone, message },
  });
  if (error) throw new Error(error.message || "Failed to send WhatsApp message.");
  return data;
}

export async function fetchCompleteInvoiceData(saleId) {
  const { data: sale, error: saleError } = await supabase
    .from("sales")
    .select(`
      id, invoice_number, sale_date, subtotal, discount_amount,
      tax_amount, grand_total, payment_method, payment_status, shop_id, created_by,
      customers ( full_name, mobile_normalized, whatsapp_number, email, address ),
      profiles ( full_name, role )
    `)
    .eq("id", saleId)
    .single();

  if (saleError) throw saleError;

  const { data: items, error: itemsError } = await supabase
    .from("sale_items")
    .select("id, product_id, product_name_snapshot, unit_snapshot, quantity, unit_price, line_total")
    .eq("sale_id", saleId)
    .order("id", { ascending: true });

  if (itemsError) throw itemsError;

  let shop = null;
  if (sale.shop_id) {
    const { data: shopById } = await supabase
      .from("shop_settings")
      .select("*")
      .eq("id", sale.shop_id)
      .maybeSingle();
    shop = shopById || null;
  }

  if (!shop) {
    const { data: firstShop } = await supabase
      .from("shop_settings")
      .select("*")
      .limit(1)
      .maybeSingle();
    shop = firstShop || null;
  }

  return {
    sale,
    items: items || [],
    shop,
  };
}

function pdfMoney(amount) {
  const num = Number(amount || 0);
  return `Rs. ${num.toFixed(2)}`;
}

function resolveInvoiceAddress(shop) {
  const raw = String(shop?.address || "").trim();
  if (!raw || raw.toLowerCase().includes("main market road")) {
    return DEFAULT_SHOP_ADDRESS;
  }
  return raw;
}

function resolveFromLines(sale, shop) {
  const customFrom = String(shop?.invoice_from || "").trim();
  if (customFrom) {
    return customFrom
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
  }

  const profileName = String(sale?.profiles?.full_name || "").trim();
  if (profileName && !profileName.toLowerCase().includes("owner")) {
    const roleLabel =
      sale?.profiles?.role === "admin" ? "Owner / Admin," : "Clerical Worker,";
    const storeTitle = shop?.shop_name || DEFAULT_SHOP_TITLE_CASE;
    return [`${profileName},`, roleLabel, storeTitle];
  }

  return [...DEFAULT_FROM_LINES];
}

async function loadLogoImageData(shop) {
  const candidates = [];
  if (shop?.logo_url) candidates.push(shop.logo_url);
  for (const p of LOGO_CANDIDATE_PATHS) {
    if (!candidates.includes(p)) candidates.push(p);
  }

  for (const url of candidates) {
    try {
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.crossOrigin = "anonymous";
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = url;
      });

      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth || img.width || 160;
      canvas.height = img.naturalHeight || img.height || 160;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      return {
        dataUrl: canvas.toDataURL("image/png"),
        format: "PNG",
        resolvedUrl: url,
      };
    } catch (_) {
      // Try next candidate path
    }
  }

  return null;
}

function drawFallbackEmblem(doc, x, y, size) {
  doc.setDrawColor(232, 90, 48);
  doc.setFillColor(255, 248, 244);
  doc.setLineWidth(0.5);
  doc.roundedRect(x, y, size, size, 3, 3, "FD");

  const cx = x + size / 2;

  doc.setDrawColor(232, 145, 118);
  doc.setLineWidth(0.35);
  doc.roundedRect(x + 2.2, y + 2.2, size - 4.4, size - 4.4, 2, 2, "S");

  doc.setFillColor(232, 90, 48);
  doc.circle(cx, y + 6, 1.8, "F");
  doc.circle(cx - 4.2, y + 7.2, 1.1, "F");
  doc.circle(cx + 4.2, y + 7.2, 1.1, "F");

  doc.setDrawColor(217, 78, 40);
  doc.setLineWidth(0.5);
  doc.line(x + 4.5, y + 10.2, x + size - 4.5, y + 10.2);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(217, 78, 40);
  doc.text("GS", cx, y + 16.5, { align: "center" });
}

export async function downloadInvoicePdf(invoiceData) {
  const { sale, items = [], shop = {} } = invoiceData || {};
  const jsPDFCtor = window.jspdf?.jsPDF || window.jsPDF;

  if (!jsPDFCtor) {
    throw new Error("PDF generator (jsPDF) is not loaded on this page.");
  }

  const logoAsset = await loadLogoImageData(shop);

  const doc = new jsPDFCtor({ unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 15;
  const contentWidth = pageWidth - marginX * 2;

  const tz = shop?.timezone || "Asia/Kolkata";
  const shopName = String(shop?.shop_name || DEFAULT_SHOP_NAME).toUpperCase();
  const addressText = resolveInvoiceAddress(shop);
  const formattedDate = sale?.sale_date
    ? new Date(sale.sale_date).toLocaleDateString("en-IN", { timeZone: tz })
    : new Date().toLocaleDateString("en-IN", { timeZone: tz });

  const customerName = sale?.customers?.full_name || "Walk-In Customer";
  const customerPhone =
    sale?.customers?.whatsapp_number || sale?.customers?.mobile_normalized || "";
  const fromLines = resolveFromLines(sale, shop);

  // 1. Header Logo + Title + Address
  const emblemSize = 22;
  if (logoAsset?.dataUrl) {
    try {
      doc.addImage(logoAsset.dataUrl, logoAsset.format, marginX, 14, emblemSize, emblemSize);
    } catch (_) {
      drawFallbackEmblem(doc, marginX, 14, emblemSize);
    }
  } else {
    drawFallbackEmblem(doc, marginX, 14, emblemSize);
  }

  const textStartX = marginX + emblemSize + 5;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.setTextColor(232, 90, 48);
  doc.text(shopName, textStartX, 20.5);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(85, 75, 70);
  const addrLines = doc.splitTextToSize(addressText, contentWidth - emblemSize - 6);
  doc.text(addrLines, textStartX, 26);

  // 2. Date / Billed To / From block
  let y = Math.max(41, 26 + addrLines.length * 4.5 + 4);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(45, 40, 38);
  doc.text("Date:", marginX, y);
  doc.setFont("helvetica", "normal");
  doc.text(formattedDate, marginX + 13, y);

  y += 6.5;
  const leftMetaX = marginX;
  const rightMetaX = marginX + contentWidth * 0.62;

  doc.setFont("helvetica", "bold");
  doc.text("Billed to:", leftMetaX, y);
  doc.text("From:", rightMetaX, y);

  y += 5;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(65, 58, 54);

  const billedLines = [customerName];
  if (customerPhone) billedLines.push(`Mob: ${customerPhone}`);
  if (sale?.invoice_number) billedLines.push(`Inv: ${sale.invoice_number}`);

  doc.text(doc.splitTextToSize(billedLines.join("\n"), 85), leftMetaX, y);
  doc.text(doc.splitTextToSize(fromLines.join("\n"), 65), rightMetaX, y);

  const metaBlockHeight = Math.max(billedLines.length, fromLines.length) * 4.6;
  y += metaBlockHeight + 6;

  // 3. Bordered Table: Sr. No. | ITEM | QTY. | PRICE | TOTAL
  const wSr = 18;
  const wQty = 26;
  const wPrice = 30;
  const wTotal = 32;
  const wItem = contentWidth - (wSr + wQty + wPrice + wTotal);

  const xSr = marginX;
  const xItem = xSr + wSr;
  const xQty = xItem + wItem;
  const xPrice = xQty + wQty;
  const xTotal = xPrice + wPrice;

  const headerHeight = 9.5;
  const rowHeight = 8.5;

  doc.setFillColor(243, 169, 147);
  doc.setDrawColor(145, 85, 65);
  doc.setLineWidth(0.35);
  doc.rect(marginX, y, contentWidth, headerHeight, "FD");

  [xItem, xQty, xPrice, xTotal].forEach((vx) => {
    doc.line(vx, y, vx, y + headerHeight);
  });

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.8);
  doc.setTextColor(35, 28, 25);
  const headerTextY = y + 6.2;
  doc.text("Sr. No.", xSr + wSr / 2, headerTextY, { align: "center" });
  doc.text("ITEM", xItem + 4, headerTextY);
  doc.text("QTY.", xQty + wQty / 2, headerTextY, { align: "center" });
  doc.text("PRICE", xPrice + wPrice - 3, headerTextY, { align: "right" });
  doc.text("TOTAL", xTotal + wTotal - 3, headerTextY, { align: "right" });

  y += headerHeight;

  const minVisualRows = 12;
  const totalRows = Math.max(items.length, minVisualRows);

  doc.setFontSize(9);
  for (let idx = 0; idx < totalRows; idx++) {
    if (y + rowHeight > pageHeight - 52) {
      doc.addPage();
      y = 20;
    }

    doc.setDrawColor(145, 85, 65);
    doc.rect(marginX, y, contentWidth, rowHeight, "S");
    [xItem, xQty, xPrice, xTotal].forEach((vx) => {
      doc.line(vx, y, vx, y + rowHeight);
    });

    const item = items[idx];
    const textY = y + 5.6;

    if (item) {
      doc.setFont("helvetica", "normal");
      doc.setTextColor(50, 44, 40);
      doc.text(String(idx + 1), xSr + wSr / 2, textY, { align: "center" });

      const itemTitle = doc.splitTextToSize(
        String(item.product_name_snapshot || "Item"),
        wItem - 8
      )[0];
      doc.text(itemTitle, xItem + 4, textY);

      const qtyText = `${formatQty(item.quantity)}${
        item.unit_snapshot ? ` ${item.unit_snapshot}` : ""
      }`;
      doc.text(qtyText, xQty + wQty / 2, textY, { align: "center" });

      doc.text(pdfMoney(item.unit_price), xPrice + wPrice - 3, textY, {
        align: "right",
      });
      doc.text(pdfMoney(item.line_total), xTotal + wTotal - 3, textY, {
        align: "right",
      });
    }

    y += rowHeight;
  }

  // TOTAL row
  const totalRowHeight = 9.5;
  doc.setDrawColor(145, 85, 65);
  doc.rect(marginX, y, contentWidth, totalRowHeight, "S");
  doc.line(xTotal, y, xTotal, y + totalRowHeight);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(35, 28, 25);
  doc.text("TOTAL", xTotal - 4, y + 6.2, { align: "right" });
  doc.text(
    pdfMoney(sale?.grand_total ?? sale?.subtotal ?? 0),
    xTotal + wTotal - 3,
    y + 6.2,
    { align: "right" }
  );

  y += totalRowHeight + 4;

  // Accent bar + Payment method
  doc.setFillColor(18, 128, 185);
  doc.rect(marginX, y, 22, 1.4, "F");

  y += 6.5;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.8);
  doc.setTextColor(45, 40, 38);
  doc.text(
    `Payment method: ${sale?.payment_method || "Cash"}${
      sale?.payment_status ? ` (${sale.payment_status})` : ""
    }`,
    marginX,
    y
  );

  // 4. Closing Note & Footer Contact Strip
  const footerLineY = pageHeight - 20;
  const noteStartY = footerLineY - 17;

  doc.setFont("helvetica", "italic");
  doc.setFontSize(9.2);
  doc.setTextColor(125, 118, 114);
  doc.text(
    "This is a computer-generated bill and does not require a signature.",
    marginX,
    noteStartY
  );

  doc.setFont("helvetica", "normal");
  doc.text(
    `Thank you for choosing ${shop?.shop_name || DEFAULT_SHOP_TITLE_CASE},`,
    marginX,
    noteStartY + 5
  );
  doc.text(
    "We hope you enjoy your purchase. Visit us again soon!",
    marginX,
    noteStartY + 10
  );

  doc.setDrawColor(232, 145, 118);
  doc.setLineWidth(0.5);
  doc.line(marginX, footerLineY, pageWidth - marginX, footerLineY);

  const phoneContact = shop?.phone || "+123-456-7890";
  const websiteContact = shop?.website || "www.reallygreatsite.com";
  const emailContact = shop?.email || "contact.ganeshsweets@gmail.com";

  const contactY = footerLineY + 6.5;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.3);
  doc.setTextColor(95, 88, 84);

  const drawFooterBadge = (bx, by, label) => {
    doc.setFillColor(232, 90, 48);
    doc.circle(bx + 2.2, by - 1.2, 2.2, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.5);
    doc.text(label, bx + 2.2, by - 0.3, { align: "center" });
    doc.setTextColor(95, 88, 84);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.3);
  };

  drawFooterBadge(marginX, contactY, "P");
  doc.text(phoneContact, marginX + 6, contactY);

  const col2X = marginX + contentWidth * 0.34;
  drawFooterBadge(col2X, contactY, "W");
  doc.text(websiteContact, col2X + 6, contactY);

  const col3X = marginX + contentWidth * 0.66;
  drawFooterBadge(col3X, contactY, "@");
  doc.text(emailContact, col3X + 6, contactY);

  const filename = `${sale?.invoice_number || "invoice"}.pdf`;
  doc.save(filename);
}

export async function printInvoiceHtml(invoiceData) {
  const { sale, items = [], shop = {} } = invoiceData || {};
  const tz = shop?.timezone || "Asia/Kolkata";
  const shopName = String(shop?.shop_name || DEFAULT_SHOP_NAME).toUpperCase();
  const addressText = resolveInvoiceAddress(shop);
  const fromHtml = resolveFromLines(sale, shop)
    .map((line) => `<div>${line}</div>`)
    .join("");
  const formattedDate = sale?.sale_date
    ? new Date(sale.sale_date).toLocaleDateString("en-IN", { timeZone: tz })
    : new Date().toLocaleDateString("en-IN", { timeZone: tz });

  const logoAsset = await loadLogoImageData(shop);
  const logoHtml = logoAsset?.dataUrl
    ? `<img src="${logoAsset.dataUrl}" alt="${shopName}" style="width:64px;height:64px;object-fit:contain;border-radius:10px;border:1px solid #e89176;background:#fff8f4;padding:4px;" />`
    : `<div class="logo">GS</div>`;

  const minVisualRows = 12;
  const rowsHtml = Array.from({ length: Math.max(items.length, minVisualRows) }, (_, idx) => {
    const item = items[idx];
    if (!item) {
      return `<tr><td>&nbsp;</td><td></td><td></td><td></td><td></td></tr>`;
    }
    return `
      <tr>
        <td style="text-align:center;">${idx + 1}</td>
        <td>${item.product_name_snapshot || ""}</td>
        <td style="text-align:center;">${formatQty(item.quantity)} ${item.unit_snapshot || ""}</td>
        <td style="text-align:right;">${pdfMoney(item.unit_price)}</td>
        <td style="text-align:right;">${pdfMoney(item.line_total)}</td>
      </tr>`;
  }).join("");

  const win = window.open("", "_blank", "width=820,height=1050");
  if (!win) return;

  win.document.write(`
    <!DOCTYPE html>
    <html>
    <head>
      <title>Invoice ${sale?.invoice_number || ""}</title>
      <style>
        body { font-family: Arial, sans-serif; color: #322c28; margin: 28px; }
        .hdr { display: flex; gap: 14px; align-items: flex-start; }
        .logo { width: 64px; height: 64px; border: 2px solid #e85a30; border-radius: 10px; display: flex; align-items: center; justify-content: center; font-weight: 800; color: #e85a30; background: #fff8f4; }
        .brand { color: #e85a30; font-size: 24px; font-weight: 800; margin: 0 0 4px; }
        .addr { font-size: 13px; color: #554b46; max-width: 440px; }
        .meta { display: flex; justify-content: space-between; margin: 18px 0 14px; font-size: 13px; }
        table { width: 100%; border-collapse: collapse; font-size: 13px; }
        th { background: #f3a993; border: 1px solid #915541; padding: 8px; text-align: left; }
        td { border: 1px solid #915541; padding: 7px 8px; }
        .tot-lbl { text-align: right; font-weight: 700; }
        .tot-val { text-align: right; font-weight: 700; }
        .pay { margin-top: 12px; font-weight: 700; font-size: 14px; }
        .note { margin-top: 24px; font-size: 13px; color: #6e6662; }
        .note em { font-style: italic; }
        .ftr { margin-top: 16px; padding-top: 10px; border-top: 2px solid #e89176; display: flex; justify-content: space-between; font-size: 12px; color: #5f5854; }
      </style>
    </head>
    <body>
      <div class="hdr">
        ${logoHtml}
        <div>
          <h1 class="brand">${shopName}</h1>
          <div class="addr">${addressText}</div>
        </div>
      </div>

      <div class="meta">
        <div>
          <div><strong>Date:</strong> ${formattedDate}</div>
          <div style="margin-top:6px;"><strong>Billed to:</strong> ${sale?.customers?.full_name || "Walk-In Customer"}</div>
        </div>
        <div>
          <div><strong>From:</strong></div>
          ${fromHtml}
        </div>
      </div>

      <table>
        <thead>
          <tr>
            <th style="width:65px; text-align:center;">Sr. No.</th>
            <th>ITEM</th>
            <th style="width:110px; text-align:center;">QTY.</th>
            <th style="width:110px; text-align:right;">PRICE</th>
            <th style="width:115px; text-align:right;">TOTAL</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
          <tr>
            <td colspan="4" class="tot-lbl">TOTAL</td>
            <td class="tot-val">${pdfMoney(sale?.grand_total ?? sale?.subtotal ?? 0)}</td>
          </tr>
        </tbody>
      </table>

      <div class="pay">Payment method: ${sale?.payment_method || "Cash"}</div>

      <div class="note">
        <div><em>This is a computer-generated bill and does not require a signature.</em></div>
        <div>Thank you for choosing ${shop?.shop_name || DEFAULT_SHOP_TITLE_CASE},</div>
        <div>We hope you enjoy your purchase. Visit us again soon!</div>
      </div>

      <div class="ftr">
        <span>${shop?.phone || "+123-456-7890"}</span>
        <span>${shop?.website || "www.reallygreatsite.com"}</span>
        <span>${shop?.email || "contact.ganeshsweets@gmail.com"}</span>
      </div>

      <script>window.onload = () => { window.print(); };</script>
    </body>
    </html>
  `);
  win.document.close();
}