import { supabase, escapeHTML } from "./supabase.js";
import { requireAuth } from "./auth.js";
import { renderAppChrome, getInstantSidebarContext } from "./permissions.js";

let authCtx = null;
let staffList = [];

function showAlert(msg, isError = false) {
  const el = document.getElementById("staff-alert");
  el.className = isError ? "alert alert-error" : "alert alert-success";
  el.textContent = msg;
  el.style.display = "block";
}

async function loadStaff() {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name, email, phone, role, is_active, created_at")
    .order("created_at", { ascending: true });

  if (error) {
    showAlert(error.message, true);
    return;
  }

  staffList = data || [];
  renderStaffTable();
}

function renderStaffTable() {
  const tbody = document.getElementById("staff-tbody");
  if (!staffList.length) {
    tbody.innerHTML = `<tr><td colspan="6" class="empty-state">No staff accounts found.</td></tr>`;
    return;
  }

  tbody.innerHTML = staffList
    .map((m) => {
      const isSelf = m.id === authCtx.user.id;
      const roleBadge =
        m.role === "admin"
          ? `<span class="badge badge-orange">Admin</span>`
          : `<span class="badge badge-green">Staff</span>`;
      const statusBadge = m.is_active
        ? `<span class="badge badge-green">Active</span>`
        : `<span class="badge badge-red">Inactive</span>`;

      return `
        <tr>
          <td><strong>${escapeHTML(m.full_name)}</strong> ${isSelf ? "(You)" : ""}</td>
          <td>${escapeHTML(m.email)}</td>
          <td>${escapeHTML(m.phone || "—")}</td>
          <td>${roleBadge}</td>
          <td>${statusBadge}</td>
          <td>
            ${
              isSelf
                ? `<span style="font-size:12px;color:var(--text-muted);">Current session</span>`
                : `<button type="button" class="btn btn-secondary btn-sm" data-toggle-staff="${m.id}" data-next-active="${!m.is_active}">
                    ${m.is_active ? "Deactivate" : "Activate"}
                  </button>`
            }
          </td>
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
      activePage: "staff.html",
      pageTitle: "Staff Management",
    });
  }

  authCtx = await requireAuth({ adminOnly: true });
  if (!authCtx) return;

  renderAppChrome({
    profile: authCtx.profile,
    shopSettings: authCtx.shopSettings,
    activePage: "staff.html",
    pageTitle: "Staff Management",
  });

  await loadStaff();

  document.getElementById("create-staff-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("create-staff-btn");
    btn.disabled = true;

    try {
      const full_name = document.getElementById("staff-name").value.trim();
      const email = document.getElementById("staff-email").value.trim();
      const password = document.getElementById("staff-password").value;
      const phone = document.getElementById("staff-phone").value.trim();
      const role = document.getElementById("staff-role").value;

      const { data, error } = await supabase.functions.invoke("admin-manage-staff", {
        body: { action: "create_staff", full_name, email, password, phone, role },
      });

      if (error) throw new Error(error.message || "Edge function error");
      if (data?.error) throw new Error(data.error);

      document.getElementById("create-staff-form").reset();
      showAlert(`Staff account created for ${full_name} (${email}).`);
      await loadStaff();
    } catch (err) {
      showAlert(
        `${err.message} (Ensure the 'admin-manage-staff' Edge Function is deployed in Supabase.)`,
        true
      );
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById("staff-tbody").addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-toggle-staff]");
    if (!btn) return;

    const staff_id = btn.dataset.toggleStaff;
    const is_active = btn.dataset.nextActive === "true";

    try {
      const { data, error } = await supabase.functions.invoke("admin-manage-staff", {
        body: { action: "update_staff", staff_id, is_active },
      });

      if (error) throw new Error(error.message || "Edge function error");
      if (data?.error) throw new Error(data.error);

      showAlert(`Staff status updated.`);
      await loadStaff();
    } catch (err) {
      showAlert(err.message, true);
    }
  });
}

init();