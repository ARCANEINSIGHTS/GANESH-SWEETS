import { supabase, formatINR, formatQty, escapeHTML } from "./supabase.js";
import { requireAuth } from "./auth.js";
import { renderAppChrome, getInstantSidebarContext } from "./permissions.js";

let authCtx = null;
let lastFetchedSales = [];

function showError(msg) {
  const el = document.getElementById("reports-alert");
  el.textContent = msg;
  el.style.display = "block";
}

function toDateInputString(date, timeZone) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function zonedDateToUtcIso(year, month, day, endOfDay, timeZone) {
  const pad = (n) => String(n).padStart(2, "0");
  const targetStr = `${year}-${pad(month)}-${pad(day)}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}`;

  const approxUtc = new Date(`${targetStr}Z`);
  const tzDateStr = approxUtc.toLocaleString("en-US", { timeZone });
  const utcDateStr = approxUtc.toLocaleString("en-US", { timeZone: "UTC" });
  const offsetMs = new Date(tzDateStr).getTime() - new Date(utcDateStr).getTime();

  return new Date(approxUtc.getTime() - offsetMs).toISOString();
}

function parseDateRangeIso(startDateStr, endDateStr, timeZone) {
  let startIso = null;
  let endIso = null;

  if (startDateStr) {
    const [sy, sm, sd] = startDateStr.split("-").map(Number);
    startIso = zonedDateToUtcIso(sy, sm, sd, false, timeZone);
  }
  if (endDateStr) {
    const [ey, em, ed] = endDateStr.split("-").map(Number);
    endIso = zonedDateToUtcIso(ey, em, ed, true, timeZone);
  }

  return { startIso, endIso };
}

async function fetchSaleItemsChunked(saleIds) {
  const chunkSize = 100;
  const allItems = [];

  for (let i = 0; i < saleIds.length; i += chunkSize) {
    const chunk = saleIds.slice(i, i + chunkSize);
    const { data, error } = await supabase
      .from("sale_items")
      .select(
        "product_id, product_name_snapshot, unit_snapshot, quantity, unit_price, purchase_price_snapshot, line_total"
      )
      .in("sale_id", chunk);

    if (error) throw error;
    if (data?.length) allItems.push(...data);
  }

  return allItems;
}

async function runReport() {
  const alertEl = document.getElementById("reports-alert");
  alertEl.style.display = "none";

  const timeZone = authCtx?.shopSettings?.timezone || "Asia/Kolkata";
  const startDate = document.getElementById("rep-start").value;
  const endDate = document.getElementById("rep-end").value;

  if (startDate && endDate && startDate > endDate) {
    showError("Start date cannot be after end date.");
    return;
  }

  const { startIso, endIso } = parseDateRangeIso(startDate, endDate, timeZone);

  try {
    let query = supabase
      .from("sales")
      .select(`
        id, invoice_number, sale_date, subtotal, discount_amount,
        tax_amount, grand_total, payment_method,
        customers ( full_name ),
        profiles ( full_name )
      `)
      .order("sale_date", { ascending: false });

    if (startIso) query = query.gte("sale_date", startIso);
    if (endIso) query = query.lte("sale_date", endIso);

    const { data: sales, error } = await query;
    if (error) throw error;

    lastFetchedSales = sales || [];

    const revenue = lastFetchedSales.reduce((s, r) => s + Number(r.grand_total || 0), 0);
    const totalDiscount = lastFetchedSales.reduce((s, r) => s + Number(r.discount_amount || 0), 0);

    document.getElementById("rep-revenue").textContent = formatINR(revenue);
    document.getElementById("rep-order-count").textContent = `${lastFetchedSales.length} orders`;
    document.getElementById("rep-discount").textContent = formatINR(totalDiscount);

    // Payment breakdown
    const payMap = new Map();
    for (const s of lastFetchedSales) {
      const m = s.payment_method || "Cash";
      const cur = payMap.get(m) || { count: 0, total: 0 };
      cur.count += 1;
      cur.total += Number(s.grand_total || 0);
      payMap.set(m, cur);
    }

    const payTbody = document.getElementById("payment-breakdown-tbody");
    if (!payMap.size) {
      payTbody.innerHTML = `<tr><td colspan="3" class="empty-state">No sales in selected range.</td></tr>`;
    } else {
      payTbody.innerHTML = Array.from(payMap.entries())
        .map(
          ([method, info]) => `
          <tr>
            <td><strong>${escapeHTML(method)}</strong></td>
            <td>${info.count}</td>
            <td><strong>${formatINR(info.total)}</strong></td>
          </tr>`
        )
        .join("");
    }

    // Sale items for gross profit & top selling products
    const saleIds = lastFetchedSales.map((s) => s.id);
    const topTbody = document.getElementById("top-products-tbody");

    if (!saleIds.length) {
      document.getElementById("rep-profit").textContent = formatINR(0);
      topTbody.innerHTML = `<tr><td colspan="3" class="empty-state">No items sold in selected range.</td></tr>`;
      return;
    }

    const items = await fetchSaleItemsChunked(saleIds);

    let grossProfit = 0;
    const prodMap = new Map();

    for (const item of items) {
      const qty = Number(item.quantity || 0);
      const sell = Number(item.unit_price || 0);
      const cost =
        item.purchase_price_snapshot !== null && item.purchase_price_snapshot !== undefined
          ? Number(item.purchase_price_snapshot)
          : null;

      if (cost !== null) {
        grossProfit += (sell - cost) * qty;
      }

      const existing = prodMap.get(item.product_id) || {
        name: item.product_name_snapshot,
        unit: item.unit_snapshot,
        qty: 0,
        revenue: 0,
      };
      existing.qty += qty;
      existing.revenue += Number(item.line_total || 0);
      prodMap.set(item.product_id, existing);
    }

    document.getElementById("rep-profit").textContent = formatINR(grossProfit);

    const topProducts = Array.from(prodMap.values())
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 10);

    if (!topProducts.length) {
      topTbody.innerHTML = `<tr><td colspan="3" class="empty-state">No items sold in selected range.</td></tr>`;
    } else {
      topTbody.innerHTML = topProducts
        .map(
          (p) => `
          <tr>
            <td><strong>${escapeHTML(p.name)}</strong></td>
            <td>${formatQty(p.qty)} ${escapeHTML(p.unit)}</td>
            <td>${formatINR(p.revenue)}</td>
          </tr>`
        )
        .join("");
    }
  } catch (err) {
    console.error("Report generation failed:", err);
    showError(`Failed to generate report: ${err.message || "Unknown error"}`);
  }
}

function exportCsv() {
  if (!lastFetchedSales.length) {
    showError("No sales data to export for the selected range.");
    return;
  }

  const headers = [
    "Invoice Number",
    "Date",
    "Customer",
    "Billed By",
    "Payment Method",
    "Subtotal",
    "Discount",
    "Tax",
    "Grand Total",
  ];

  const escapeCsv = (val) => `"${String(val ?? "").replace(/"/g, '""')}"`;

  const lines = [
    headers.map(escapeCsv).join(","),
    ...lastFetchedSales.map((s) =>
      [
        s.invoice_number,
        s.sale_date,
        s.customers?.full_name || "Walk-In Customer",
        s.profiles?.full_name || "Staff",
        s.payment_method,
        Number(s.subtotal || 0).toFixed(2),
        Number(s.discount_amount || 0).toFixed(2),
        Number(s.tax_amount || 0).toFixed(2),
        Number(s.grand_total || 0).toFixed(2),
      ]
        .map(escapeCsv)
        .join(",")
    ),
  ];

  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "ganesh-sweets-sales-report.csv";
  a.click();
  URL.revokeObjectURL(url);
}

async function init() {
  const instantCtx = getInstantSidebarContext();
  if (instantCtx) {
    renderAppChrome({
      profile: instantCtx.profile,
      shopSettings: instantCtx.shopSettings,
      activePage: "reports.html",
      pageTitle: "Owner Reports & Analytics",
    });
  }

  authCtx = await requireAuth({ adminOnly: true });
  if (!authCtx) return;

  renderAppChrome({
    profile: authCtx.profile,
    shopSettings: authCtx.shopSettings,
    activePage: "reports.html",
    pageTitle: "Owner Reports & Analytics",
  });

  const tz = authCtx.shopSettings?.timezone || "Asia/Kolkata";
  const todayStr = toDateInputString(new Date(), tz);
  document.getElementById("rep-start").value = todayStr;
  document.getElementById("rep-end").value = todayStr;

  document.getElementById("run-report-btn").addEventListener("click", runReport);
  document.getElementById("export-csv-btn").addEventListener("click", exportCsv);

  await runReport();
}

init();