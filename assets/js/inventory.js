import { supabase, formatINR, formatQty, escapeHTML } from "./supabase.js";
import { requireAuth } from "./auth.js";
import { renderAppChrome, isAdminRole, getInstantSidebarContext } from "./permissions.js";

let authCtx = null;
let inventoryProducts = [];
let salesStatsByProduct = new Map();

function showAlert(msg, isError = false) {
  const el = document.getElementById("inventory-alert");
  el.className = isError ? "alert alert-error" : "alert alert-success";
  el.textContent = msg;
  el.style.display = "block";
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function getStockStatus(stock, minLevel) {
  const s = Number(stock);
  const m = Number(minLevel ?? 15);
  if (s <= 0) return { key: "out", label: "Out of Stock", badgeClass: "badge-red" };
  if (s <= m) return { key: "low", label: "Low Stock", badgeClass: "badge-orange" };
  return { key: "normal", label: "In Stock", badgeClass: "badge-green" };
}

function getTodayDateString(timeZone) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function formatExpiryBadge(expiryDate, timeZone) {
  if (!expiryDate) {
    return `<strong>—</strong>`;
  }

  const todayStr = getTodayDateString(timeZone);
  const formatted = new Date(`${expiryDate}T00:00:00`).toLocaleDateString("en-IN", {
    timeZone,
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

  if (expiryDate < todayStr) {
    return `<span class="badge badge-red">Expired • ${escapeHTML(formatted)}</span>`;
  }
  if (expiryDate === todayStr) {
    return `<span class="badge badge-orange">Today • ${escapeHTML(formatted)}</span>`;
  }
  return `<strong>${escapeHTML(formatted)}</strong>`;
}

function getInitials(name) {
  const parts = String(name || "GS").trim().split(/\s+/);
  return ((parts[0]?.[0] || "") + (parts[1]?.[0] || parts[0]?.[1] || "")).toUpperCase() || "GS";
}

async function loadSalesStats() {
  salesStatsByProduct = new Map();
  const { data, error } = await supabase
    .from("sale_items")
    .select("product_id, quantity, line_total");

  if (error) {
    console.warn("Could not load item sales stats:", error.message);
    return;
  }

  for (const row of data || []) {
    const cur = salesStatsByProduct.get(row.product_id) || { unitsSold: 0, revenue: 0 };
    cur.unitsSold += Number(row.quantity || 0);
    cur.revenue += Number(row.line_total || 0);
    salesStatsByProduct.set(row.product_id, cur);
  }
}

async function loadInventory() {
  const { data, error } = await supabase
    .from("products")
    .select(`
      id, name, selling_price, purchase_price, current_stock, unit,
      min_stock_level, expiry_date, image_url, updated_at,
      categories ( name )
    `)
    .eq("is_active", true)
    .order("name", { ascending: true });

  if (error) throw error;
  inventoryProducts = data || [];

  const selectEl = document.getElementById("stock-product-select");
  if (selectEl) {
    selectEl.innerHTML = inventoryProducts
      .map(
        (p) =>
          `<option value="${p.id}">${escapeHTML(p.name)} (Current: ${formatQty(p.current_stock)} ${escapeHTML(p.unit)})</option>`
      )
      .join("");
  }

  renderInventoryList();
}

function renderInventoryList() {
  const query = document.getElementById("inv-search").value.trim().toLowerCase();
  const statusFilter = document.getElementById("inv-status-filter").value;
  const container = document.getElementById("inventory-list-container");
  const tz = authCtx.shopSettings?.timezone || "Asia/Kolkata";
  const isAdmin = isAdminRole(authCtx.profile);

  const rows = inventoryProducts.filter((p) => {
    const status = getStockStatus(p.current_stock, p.min_stock_level);
    const catName = String(p.categories?.name || "Uncategorized").toLowerCase();
    const matchName = !query || p.name.toLowerCase().includes(query) || catName.includes(query);
    const matchStatus = statusFilter === "all" || status.key === statusFilter;
    return matchName && matchStatus;
  });

  if (!rows.length) {
    container.innerHTML = `<div class="card-white empty-state">No matching inventory records.</div>`;
    return;
  }

  container.innerHTML = rows
    .map((p) => {
      const status = getStockStatus(p.current_stock, p.min_stock_level);
      const updated = new Date(p.updated_at).toLocaleDateString("en-IN", { timeZone: tz });
      const stats = salesStatsByProduct.get(p.id) || { unitsSold: 0, revenue: 0 };
      const unit = escapeHTML(p.unit);
      const costText =
        p.purchase_price !== null && p.purchase_price !== undefined
          ? formatINR(p.purchase_price)
          : "—";

      const thumbHtml = p.image_url
        ? `<img src="${escapeHTML(p.image_url)}" alt="${escapeHTML(p.name)}" />`
        : `<span class="inv-thumb-initials">${escapeHTML(getInitials(p.name))}</span>`;

      const priceControlHtml = isAdmin
        ? `
          <div class="inv-price-controls">
            <div class="inv-price-input-wrap">
              <span class="inv-currency-tag">INR</span>
              <input
                type="number"
                step="0.01"
                min="0"
                class="inv-price-input"
                data-price-input="${p.id}"
                value="${Number(p.selling_price).toFixed(2)}"
                aria-label="Selling price for ${escapeHTML(p.name)}"
              />
            </div>
            <button type="button" class="btn btn-secondary btn-sm" data-save-price="${p.id}">Save Price</button>
          </div>`
        : `<div class="inv-stock-readout">${formatINR(p.selling_price)}</div>`;

      return `
        <article class="inv-row-card">
          <div class="inv-thumb-box">${thumbHtml}</div>

          <div>
            <div class="inv-prod-title">${escapeHTML(p.name)}</div>
            <div class="inv-sub-meta">
              Category: <strong>${escapeHTML(p.categories?.name || "Uncategorized")}</strong><br/>
              Unit: <strong>${unit}</strong> • Alert ≤ ${formatQty(p.min_stock_level)} ${unit}<br/>
              Expiry: ${formatExpiryBadge(p.expiry_date, tz)}<br/>
              Updated: ${escapeHTML(updated)}
            </div>
          </div>

          <div>
            <div class="inv-col-label">Sales</div>
            <div class="inv-metric-line"><span>Units sold</span><strong>${formatQty(stats.unitsSold)} ${unit}</strong></div>
            <div class="inv-metric-line"><span>Revenue</span><strong>${formatINR(stats.revenue)}</strong></div>
          </div>

          <div class="inv-stock-box">
            <div class="inv-col-label">Available Stock</div>
            <div class="inv-stock-readout">${formatQty(p.current_stock)} ${unit}</div>
            <div><span class="badge ${status.badgeClass}">${status.label}</span></div>
          </div>

          <div>
            <div class="inv-col-label">Selling Price</div>
            ${priceControlHtml}
          </div>

          <div>
            <div class="inv-col-label">Cost &amp; Value</div>
            <div class="inv-metric-line"><span>Cost price</span><strong>${costText}</strong></div>
            <div class="inv-metric-line"><span>Stock value</span><strong>${formatINR(Number(p.current_stock) * Number(p.selling_price))}</strong></div>
          </div>

          <div class="inv-action-col">
            ${
              isAdmin
                ? `<button type="button" class="btn btn-primary btn-sm" data-quick-stock="${p.id}">+ Add Stock</button>`
                : `<span class="badge badge-orange">${unit}</span>`
            }
          </div>
        </article>`;
    })
    .join("");
}

async function loadStockMovements() {
  const { data, error } = await supabase
    .from("stock_movements")
    .select(`
      id, movement_type, quantity, previous_stock, new_stock, notes, created_at,
      products ( name, unit ),
      profiles ( full_name )
    `)
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) throw error;

  const tbody = document.getElementById("movements-tbody");
  if (!tbody) return;

  const tz = authCtx.shopSettings?.timezone || "Asia/Kolkata";
  const movements = data || [];

  if (!movements.length) {
    tbody.innerHTML = `<tr><td colspan="8" class="empty-state">No stock movements recorded yet.</td></tr>`;
    return;
  }

  tbody.innerHTML = movements
    .map((m) => {
      const dt = new Date(m.created_at).toLocaleString("en-IN", { timeZone: tz });
      const isSale = m.movement_type === "sale";
      const typeLabel =
        m.movement_type === "sale"
          ? `<span class="badge badge-orange">Sale Deduction</span>`
          : m.movement_type === "stock_in"
          ? `<span class="badge badge-green">Stock Added</span>`
          : `<span class="badge badge-green">${escapeHTML(m.movement_type)}</span>`;
      const deltaPrefix = isSale ? "-" : "+";
      const unit = escapeHTML(m.products?.unit || "");

      return `
        <tr>
          <td>${escapeHTML(dt)}</td>
          <td><strong>${escapeHTML(m.products?.name || "Product")}</strong></td>
          <td>${typeLabel}</td>
          <td>${formatQty(m.previous_stock)} ${unit}</td>
          <td><strong>${deltaPrefix}${formatQty(m.quantity)} ${unit}</strong></td>
          <td><strong>${formatQty(m.new_stock)} ${unit}</strong></td>
          <td>${escapeHTML(m.profiles?.full_name || "Staff")}</td>
          <td>${escapeHTML(m.notes || "—")}</td>
        </tr>`;
    })
    .join("");
}

async function init() {
  const instantCtx = getInstantSidebarContext();
  if (instantCtx) {
    renderAppChrome({
      profile: instantCtx.profile,
      shopSettings: instantCtx.shopSettings,
      activePage: "inventory.html",
      pageTitle: isAdminRole(instantCtx.profile) ? "Inventory Management" : "View Inventory",
    });
  }

  authCtx = await requireAuth();
  if (!authCtx) return;

  renderAppChrome({
    profile: authCtx.profile,
    shopSettings: authCtx.shopSettings,
    activePage: "inventory.html",
    pageTitle: isAdminRole(authCtx.profile) ? "Inventory Management" : "View Inventory",
  });

  if (isAdminRole(authCtx.profile)) {
    document.getElementById("add-stock-section").style.display = "block";
    document.getElementById("add-stock-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = document.getElementById("add-stock-btn");
      btn.disabled = true;

      try {
        const productId = document.getElementById("stock-product-select").value;
        const addedQty = Number(document.getElementById("stock-add-qty").value);
        const notes = document.getElementById("stock-add-notes").value.trim();

        const { data, error } = await supabase.rpc("add_stock", {
          p_product_id: productId,
          p_added_quantity: addedQty,
          p_notes: notes || null,
        });

        if (error) throw error;

        document.getElementById("add-stock-form").reset();
        showAlert(
          `Added ${formatQty(data.added_quantity)} to ${data.product_name}. New stock: ${formatQty(data.new_stock)}.`
        );
        await loadInventory();
        await loadStockMovements();
      } catch (err) {
        showAlert(err.message, true);
      } finally {
        btn.disabled = false;
      }
    });
  }

  document.getElementById("inventory-list-container").addEventListener("click", async (e) => {
    const quickStockBtn = e.target.closest("[data-quick-stock]");
    if (quickStockBtn) {
      const prodId = quickStockBtn.dataset.quickStock;
      const selectEl = document.getElementById("stock-product-select");
      if (selectEl) selectEl.value = prodId;
      document.getElementById("add-stock-section")?.scrollIntoView({ behavior: "smooth" });
      document.getElementById("stock-add-qty")?.focus();
      return;
    }

    const savePriceBtn = e.target.closest("[data-save-price]");
    if (savePriceBtn) {
      const prodId = savePriceBtn.dataset.savePrice;
      const input = document.querySelector(`[data-price-input="${prodId}"]`);
      const nextPrice = Number(input?.value);

      if (Number.isNaN(nextPrice) || nextPrice < 0) {
        showAlert("Please enter a valid selling price (₹).", true);
        return;
      }

      savePriceBtn.disabled = true;
      try {
        const { data, error } = await supabase
          .from("products")
          .update({ selling_price: nextPrice })
          .eq("id", prodId)
          .select("id, name, selling_price")
          .single();

        if (error) throw error;
        showAlert(`Updated selling price for "${data.name}" to ${formatINR(data.selling_price)}.`);
        await loadInventory();
      } catch (err) {
        showAlert(err.message, true);
      } finally {
        savePriceBtn.disabled = false;
      }
    }
  });

  document.getElementById("inv-search").addEventListener("input", renderInventoryList);
  document.getElementById("inv-status-filter").addEventListener("change", renderInventoryList);

  await Promise.all([loadSalesStats(), loadInventory(), loadStockMovements()]);
}

init();