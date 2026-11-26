import { supabase, formatINR, escapeHTML } from "./supabase.js";
import { requireAuth } from "./auth.js";
import { renderAppChrome, isAdminRole, getInstantSidebarContext } from "./permissions.js";

let authCtx = null;
let customers = [];

const ACTION_ICONS = {
  history: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>`,
  edit: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>`,
  trash: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>`,
};

function showAlert(msg, isError = false) {
  const el = document.getElementById("customer-alert");
  el.className = isError ? "alert alert-error" : "alert alert-success";
  el.textContent = msg;
  el.style.display = "block";
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function normalizeDigits(phone) {
  const digits = String(phone || "").replace(/[^0-9]/g, "");
  return digits || null;
}

function getInitials(name) {
  const parts = String(name || "GS").trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return String(name || "GS").slice(0, 2).toUpperCase();
}

function openCustomerModal(cust = null) {
  const modal = document.getElementById("customer-modal");
  document.getElementById("customer-form").reset();
  document.getElementById("edit-cust-id").value = "";

  if (cust) {
    document.getElementById("edit-cust-id").value = cust.id;
    document.getElementById("cust-name").value = cust.full_name;
    document.getElementById("cust-mobile").value = cust.mobile_normalized || "";
    document.getElementById("cust-whatsapp").value = cust.whatsapp_number || "";
    document.getElementById("cust-email").value = cust.email || "";
    document.getElementById("cust-address").value = cust.address || "";
    document.getElementById("cust-form-title").textContent = `Edit Customer: ${cust.full_name}`;
    document.getElementById("save-cust-btn").textContent = "Update Customer";
  } else {
    document.getElementById("cust-form-title").textContent = "Add New Customer";
    document.getElementById("save-cust-btn").textContent = "Save Customer";
  }

  modal.classList.add("open");
}

function closeCustomerModal() {
  document.getElementById("customer-modal").classList.remove("open");
}

async function loadCustomers() {
  const { data, error } = await supabase
    .from("customers")
    .select("*")
    .eq("is_walk_in", false)
    .order("full_name", { ascending: true });

  if (error) throw error;
  customers = data || [];
  renderCustomersTable();
}

function renderCustomersTable() {
  const q = document.getElementById("cust-search").value.trim().toLowerCase();
  const tbody = document.getElementById("customers-tbody");
  const tz = authCtx.shopSettings?.timezone || "Asia/Kolkata";
  const admin = isAdminRole(authCtx.profile);

  const filtered = customers.filter(
    (c) =>
      !q ||
      c.full_name.toLowerCase().includes(q) ||
      (c.mobile_normalized && c.mobile_normalized.includes(q)) ||
      (c.whatsapp_number && c.whatsapp_number.includes(q)) ||
      (c.address && c.address.toLowerCase().includes(q))
  );

  document.getElementById("cust-count-badge").textContent =
    `${filtered.length} ${filtered.length === 1 ? "Customer" : "Customers"}`;

  if (!filtered.length) {
    tbody.innerHTML = `<tr><td colspan="7" class="empty-state">No customers found. Click <strong>+ Add Customer</strong> to create one.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered
    .map((c, idx) => {
      const serial = String(idx + 1).padStart(3, "0");
      const lastDate = c.last_purchase_at
        ? new Date(c.last_purchase_at).toLocaleDateString("en-IN", { timeZone: tz })
        : "—";
      const subLine = c.address || c.email || "Registered Customer";
      const contactPrimary = c.mobile_normalized || c.whatsapp_number || "—";
      const contactSecondary =
        c.whatsapp_number && c.whatsapp_number !== c.mobile_normalized
          ? `WA: ${c.whatsapp_number}`
          : "";

      return `
        <tr>
          <td class="cust-serial">${serial}</td>
          <td>
            <div class="cust-identity-cell">
              <span class="cust-avatar-circle" aria-hidden="true">${escapeHTML(getInitials(c.full_name))}</span>
              <div>
                <div class="cust-name-main">${escapeHTML(c.full_name)}</div>
                <div class="cust-sub-detail">${escapeHTML(subLine)}</div>
              </div>
            </div>
          </td>
          <td>
            <div style="font-weight:600;">${escapeHTML(contactPrimary)}</div>
            ${contactSecondary ? `<div class="cust-sub-detail">${escapeHTML(contactSecondary)}</div>` : ""}
          </td>
          <td><strong>${c.total_purchases}</strong></td>
          <td class="cust-spent-val">${formatINR(c.total_amount_spent)}</td>
          <td>${escapeHTML(lastDate)}</td>
          <td style="text-align:right; white-space:nowrap;">
            <div class="cust-action-group">
              <button type="button" class="cust-icon-btn" data-history-cust="${c.id}" title="Purchase History" aria-label="Purchase History">
                ${ACTION_ICONS.history}
              </button>
              <button type="button" class="cust-icon-btn" data-edit-cust="${c.id}" title="Edit Customer" aria-label="Edit Customer">
                ${ACTION_ICONS.edit}
              </button>
              ${
                admin
                  ? `<button type="button" class="cust-icon-btn danger" data-del-cust="${c.id}" title="Delete Customer" aria-label="Delete Customer">
                      ${ACTION_ICONS.trash}
                    </button>`
                  : ""
              }
            </div>
          </td>
        </tr>`;
    })
    .join("");
}

async function viewCustomerHistory(cust) {
  const section = document.getElementById("cust-history-section");
  const title = document.getElementById("cust-history-title");
  const tbody = document.getElementById("cust-history-tbody");
  const tz = authCtx.shopSettings?.timezone || "Asia/Kolkata";

  title.textContent = `Purchase History – ${cust.full_name} (${formatINR(cust.total_amount_spent)} total)`;
  tbody.innerHTML = `<tr><td colspan="4" class="empty-state">Loading invoices...</td></tr>`;
  section.style.display = "block";
  section.scrollIntoView({ behavior: "smooth" });

  const { data, error } = await supabase
    .from("sales")
    .select("id, invoice_number, sale_date, payment_method, grand_total")
    .eq("customer_id", cust.id)
    .order("sale_date", { ascending: false });

  if (error) {
    tbody.innerHTML = `<tr><td colspan="4" class="empty-state">${escapeHTML(error.message)}</td></tr>`;
    return;
  }

  if (!data?.length) {
    tbody.innerHTML = `<tr><td colspan="4" class="empty-state">No invoices found for this customer.</td></tr>`;
    return;
  }

  tbody.innerHTML = data
    .map(
      (s) => `
      <tr>
        <td><strong>${escapeHTML(s.invoice_number)}</strong></td>
        <td>${escapeHTML(new Date(s.sale_date).toLocaleString("en-IN", { timeZone: tz }))}</td>
        <td>${escapeHTML(s.payment_method)}</td>
        <td><strong>${formatINR(s.grand_total)}</strong></td>
      </tr>`
    )
    .join("");
}

async function init() {
  const instantCtx = getInstantSidebarContext();
  if (instantCtx) {
    renderAppChrome({
      profile: instantCtx.profile,
      shopSettings: instantCtx.shopSettings,
      activePage: "customers.html",
      pageTitle: "Customers",
    });
  }

  authCtx = await requireAuth();
  if (!authCtx) return;

  renderAppChrome({
    profile: authCtx.profile,
    shopSettings: authCtx.shopSettings,
    activePage: "customers.html",
    pageTitle: "Customers",
  });

  await loadCustomers();

  document.getElementById("open-add-customer-btn").addEventListener("click", () => openCustomerModal(null));
  document.getElementById("close-cust-modal").addEventListener("click", closeCustomerModal);
  document.getElementById("cancel-cust-modal").addEventListener("click", closeCustomerModal);

  document.getElementById("customer-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("save-cust-btn");
    btn.disabled = true;

    try {
      const editId = document.getElementById("edit-cust-id").value;
      const fullName = document.getElementById("cust-name").value.trim();
      const mobileNorm = normalizeDigits(document.getElementById("cust-mobile").value);
      const whatsapp = document.getElementById("cust-whatsapp").value.trim() || mobileNorm;
      const email = document.getElementById("cust-email").value.trim() || null;
      const address = document.getElementById("cust-address").value.trim() || null;

      if (!fullName) throw new Error("Customer name is required.");

      const payload = {
        full_name: fullName,
        mobile_normalized: mobileNorm,
        whatsapp_number: whatsapp,
        email,
        address,
      };

      if (editId) {
        const { error } = await supabase.from("customers").update(payload).eq("id", editId);
        if (error) throw error;
        closeCustomerModal();
        showAlert(`Customer "${fullName}" updated.`);
      } else {
        const { error } = await supabase.from("customers").insert({
          shop_id: authCtx.profile.shop_id,
          is_walk_in: false,
          ...payload,
        });
        if (error) {
          if (error.code === "23505") {
            throw new Error("A customer with this mobile number already exists.");
          }
          throw error;
        }
        closeCustomerModal();
        showAlert(`Customer "${fullName}" added.`);
      }

      await loadCustomers();
    } catch (err) {
      closeCustomerModal();
      showAlert(err.message, true);
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById("cust-search").addEventListener("input", renderCustomersTable);
  document.getElementById("close-cust-history").addEventListener("click", () => {
    document.getElementById("cust-history-section").style.display = "none";
  });

  document.getElementById("customers-tbody").addEventListener("click", async (e) => {
    const editBtn = e.target.closest("[data-edit-cust]");
    if (editBtn) {
      const cust = customers.find((x) => x.id === editBtn.dataset.editCust);
      if (cust) openCustomerModal(cust);
      return;
    }

    const histBtn = e.target.closest("[data-history-cust]");
    if (histBtn) {
      const cust = customers.find((x) => x.id === histBtn.dataset.historyCust);
      if (cust) viewCustomerHistory(cust);
      return;
    }

    const delBtn = e.target.closest("[data-del-cust]");
    if (delBtn) {
      const cust = customers.find((x) => x.id === delBtn.dataset.delCust);
      if (!cust) return;
      if (!confirm(`Delete customer "${cust.full_name}"? Past invoices will remain intact.`)) return;

      const { error } = await supabase.from("customers").delete().eq("id", cust.id);
      if (error) {
        showAlert(error.message, true);
        return;
      }
      showAlert(`Customer "${cust.full_name}" deleted.`);
      await loadCustomers();
    }
  });
}

init();