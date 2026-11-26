import { supabase } from "./supabase.js";
import { requireAuth } from "./auth.js";
import { renderAppChrome, getInstantSidebarContext } from "./permissions.js";

let authCtx = null;

function showAlert(msg, isError = false) {
  const el = document.getElementById("settings-alert");
  el.className = isError ? "alert alert-error" : "alert alert-success";
  el.textContent = msg;
  el.style.display = "block";
}

async function init() {
  const instantCtx = getInstantSidebarContext();
  if (instantCtx) {
    renderAppChrome({
      profile: instantCtx.profile,
      shopSettings: instantCtx.shopSettings,
      activePage: "settings.html",
      pageTitle: "Shop Settings",
    });
  }

  authCtx = await requireAuth({ adminOnly: true });
  if (!authCtx) return;

  renderAppChrome({
    profile: authCtx.profile,
    shopSettings: authCtx.shopSettings,
    activePage: "settings.html",
    pageTitle: "Shop Settings",
  });

  const s = authCtx.shopSettings;
  document.getElementById("set-shop-name").value = s.shop_name || "";
  document.getElementById("set-phone").value = s.contact_phone || "";
  document.getElementById("set-gstin").value = s.gstin || "";
  document.getElementById("set-timezone").value = s.timezone || "Asia/Kolkata";
  document.getElementById("set-threshold").value = s.default_low_stock_threshold ?? 15;
  document.getElementById("set-gst-rate").value = s.gst_rate_percent ?? 0;
  document.getElementById("set-address").value = s.address || "";
  document.getElementById("set-gst-enabled").checked = Boolean(s.gst_enabled);
  document.getElementById("set-wa-cloud").checked = Boolean(s.whatsapp_cloud_enabled);

  document.getElementById("settings-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("save-settings-btn");
    btn.disabled = true;

    try {
      const updates = {
        shop_name: document.getElementById("set-shop-name").value.trim() || "GANESH SWEETS",
        contact_phone: document.getElementById("set-phone").value.trim(),
        gstin: document.getElementById("set-gstin").value.trim() || null,
        timezone: document.getElementById("set-timezone").value.trim() || "Asia/Kolkata",
        default_low_stock_threshold: Number(document.getElementById("set-threshold").value || 15),
        gst_rate_percent: Number(document.getElementById("set-gst-rate").value || 0),
        address: document.getElementById("set-address").value.trim(),
        gst_enabled: document.getElementById("set-gst-enabled").checked,
        whatsapp_cloud_enabled: document.getElementById("set-wa-cloud").checked,
      };

      const { data, error } = await supabase
        .from("shop_settings")
        .update(updates)
        .eq("id", s.id)
        .select()
        .single();

      if (error) throw error;

      authCtx.shopSettings = data;
      renderAppChrome({
        profile: authCtx.profile,
        shopSettings: authCtx.shopSettings,
        activePage: "settings.html",
        pageTitle: "Shop Settings",
      });
      showAlert("Shop settings saved successfully.");
    } catch (err) {
      showAlert(err.message, true);
    } finally {
      btn.disabled = false;
    }
  });
}

init();