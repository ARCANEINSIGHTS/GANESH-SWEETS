import { supabase, formatINR, formatQty, escapeHTML } from "./supabase.js";
import { requireAuth } from "./auth.js";
import { renderAppChrome, getInstantSidebarContext } from "./permissions.js";
import {
  buildWhatsAppThankYouMessage,
  openWhatsAppClickToChat,
  sendWhatsAppCloudMessage,
  fetchCompleteInvoiceData,
  downloadInvoicePdf,
  printInvoiceHtml,
} from "./invoices.js";

let authCtx = null;
let categories = [];
let products = [];
let customers = [];
let selectedCategoryId = "";
let customerMode = "existing";
let cart = []; // [{ product, quantity }]
let isSubmitting = false;
let lastCompletedInvoiceData = null;
let lastCompletedCustomerPhone = "";

function showError(msg) {
  const el = document.getElementById("billing-alert");
  el.textContent = msg;
  el.style.display = "block";
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function clearError() {
  document.getElementById("billing-alert").style.display = "none";
}

function getInitials(name) {
  const parts = String(name || "GS").trim().split(/\s+/);
  return ((parts[0]?.[0] || "") + (parts[1]?.[0] || parts[0]?.[1] || "")).toUpperCase() || "GS";
}

async function loadCategories() {
  const { data, error } = await supabase
    .from("categories")
    .select("id, name")
    .order("name", { ascending: true });

  if (error) {
    console.warn("Could not load categories:", error.message);
    return;
  }
  categories = data || [];
  renderCategoryStrip();
}

function renderCategoryStrip() {
  const strip = document.getElementById("pos-category-strip");
  const allBtn = `<button type="button" class="pos-cat-btn ${!selectedCategoryId ? "active" : ""}" data-pos-cat="">All Menu</button>`;
  const catBtns = categories
    .map(
      (c) =>
        `<button type="button" class="pos-cat-btn ${selectedCategoryId === c.id ? "active" : ""}" data-pos-cat="${c.id}">${escapeHTML(c.name)}</button>`
    )
    .join("");
  strip.innerHTML = `${allBtn}${catBtns}`;
}

async function loadProducts() {
  const { data, error } = await supabase
    .from("products")
    .select("id, name, category_id, selling_price, current_stock, unit, min_stock_level, image_url, categories ( name )")
    .eq("is_active", true)
    .order("name", { ascending: true });

  if (error) throw error;
  products = data || [];
  renderProductGrid();
}

async function loadCustomers() {
  const { data, error } = await supabase
    .from("customers")
    .select("id, full_name, mobile_normalized, whatsapp_number")
    .eq("is_walk_in", false)
    .order("full_name", { ascending: true });

  if (error) throw error;
  customers = data || [];
  renderCustomerDropdown();
}

function renderCustomerDropdown() {
  const q = document.getElementById("search-existing-cust").value.trim().toLowerCase();
  const select = document.getElementById("existing-cust-select");

  const filtered = customers.filter(
    (c) =>
      !q ||
      c.full_name.toLowerCase().includes(q) ||
      (c.mobile_normalized && c.mobile_normalized.includes(q))
  );

  if (!filtered.length) {
    select.innerHTML = `<option value="">No matching customers</option>`;
    return;
  }

  select.innerHTML = filtered
    .map(
      (c) =>
        `<option value="${c.id}">${escapeHTML(c.full_name)}${
          c.mobile_normalized ? ` (${escapeHTML(c.mobile_normalized)})` : ""
        }</option>`
    )
    .join("");
}

function renderProductGrid() {
  const q = document.getElementById("pos-product-search").value.trim().toLowerCase();
  const gridEl = document.getElementById("pos-product-grid");

  const filtered = products.filter((p) => {
    const matchSearch = !q || p.name.toLowerCase().includes(q);
    const matchCat = !selectedCategoryId || p.category_id === selectedCategoryId;
    return matchSearch && matchCat;
  });

  if (!filtered.length) {
    gridEl.innerHTML = `<div class="empty-state" style="grid-column:1/-1;">No products found.</div>`;
    return;
  }

  gridEl.innerHTML = filtered
    .map((p) => {
      const stock = Number(p.current_stock);
      const minLvl = Number(p.min_stock_level ?? 15);
      const isOut = stock <= 0;
      const isLow = !isOut && stock <= minLvl;
      const inCart = cart.some((item) => item.product.id === p.id);

      const stockLabel = isOut
        ? `<span class="pos-item-stock out">Out of stock</span>`
        : isLow
        ? `<span class="pos-item-stock low">${formatQty(stock)} ${escapeHTML(p.unit)} left</span>`
        : `<span class="pos-item-stock">${formatQty(stock)} ${escapeHTML(p.unit)} available</span>`;

      const media = p.image_url
        ? `<img src="${escapeHTML(p.image_url)}" alt="${escapeHTML(p.name)}" />`
        : `<div class="pos-item-initials">${escapeHTML(getInitials(p.name))}</div>`;

      return `
        <article
          class="pos-item-card ${isOut ? "is-out" : ""} ${inCart ? "in-cart" : ""}"
          data-pos-card="${p.id}"
        >
          <div class="pos-item-img-wrap">${media}</div>
          <div>
            <h3 class="pos-item-title">${escapeHTML(p.name)}</h3>
            <div class="pos-item-bottom">
              ${stockLabel}
              <span class="pos-item-price">${formatINR(p.selling_price)}</span>
            </div>
          </div>
        </article>`;
    })
    .join("");
}

function addToCart(productId, qtyToAdd = 1) {
  clearError();
  const prod = products.find((p) => p.id === productId);
  if (!prod) return;

  const avail = Number(prod.current_stock);
  if (avail <= 0) {
    showError(`"${prod.name}" is out of stock.`);
    return;
  }

  const existing = cart.find((item) => item.product.id === productId);
  const nextQty = (existing ? existing.quantity : 0) + qtyToAdd;

  if (nextQty > avail) {
    showError(`Cannot exceed available stock (${formatQty(avail)} ${prod.unit}) for "${prod.name}".`);
    return;
  }

  if (existing) {
    existing.quantity = Number(nextQty.toFixed(3));
  } else {
    cart.push({ product: prod, quantity: Number(qtyToAdd) });
  }

  renderCartAndTotals();
  renderProductGrid();
}

function updateCartQty(productId, newQty) {
  clearError();
  const idx = cart.findIndex((item) => item.product.id === productId);
  if (idx === -1) return;

  const qty = Number(newQty);
  if (Number.isNaN(qty) || qty <= 0) {
    cart.splice(idx, 1);
    renderCartAndTotals();
    renderProductGrid();
    return;
  }

  const avail = Number(cart[idx].product.current_stock);
  if (qty > avail) {
    showError(
      `Only ${formatQty(avail)} ${cart[idx].product.unit} available for "${cart[idx].product.name}".`
    );
    renderCartAndTotals();
    return;
  }

  cart[idx].quantity = Number(qty.toFixed(3));
  renderCartAndTotals();
  renderProductGrid();
}

function renderCartAndTotals() {
  const container = document.getElementById("cart-items-container");

  if (!cart.length) {
    container.innerHTML = `<div class="empty-state">No products added yet. Click a product card to add.</div>`;
  } else {
    container.innerHTML = cart
      .map((item) => {
        const lineTotal = item.quantity * Number(item.product.selling_price);
        const thumb = item.product.image_url
          ? `<img src="${escapeHTML(item.product.image_url)}" alt="" />`
          : escapeHTML(getInitials(item.product.name));

        return `
          <div class="pos-cart-card">
            <div class="pos-cart-thumb">${thumb}</div>
            <div class="pos-cart-info">
              <div class="pos-cart-name">${escapeHTML(item.product.name)}</div>
              <div class="pos-cart-sub">${formatINR(item.product.selling_price)} × ${formatQty(item.quantity)} ${escapeHTML(item.product.unit)}</div>
              <div class="pos-cart-line-total">${formatINR(lineTotal)}</div>
            </div>
            <div class="qty-controls">
              <button type="button" class="qty-btn" data-dec="${item.product.id}">-</button>
              <input type="number" step="0.1" min="0.01" class="qty-input" data-qty-input="${item.product.id}" value="${item.quantity}" />
              <button type="button" class="qty-btn" data-inc="${item.product.id}">+</button>
            </div>
            <button type="button" class="pos-remove-btn" data-rm="${item.product.id}" title="Remove item">🗑</button>
          </div>`;
      })
      .join("");
  }

  const totalLineCount = cart.length;
  document.getElementById("pos-cart-count-badge").textContent =
    `${totalLineCount} ${totalLineCount === 1 ? "item" : "items"}`;
  document.getElementById("sum-items-label").textContent =
    `Total (${totalLineCount} ${totalLineCount === 1 ? "item" : "items"})`;

  const subtotal = cart.reduce((sum, item) => sum + item.quantity * Number(item.product.selling_price), 0);
  const rawDiscount = Number(document.getElementById("discount-input").value || 0);
  const discount = Math.min(Math.max(rawDiscount, 0), subtotal);

  const gstEnabled = Boolean(authCtx.shopSettings?.gst_enabled);
  const gstRate = Number(authCtx.shopSettings?.gst_rate_percent || 0);
  const tax = gstEnabled && gstRate > 0 ? Number((((subtotal - discount) * gstRate) / 100).toFixed(2)) : 0;
  const grandTotal = Number((subtotal - discount + tax).toFixed(2));

  document.getElementById("sum-tax-label").textContent =
    gstEnabled && gstRate > 0 ? `GST (${gstRate}%)` : "Tax";
  document.getElementById("sum-subtotal").textContent = formatINR(subtotal);
  document.getElementById("sum-discount").textContent = `-${formatINR(discount)}`;
  document.getElementById("sum-tax").textContent = formatINR(tax);
  document.getElementById("sum-grand-total").textContent = formatINR(grandTotal);
}

function buildCustomerPayload() {
  if (customerMode === "existing") {
    const custId = document.getElementById("existing-cust-select").value;
    if (!custId) throw new Error("Please select an existing customer or switch to New / Walk-In.");
    const found = customers.find((c) => c.id === custId);
    return {
      payload: { mode: "existing", customer_id: custId },
      displayName: found?.full_name || "Customer",
      phone: found?.whatsapp_number || found?.mobile_normalized || "",
    };
  }

  if (customerMode === "new") {
    const name = document.getElementById("new-cust-name").value.trim();
    const mobile = document.getElementById("new-cust-mobile").value.trim();
    const whatsapp = document.getElementById("new-cust-whatsapp").value.trim();
    if (!name) throw new Error("Please enter the new customer's name.");

    const cleanMobile = mobile.replace(/[^0-9]/g, "") || null;
    const cleanWhatsapp = (whatsapp || mobile).replace(/[^0-9]/g, "") || null;

    return {
      payload: {
        mode: "new",
        full_name: name,
        name: name,
        mobile: cleanMobile,
        mobile_normalized: cleanMobile,
        whatsapp: cleanWhatsapp,
        whatsapp_number: cleanWhatsapp,
      },
      displayName: name,
      phone: cleanWhatsapp || cleanMobile || "",
    };
  }

  return {
    payload: { mode: "walk_in" },
    displayName: "Walk-In Customer",
    phone: "",
  };
}

async function handleCompleteSale() {
  if (isSubmitting) return;
  clearError();

  if (!cart.length) {
    showError("Please add at least one product to the bill.");
    return;
  }

  let custInfo;
  try {
    custInfo = buildCustomerPayload();
  } catch (err) {
    showError(err.message);
    return;
  }

  const discount = Number(document.getElementById("discount-input").value || 0);
  const paymentMethod = document.getElementById("payment-method").value;

  isSubmitting = true;
  const btn = document.getElementById("complete-sale-btn");
  btn.disabled = true;
  btn.textContent = "Completing Sale...";

  try {
    const itemsPayload = cart.map((c) => ({
      product_id: c.product.id,
      quantity: c.quantity,
    }));

    const { data, error } = await supabase.rpc("complete_sale", {
      p_items: itemsPayload,
      p_customer: custInfo.payload,
      p_discount_amount: discount,
      p_payment_method: paymentMethod,
      p_payment_status: "Paid",
    });

    if (error) throw error;

    const invoiceData = await fetchCompleteInvoiceData(data.sale_id);
    lastCompletedInvoiceData = invoiceData;
    lastCompletedCustomerPhone =
      invoiceData.sale.customers?.whatsapp_number ||
      invoiceData.sale.customers?.mobile_normalized ||
      custInfo.phone ||
      "";

    const shopName = authCtx.shopSettings?.shop_name || "GANESH SWEETS";
    const resolvedCustName = invoiceData.sale.customers?.full_name || custInfo.displayName;

    document.getElementById("pos-draft-ref").textContent = `#${data.invoice_number}`;
    document.getElementById("post-sale-summary").textContent =
      `Invoice ${data.invoice_number} for ${resolvedCustName} — Grand Total: ${formatINR(data.grand_total)}`;

    document.getElementById("wa-message-preview").value = buildWhatsAppThankYouMessage({
      customerName: resolvedCustName,
      invoiceNumber: data.invoice_number,
      grandTotal: data.grand_total,
      shopName,
    });

    if (authCtx.shopSettings?.whatsapp_cloud_enabled) {
      document.getElementById("btn-wa-cloud").style.display = "inline-flex";
    }

    document.getElementById("post-sale-panel").style.display = "block";

    cart = [];
    document.getElementById("discount-input").value = "0";
    renderCartAndTotals();
    await Promise.all([loadProducts(), loadCustomers()]);
  } catch (err) {
    showError(err.message || "Failed to complete sale.");
  } finally {
    isSubmitting = false;
    btn.disabled = false;
    btn.textContent = "Continue to Payment & Complete Sale";
  }
}

async function init() {
  const instantCtx = getInstantSidebarContext();
  if (instantCtx) {
    renderAppChrome({
      profile: instantCtx.profile,
      shopSettings: instantCtx.shopSettings,
      activePage: "billing.html",
      pageTitle: "New Sale / Billing",
    });
  }

  authCtx = await requireAuth();
  if (!authCtx) return;

  renderAppChrome({
    profile: authCtx.profile,
    shopSettings: authCtx.shopSettings,
    activePage: "billing.html",
    pageTitle: "New Sale / Billing",
  });

  // Customer mode tabs
  document.getElementById("customer-mode-tabs").addEventListener("click", (e) => {
    const tab = e.target.closest(".customer-tab-btn");
    if (!tab) return;
    customerMode = tab.dataset.mode;

    document.querySelectorAll(".customer-tab-btn").forEach((b) => b.classList.remove("active"));
    tab.classList.add("active");

    document.getElementById("pane-existing").style.display = customerMode === "existing" ? "block" : "none";
    document.getElementById("pane-new").style.display = customerMode === "new" ? "block" : "none";
    document.getElementById("pane-walk_in").style.display = customerMode === "walk_in" ? "block" : "none";
  });

  // Category strip filter
  document.getElementById("pos-category-strip").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-pos-cat]");
    if (!btn) return;
    selectedCategoryId = btn.dataset.posCat;
    renderCategoryStrip();
    renderProductGrid();
  });

  document.getElementById("search-existing-cust").addEventListener("input", renderCustomerDropdown);
  document.getElementById("pos-product-search").addEventListener("input", renderProductGrid);
  document.getElementById("pos-search-btn").addEventListener("click", renderProductGrid);

  // Clicking a product card adds it to the cart
  document.getElementById("pos-product-grid").addEventListener("click", (e) => {
    const card = e.target.closest("[data-pos-card]");
    if (!card || card.classList.contains("is-out")) return;
    addToCart(card.dataset.posCard, 1);
  });

  document.getElementById("clear-cart-btn").addEventListener("click", () => {
    cart = [];
    renderCartAndTotals();
    renderProductGrid();
  });

  document.getElementById("cart-items-container").addEventListener("click", (e) => {
    const inc = e.target.closest("[data-inc]");
    if (inc) {
      const item = cart.find((x) => x.product.id === inc.dataset.inc);
      if (item) updateCartQty(item.product.id, item.quantity + 1);
      return;
    }

    const dec = e.target.closest("[data-dec]");
    if (dec) {
      const item = cart.find((x) => x.product.id === dec.dataset.dec);
      if (item) updateCartQty(item.product.id, item.quantity - 1);
      return;
    }

    const rm = e.target.closest("[data-rm]");
    if (rm) {
      updateCartQty(rm.dataset.rm, 0);
    }
  });

  document.getElementById("cart-items-container").addEventListener("change", (e) => {
    const input = e.target.closest("[data-qty-input]");
    if (input) {
      updateCartQty(input.dataset.qtyInput, input.value);
    }
  });

  document.getElementById("discount-input").addEventListener("input", renderCartAndTotals);
  document.getElementById("complete-sale-btn").addEventListener("click", handleCompleteSale);

  // Post-sale actions
  document.getElementById("btn-download-pdf").addEventListener("click", () => {
    if (!lastCompletedInvoiceData) return;
    downloadInvoicePdf(lastCompletedInvoiceData);
  });

  document.getElementById("btn-print-invoice").addEventListener("click", () => {
    if (!lastCompletedInvoiceData) return;
    printInvoiceHtml(lastCompletedInvoiceData);
  });

  document.getElementById("btn-send-wa").addEventListener("click", () => {
    const message = document.getElementById("wa-message-preview").value.trim();
    openWhatsAppClickToChat({ phone: lastCompletedCustomerPhone, message });
  });

  document.getElementById("btn-wa-cloud").addEventListener("click", async () => {
    try {
      const message = document.getElementById("wa-message-preview").value.trim();
      await sendWhatsAppCloudMessage({ phone: lastCompletedCustomerPhone, message });
      alert("WhatsApp Cloud API message sent.");
    } catch (err) {
      showError(err.message);
    }
  });

  document.getElementById("btn-new-bill").addEventListener("click", () => {
    document.getElementById("post-sale-panel").style.display = "none";
    document.getElementById("pos-draft-ref").textContent = "NEW BILL";
    document.getElementById("new-cust-name").value = "";
    document.getElementById("new-cust-mobile").value = "";
    document.getElementById("new-cust-whatsapp").value = "";
    lastCompletedInvoiceData = null;
  });

  await Promise.all([loadCategories(), loadProducts(), loadCustomers()]);
  renderCartAndTotals();
}

init();