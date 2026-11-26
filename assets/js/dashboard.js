import { supabase, formatINR, formatQty, escapeHTML } from "./supabase.js";
import { requireAuth } from "./auth.js";
import { renderAppChrome, isAdminRole, getInstantSidebarContext } from "./permissions.js";

let salesChartInstance = null;

function getDayBoundsInTimezone(timeZone) {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);

  const year = parts.find((p) => p.type === "year")?.value;
  const month = parts.find((p) => p.type === "month")?.value;
  const day = parts.find((p) => p.type === "day")?.value;

  const startLocalApprox = new Date(`${year}-${month}-${day}T00:00:00.000Z`);
  const tzOffsetStr = new Intl.DateTimeFormat("en-US", {
    timeZone,
    timeZoneName: "shortOffset",
  })
    .formatToParts(now)
    .find((p) => p.type === "timeZoneName")?.value || "GMT+0";

  const match = tzOffsetStr.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/i);
  let offsetMinutes = 0;
  if (match) {
    const sign = match[1] === "+" ? 1 : -1;
    const hrs = parseInt(match[2], 10) || 0;
    const mins = parseInt(match[3], 10) || 0;
    offsetMinutes = sign * (hrs * 60 + mins);
  }

  const startUtc = new Date(startLocalApprox.getTime() - offsetMinutes * 60 * 1000);
  const endUtc = new Date(startUtc.getTime() + 24 * 60 * 60 * 1000 - 1);

  return {
    startIso: startUtc.toISOString(),
    endIso: endUtc.toISOString(),
  };
}

function animateNumber(el, targetValue, { isCurrency = false, decimals = 2 } = {}) {
  if (!el) return;
  const endVal = Number(targetValue) || 0;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  if (reduceMotion || endVal === 0) {
    el.textContent = isCurrency ? formatINR(endVal) : String(endVal);
    return;
  }

  const duration = 680;
  const startTime = performance.now();

  function tick(now) {
    const elapsed = now - startTime;
    const progress = Math.min(elapsed / duration, 1);
    const eased = 1 - Math.pow(1 - progress, 3);
    const current = endVal * eased;

    el.textContent = isCurrency
      ? formatINR(current)
      : decimals > 0 && !Number.isInteger(endVal)
      ? current.toFixed(decimals)
      : String(Math.round(current));

    if (progress < 1) {
      requestAnimationFrame(tick);
    } else {
      el.textContent = isCurrency ? formatINR(endVal) : String(endVal);
    }
  }

  requestAnimationFrame(tick);
}

function renderWaveSalesChart(salesRows, timeZone) {
  const canvas = document.getElementById("salesChart");
  if (!canvas || typeof Chart === "undefined") return;

  const hours = Array.from({ length: 13 }, (_, idx) => idx + 9); // 9 AM to 9 PM
  const totalsByHour = new Array(hours.length).fill(0);

  for (const sale of salesRows) {
    const hourStr = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      hour: "2-digit",
      hour12: false,
    }).format(new Date(sale.sale_date));

    const hr = parseInt(hourStr, 10);
    const slotIdx = hours.indexOf(hr);
    if (slotIdx !== -1) {
      totalsByHour[slotIdx] += Number(sale.grand_total || 0);
    } else if (hr < 9) {
      totalsByHour[0] += Number(sale.grand_total || 0);
    } else {
      totalsByHour[totalsByHour.length - 1] += Number(sale.grand_total || 0);
    }
  }

  const labels = hours.map((h) => {
    const suffix = h >= 12 ? "PM" : "AM";
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${h12} ${suffix}`;
  });

  if (salesChartInstance) {
    salesChartInstance.destroy();
  }

  const ctx = canvas.getContext("2d");
  const areaGradient = ctx.createLinearGradient(0, 0, 0, 290);
  areaGradient.addColorStop(0, "rgba(229, 213, 203, 0.72)");
  areaGradient.addColorStop(1, "rgba(242, 238, 234, 0.05)");

  salesChartInstance = new Chart(canvas, {
    type: "line",
    data: {
      labels,
      datasets: [
        {
          label: "Sales",
          data: totalsByHour,
          borderColor: "#926851",
          borderWidth: 2.5,
          tension: 0.42,
          fill: true,
          backgroundColor: areaGradient,
          pointRadius: 2.5,
          pointHoverRadius: 6,
          pointBorderWidth: 2,
          pointBorderColor: "#926851",
          pointBackgroundColor: "#ffffff",
          pointHoverBackgroundColor: "#ffffff",
          pointHoverBorderColor: "#615751",
          pointHoverBorderWidth: 3,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: {
        mode: "nearest",
        axis: "x",
        intersect: false,
      },
      animation: {
        duration: 750,
        easing: "easeOutQuart",
      },
      plugins: {
        legend: {
          display: false,
        },
        tooltip: {
          enabled: true,
          backgroundColor: "#615751",
          titleColor: "#f2eeea",
          bodyColor: "#ffffff",
          titleFont: { size: 11, weight: "600" },
          bodyFont: { size: 12, weight: "700" },
          padding: { top: 6, bottom: 6, left: 12, right: 12 },
          cornerRadius: 16,
          displayColors: false,
          boxPadding: 2,
          caretSize: 5,
          callbacks: {
            label: (context) => `₹${Number(context.parsed.y || 0).toFixed(2)}`,
          },
        },
      },
      scales: {
        x: {
          grid: {
            display: true,
            color: "rgba(186, 175, 165, 0.35)",
            drawTicks: false,
          },
          border: {
            display: false,
          },
          ticks: {
            color: "#615751",
            font: { size: 11, weight: "600" },
            padding: 8,
            maxRotation: 0,
            autoSkip: true,
          },
        },
        y: {
          beginAtZero: true,
          suggestedMax: 100,
          grid: {
            display: false,
          },
          border: {
            display: false,
          },
          ticks: {
            color: "#615751",
            font: { size: 11, weight: "600" },
            padding: 10,
            callback: (val) => `₹${val}`,
          },
        },
      },
    },
  });
}

function renderLowStockTable(products) {
  const tbody = document.getElementById("low-stock-tbody");
  const lowItems = products.filter((p) => Number(p.current_stock) <= Number(p.min_stock_level ?? 15));

  if (!lowItems.length) {
    tbody.innerHTML = `<tr><td colspan="3" class="empty-state">All products have healthy stock levels.</td></tr>`;
    return;
  }

  tbody.innerHTML = lowItems
    .map((p) => {
      const isOut = Number(p.current_stock) <= 0;
      const badgeClass = isOut ? "badge-red" : "badge-orange";
      const statusText = isOut ? "Out of Stock" : "Low Stock";
      return `
        <tr>
          <td><strong>${escapeHTML(p.name)}</strong></td>
          <td>${formatQty(p.current_stock)} ${escapeHTML(p.unit)}</td>
          <td><span class="badge ${badgeClass}">${statusText}</span></td>
        </tr>
      `;
    })
    .join("");
}

async function initDashboard() {
  const instantCtx = getInstantSidebarContext();
  if (instantCtx) {
    renderAppChrome({
      profile: instantCtx.profile,
      shopSettings: instantCtx.shopSettings,
      activePage: "dashboard.html",
      pageTitle: "Dashboard",
    });
  }

  const authCtx = await requireAuth();
  if (!authCtx) return;

  const { user, profile, shopSettings } = authCtx;
  const admin = isAdminRole(profile);
  const timeZone = shopSettings?.timezone || "Asia/Kolkata";

  renderAppChrome({
    profile,
    shopSettings,
    activePage: "dashboard.html",
    pageTitle: "Dashboard",
  });

  if (!admin) {
    document.getElementById("kpi-sales-label").textContent = "My Sales Today";
    document.getElementById("sales-chart-title").textContent = "My Today's Sales Trend";
    document.getElementById("kpi-stock-value-card").style.display = "none";
  }

  const alertBox = document.getElementById("dashboard-alert");

  try {
    const { startIso, endIso } = getDayBoundsInTimezone(timeZone);

    let salesQuery = supabase
      .from("sales")
      .select("id, invoice_number, sale_date, grand_total, payment_method, created_by, customers(full_name)")
      .gte("sale_date", startIso)
      .lte("sale_date", endIso)
      .order("sale_date", { ascending: false });

    if (!admin) {
      salesQuery = salesQuery.eq("created_by", user.id);
    }

    const [salesRes, productsRes, customersRes] = await Promise.all([
      salesQuery,
      supabase
        .from("products")
        .select("id, name, current_stock, selling_price, unit, min_stock_level, is_active")
        .eq("is_active", true)
        .order("name", { ascending: true }),
      supabase
        .from("customers")
        .select("id", { count: "exact", head: true })
        .eq("is_walk_in", false),
    ]);

    if (salesRes.error) throw salesRes.error;
    if (productsRes.error) throw productsRes.error;

    const todaySales = salesRes.data || [];
    const products = productsRes.data || [];

    const totalSalesAmount = todaySales.reduce((sum, row) => sum + Number(row.grand_total || 0), 0);
    const lowStockCount = products.filter(
      (p) => Number(p.current_stock) <= Number(p.min_stock_level ?? 15)
    ).length;

    animateNumber(document.getElementById("kpi-sales-value"), totalSalesAmount, { isCurrency: true });
    document.getElementById("kpi-orders-count").textContent =
      `${todaySales.length} ${todaySales.length === 1 ? "order" : "orders"} today`;
    animateNumber(document.getElementById("kpi-low-stock-count"), lowStockCount, { decimals: 0 });

    if (!customersRes.error && typeof customersRes.count === "number") {
      animateNumber(document.getElementById("kpi-customers-count"), customersRes.count, { decimals: 0 });
    } else {
      document.getElementById("kpi-customers-card").style.display = "none";
    }

    if (admin) {
      const stockValue = products.reduce(
        (sum, p) => sum + Number(p.current_stock || 0) * Number(p.selling_price || 0),
        0
      );
      animateNumber(document.getElementById("kpi-stock-value"), stockValue, { isCurrency: true });
    }

    renderWaveSalesChart(todaySales, timeZone);
    renderLowStockTable(products);
  } catch (err) {
    console.error("Dashboard load error:", err);
    alertBox.textContent = err.message || "Failed to load dashboard metrics.";
    alertBox.style.display = "block";
  }
}

initDashboard();