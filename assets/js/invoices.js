import { supabase, formatINR, formatQty, escapeHTML } from "./supabase.js";

function cleanPhoneForWa(raw) {
  let digits = String(raw || "").replace(/[^0-9]/g, "");
  if (!digits) return "";
  // Default 10-digit Indian numbers to country code 91 when no country prefix is present
  if (digits.length === 10) {
    digits = `91${digits}`;
  }
  return digits;
}

export function buildWhatsAppThankYouMessage({ customerName, invoiceNumber, grandTotal, shopName }) {
  const safeName = (customerName || "Valued Customer").trim();
  const safeShop = (shopName || "Ganesh Sweets").trim();
  const amountText = Number(grandTotal || 0).toFixed(2);

  return [
    `Hello ${safeName}!`,
    "",
    `Thank you for purchasing from ${safeShop}! ❤️`,
    "",
    "We truly appreciate your purchase.",
    "",
    `Your Invoice Number: ${invoiceNumber}`,
    "",
    `Total Amount: ₹${amountText}`,
    "",
    "We hope you enjoy our sweets and bakery products.",
    "",
    "Visit us again soon!",
    "",
    `Thank you, Team ${safeShop}.`,
  ].join("\n");
}

/**
 * Opens WhatsApp Click-to-Chat with pre-filled personalized message.
 * Does not claim automatic delivery.
 */
export function openWhatsAppClickToChat({ phone, message }) {
  const cleaned = cleanPhoneForWa(phone);
  const encoded = encodeURIComponent(message);
  const url = cleaned
    ? `https://wa.me/${cleaned}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
  window.open(url, "_blank", "noopener,noreferrer");
}

/**
 * Optional automated send via WhatsApp Business Cloud API Edge Function.
 */
export async function sendWhatsAppCloudMessage({ phone, message }) {
  const cleaned = cleanPhoneForWa(phone);
  if (!cleaned) {
    throw new Error("Customer WhatsApp or mobile number is required for WhatsApp messaging.");
  }

  const { data, error } = await supabase.functions.invoke("send-whatsapp-cloud", {
    body: { to_phone: cleaned, message },
  });

  if (error) {
    throw new Error(error.message || "Failed to send WhatsApp Cloud message.");
  }

  return data;
}

/**
 * Fetches full sale + items + customer + cashier info by sale ID.
 */
export async function fetchCompleteInvoiceData(saleId) {
  const { data: sale, error: saleErr } = await supabase
    .from("sales")
    .select(`
      id, shop_id, invoice_number, sale_date, subtotal, discount_amount,
      tax_amount, grand_total, payment_method, payment_status,
      customers ( id, full_name, mobile_normalized, whatsapp_number, address, is_walk_in ),
      profiles ( full_name )
    `)
    .eq("id", saleId)
    .single();

  if (saleErr) throw saleErr;

  const { data: items, error: itemsErr } = await supabase
    .from("sale_items")
    .select("id, product_name_snapshot, unit_snapshot, quantity, unit_price, line_total")
    .eq("sale_id", saleId)
    .order("created_at", { ascending: true });

  if (itemsErr) throw itemsErr;

  const { data: shop, error: shopErr } = await supabase
    .from("shop_settings")
    .select("*")
    .eq("id", sale.shop_id)
    .single();

  if (shopErr) throw shopErr;

  return { sale, items: items || [], shop };
}

/**
 * Generates and downloads a PDF invoice using jsPDF.
 */
export function downloadInvoicePdf({ sale, items, shop }) {
  const JsPdfCtor = window.jspdf?.jsPDF;
  if (!JsPdfCtor) {
    throw new Error("PDF generator library (jsPDF) failed to load.");
  }

  const doc = new JsPdfCtor({ unit: "pt", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 40;
  let y = 45;

  const shopName = shop?.shop_name || "GANESH SWEETS";
  const address = shop?.address || "";
  const phone = shop?.contact_phone || "";
  const gstin = shop?.gstin || "";
  const tz = shop?.timezone || "Asia/Kolkata";

  // Header band
  doc.setFillColor(255, 248, 240);
  doc.rect(margin, y - 15, pageWidth - margin * 2, 82, "F");
  doc.setDrawColor(230, 106, 21);
  doc.setLineWidth(1.5);
  doc.line(margin, y - 15, pageWidth - margin, y - 15);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.setTextColor(59, 35, 20);
  doc.text(shopName, margin + 12, y + 6);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(122, 92, 73);
  let headerY = y + 22;
  if (address) {
    doc.text(address, margin + 12, headerY);
    headerY += 13;
  }
  const contactLine = [phone ? `Phone: ${phone}` : "", gstin ? `GSTIN: ${gstin}` : ""]
    .filter(Boolean)
    .join("   |   ");
  if (contactLine) {
    doc.text(contactLine, margin + 12, headerY);
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(230, 106, 21);
  doc.text("TAX / RETAIL INVOICE", pageWidth - margin - 12, y + 6, { align: "right" });

  y += 82;

  // Invoice & Customer metadata
  const custName = sale.customers?.full_name || "Walk-In Customer";
  const custMobile = sale.customers?.mobile_normalized || "—";
  const invoiceDate = new Date(sale.sale_date).toLocaleString("en-IN", { timeZone: tz });

  doc.setFontSize(10);
  doc.setTextColor(59, 35, 20);
  doc.setFont("helvetica", "bold");
  doc.text("Bill To:", margin, y);
  doc.text("Invoice Details:", pageWidth / 2 + 10, y);

  doc.setFont("helvetica", "normal");
  doc.text(`Customer: ${custName}`, margin, y + 15);
  doc.text(`Mobile: ${custMobile}`, margin, y + 29);

  doc.text(`Invoice No: ${sale.invoice_number}`, pageWidth / 2 + 10, y + 15);
  doc.text(`Date: ${invoiceDate}`, pageWidth / 2 + 10, y + 29);
  doc.text(`Payment: ${sale.payment_method} (${sale.payment_status})`, pageWidth / 2 + 10, y + 43);

  y += 65;

  // Table header
  doc.setFillColor(230, 106, 21);
  doc.rect(margin, y, pageWidth - margin * 2, 22, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.text("Item", margin + 8, y + 14);
  doc.text("Qty", pageWidth - margin - 210, y + 14, { align: "right" });
  doc.text("Unit Price", pageWidth - margin - 115, y + 14, { align: "right" });
  doc.text("Amount", pageWidth - margin - 8, y + 14, { align: "right" });

  y += 22;
  doc.setTextColor(59, 35, 20);
  doc.setFont("helvetica", "normal");

  for (const item of items) {
    if (y > 700) {
      doc.addPage();
      y = 50;
    }
    const qtyStr = `${formatQty(item.quantity)} ${item.unit_snapshot}`;
    const unitStr = `Rs. ${Number(item.unit_price).toFixed(2)}`;
    const lineStr = `Rs. ${Number(item.line_total).toFixed(2)}`;

    doc.text(String(item.product_name_snapshot), margin + 8, y + 15);
    doc.text(qtyStr, pageWidth - margin - 210, y + 15, { align: "right" });
    doc.text(unitStr, pageWidth - margin - 115, y + 15, { align: "right" });
    doc.text(lineStr, pageWidth - margin - 8, y + 15, { align: "right" });

    doc.setDrawColor(234, 216, 199);
    doc.line(margin, y + 22, pageWidth - margin, y + 22);
    y += 23;
  }

  y += 14;

  // Totals block
  const totalsXLabel = pageWidth - margin - 170;
  const totalsXVal = pageWidth - margin - 8;

  doc.setFontSize(10);
  doc.text("Subtotal:", totalsXLabel, y);
  doc.text(`Rs. ${Number(sale.subtotal).toFixed(2)}`, totalsXVal, y, { align: "right" });

  y += 16;
  doc.text("Discount:", totalsXLabel, y);
  doc.text(`- Rs. ${Number(sale.discount_amount).toFixed(2)}`, totalsXVal, y, { align: "right" });

  y += 16;
  const gstLabel = shop?.gst_enabled ? `GST (${Number(shop.gst_rate_percent || 0)}%):` : "Tax:";
  doc.text(gstLabel, totalsXLabel, y);
  doc.text(`Rs. ${Number(sale.tax_amount).toFixed(2)}`, totalsXVal, y, { align: "right" });

  y += 20;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(230, 106, 21);
  doc.text("Grand Total:", totalsXLabel, y);
  doc.text(`Rs. ${Number(sale.grand_total).toFixed(2)}`, totalsXVal, y, { align: "right" });

  y += 36;
  doc.setFont("helvetica", "italic");
  doc.setFontSize(10);
  doc.setTextColor(122, 92, 73);
  doc.text(`Thank you for shopping with ${shopName}! Visit us again soon.`, pageWidth / 2, y, {
    align: "center",
  });

  doc.save(`${sale.invoice_number}.pdf`);
}

/**
 * Opens a clean print-ready invoice window.
 */
export function printInvoiceHtml({ sale, items, shop }) {
  const tz = shop?.timezone || "Asia/Kolkata";
  const shopName = escapeHTML(shop?.shop_name || "GANESH SWEETS");
  const address = escapeHTML(shop?.address || "");
  const phone = escapeHTML(shop?.contact_phone || "");
  const gstin = escapeHTML(shop?.gstin || "");
  const custName = escapeHTML(sale.customers?.full_name || "Walk-In Customer");
  const custMobile = escapeHTML(sale.customers?.mobile_normalized || "—");
  const dateText = escapeHTML(new Date(sale.sale_date).toLocaleString("en-IN", { timeZone: tz }));

  const rowsHtml = items
    .map(
      (i) => `
      <tr>
        <td>${escapeHTML(i.product_name_snapshot)}</td>
        <td>${escapeHTML(formatQty(i.quantity))} ${escapeHTML(i.unit_snapshot)}</td>
        <td>${formatINR(i.unit_price)}</td>
        <td>${formatINR(i.line_total)}</td>
      </tr>`
    )
    .join("");

  const win = window.open("", "_blank", "width=760,height=900");
  if (!win) {
    alert("Pop-up blocked. Please allow pop-ups to print the invoice.");
    return;
  }

  win.document.write(`
    <!DOCTYPE html>
    <html>
    <head>
      <title>Invoice ${escapeHTML(sale.invoice_number)} – ${shopName}</title>
      <style>
        body { font-family: Arial, sans-serif; color: #3b2314; padding: 28px; max-width: 720px; margin: 0 auto; }
        .head { background: #fff8f0; border-top: 4px solid #e66a15; padding: 16px; margin-bottom: 18px; }
        .meta { display: flex; justify-content: space-between; margin-bottom: 18px; font-size: 13px; }
        table { width: 100%; border-collapse: collapse; margin-bottom: 18px; font-size: 13px; }
        th, td { border-bottom: 1px solid #ead8c7; padding: 8px; text-align: left; }
        th { background: #fff8f0; }
        .totals { margin-left: auto; width: 260px; font-size: 14px; }
        .totals div { display: flex; justify-content: space-between; padding: 4px 0; }
        .grand { font-weight: bold; font-size: 16px; color: #e66a15; border-top: 1px solid #ead8c7; margin-top: 6px; padding-top: 8px; }
        .thanks { text-align: center; margin-top: 24px; color: #7a5c49; font-size: 13px; }
      </style>
    </head>
    <body>
      <div class="head">
        <h2 style="margin:0 0 6px;">${shopName}</h2>
        <div style="font-size:12px;color:#7a5c49;">${address}${phone ? ` | ${phone}` : ""}${gstin ? ` \vert{} GSTIN: ${gstin}` : ""}</div>
      </div>
      <div class="meta">
        <div><strong>Customer:</strong> ${custName}<br/><strong>Mobile:</strong> ${custMobile}</div>
        <div><strong>Invoice:</strong> ${escapeHTML(sale.invoice_number)}<br/><strong>Date:</strong> ${dateText}<br/><strong>Payment:</strong> ${escapeHTML(sale.payment_method)}</div>
      </div>
      <table>
        <thead><tr><th>Product</th><th>Qty</th><th>Rate</th><th>Total</th></tr></thead>
        <tbody>${rowsHtml}</tbody>
      </table>
      <div class="totals">
        <div><span>Subtotal:</span><span>${formatINR(sale.subtotal)}</span></div>
        <div><span>Discount:</span><span>-${formatINR(sale.discount_amount)}</span></div>
        <div><span>Tax:</span><span>${formatINR(sale.tax_amount)}</span></div>
        <div class="grand"><span>Grand Total:</span><span>${formatINR(sale.grand_total)}</span></div>
      </div>
      <div class="thanks">Thank you for purchasing from ${shopName}! Visit us again soon.</div>
      <script>window.onload = () => { window.print(); };</script>
    </body>
    </html>
  `);
  win.document.close();
}