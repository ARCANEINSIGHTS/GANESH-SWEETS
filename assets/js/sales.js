import { supabase, formatINR, formatQty, escapeHTML } from "./supabase.js";
import { requireAuth } from "./auth.js";
import { renderAppChrome, isAdminRole, getInstantSidebarContext } from "./permissions.js";
import {
  fetchCompleteInvoiceData,
  downloadInvoicePdf,
  printInvoiceHtml,
  buildWhatsAppThankYouMessage,
  openWhatsAppClickToChat,
} from "./invoices.js";

let authCtx = null;
let salesRows = [];
let activeInvoiceData = null;

function showError(msg) {
  const el = document.getElementById("sales-alert");
  el.textContent = msg;
  el.style.display = "block";
}

async function loadSales() {
  document.getElementById("sales-alert").style.display = "none";

  let query = supabase
    .from("sales")
    .select(`
      id, invoice_number, sale_date, subtotal, discount_amount,
      tax_amount, grand_total, payment_method, payment_status, created_by,
      customers ( full_name, mobile_normalized, whatsapp_number ),
      profiles ( full_name )
    `)
    .order("sale_date", { ascending: false })
    .limit(200);

  const method = document.getElementById("sales-payment-filter").value;
  const fromDate = document.getElementById("sales-from-date").value;
  const toDate = document.getElementById("sales-to-date").value;

  if (method) {
    query = query.eq("payment_method", method);
  }
  if (fromDate) {
    query = query.gte("sale_date", `${fromDate}T00:00:00.000Z`);
  }
  if (toDate) {
    query = query.lte("sale_date", `${toDate}T23:59:59.999Z`);
  }

  const { data, error } = await query;
  if (error) {
    showError(error.message);
    return;
  }

  salesRows = data || [];
  renderSalesTable();
}

function renderSalesTable() {
  const q = document.getElementById("sales-search").value.trim().toLowerCase();
  const tbody = document.getElementById("sales-tbody");
  const tz = authCtx.shopSettings?.timezone || "Asia/Kolkata";

  const filtered = salesRows.filter((s) => {
    if (!q) return true;
    const inv = String(s.invoice_number || "").toLowerCase();
    const cust = String(s.customers?.full_name || "Walk-In Customer").toLowerCase();
    const mob = String(s.customers?.mobile_normalized || "").toLowerCase();
    return inv.includes(q) || cust.includes(q) || mob.includes(q);
  });

  const sumAmt = filtered.reduce((acc, s) => acc + Number(s.grand_total || 0), 0);
  document.getElementById("sales-total-badge").textContent =
    `${filtered.length} Invoices • ${formatINR(sumAmt)}`;

  if (!filtered.length) {
    tbody.innerHTML = `<tr><td colspan="7" class="empty-state">No sales records match your filter.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered
    .map((s) => {
      const dt = new Date(s.sale_date).toLocaleString("en-IN", { timeZone: tz });
      return `
        <tr>
          <td><strong>${escapeHTML(s.invoice_number)}</strong></td>
          <td>${escapeHTML(dt)}</td>
          <td>${escapeHTML(s.customers?.full_name || "Walk-In Customer")}</td>
          <td>${escapeHTML(s.profiles?.full_name || "Staff")}</td>
          <td><span class="badge badge-green">${escapeHTML(s.payment_method)}</span></td>
          <td><strong>${formatINR(s.grand_total)}</strong></td>
          <td>
            <button type="button" class="btn btn-secondary btn-sm" data-view-sale="${s.id}">View / PDF</button>
          </td>
        </tr>`;
    })
    .join("");
}

async function openInvoiceDetail(saleId) {
  try {
    const data = await fetchCompleteInvoiceData(saleId);
    activeInvoiceData = data;
    const { sale, items, shop } = data;
    const tz = shop?.timezone || "Asia/Kolkata";

    document.getElementById("inv-detail-title").textContent = `Invoice ${sale.invoice_number}`;
    document.getElementById("inv-detail-meta").innerHTML = `
      <strong>Customer:</strong> ${escapeHTML(sale.customers?.full_name || "Walk-In Customer")}
      &nbsp;|&nbsp;
      <strong>Date:</strong> ${escapeHTML(new Date(sale.sale_date).toLocaleString("en-IN", { timeZone: tz }))}
      &nbsp;|&nbsp;
      <strong>Payment:</strong> ${escapeHTML(sale.payment_method)} (${escapeHTML(sale.payment_status)})
    `;

    document.getElementById("inv-detail-items").innerHTML = items
      .map(
        (i) => `
        <tr>
          <td>${escapeHTML(i.product_name_snapshot)}</td>
          <td>${escapeHTML(formatQty(i.quantity))} ${escapeHTML(i.unit_snapshot)}</td>
          <td>${formatINR(i.unit_price)}</td>
          <td><strong>${formatINR(i.line_total)}</strong></td>
        </tr>`
      )
      .join("");

    document.getElementById("inv-detail-totals").innerHTML = `
      <div class="summary-row"><span>Subtotal</span><strong>${formatINR(sale.subtotal)}</strong></div>
      <div class="summary-row"><span>Discount</span><strong>-${formatINR(sale.discount_amount)}</strong></div>
      <div class="summary-row"><span>Tax</span><strong>${formatINR(sale.tax_amount)}</strong></div>
      <div class="summary-row total"><span>Grand Total</span><span style="color:var(--accent-orange);">${formatINR(sale.grand_total)}</span></div>
    `;

    const panel = document.getElementById("invoice-detail-panel");
    panel.style.display = "block";
    panel.scrollIntoView({ behavior: "smooth" });
  } catch (err) {
    showError(err.message);
  }
}

async function init() {
  const instantCtx = getInstantSidebarContext();
  if (instantCtx) {
    renderAppChrome({
      profile: instantCtx.profile,
      shopSettings: instantCtx.shopSettings,
      activePage: "sales.html",
      pageTitle: isAdminRole(instantCtx.profile) ? "Sales History" : "My Sales History",
    });
  }

  authCtx = await requireAuth();
  if (!authCtx) return;

  const isAdmin = isAdminRole(authCtx.profile);
  renderAppChrome({
    profile: authCtx.profile,
    shopSettings: authCtx.shopSettings,
    activePage: "sales.html",
    pageTitle: isAdmin ? "Sales History" : "My Sales History",
  });

  if (!isAdmin) {
    document.getElementById("sales-list-heading").textContent = "My Sales Invoices";
  }

  document.getElementById("apply-sales-filters").addEventListener("click", loadSales);
  document.getElementById("sales-search").addEventListener("input", renderSalesTable);
  document.getElementById("sales-payment-filter").addEventListener("change", loadSales);

  document.getElementById("sales-tbody").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-view-sale]");
    if (btn) openInvoiceDetail(btn.dataset.viewSale);
  });

  document.getElementById("close-inv-detail").addEventListener("click", () => {
    document.getElementById("invoice-detail-panel").style.display = "none";
    activeInvoiceData = null;
  });

  document.getElementById("detail-pdf-btn").addEventListener("click", () => {
    if (activeInvoiceData) downloadInvoicePdf(activeInvoiceData);
  });

  document.getElementById("detail-print-btn").addEventListener("click", () => {
    if (activeInvoiceData) printInvoiceHtml(activeInvoiceData);
  });

  document.getElementById("detail-wa-btn").addEventListener("click", () => {
    if (!activeInvoiceData) return;
    const { sale, shop } = activeInvoiceData;
    const msg = buildWhatsAppThankYouMessage({
      customerName: sale.customers?.full_name || "Valued Customer",
      invoiceNumber: sale.invoice_number,
      grandTotal: sale.grand_total,
      shopName: shop?.shop_name || "Ganesh Sweets",
    });
    const phone = sale.customers?.whatsapp_number || sale.customers?.mobile_normalized || "";
    openWhatsAppClickToChat({ phone, message: msg });
  });

  await loadSales();
}

init();