import { logoutUser } from "./auth.js";
import { escapeHTML } from "./supabase.js";

const AUTH_CACHE_KEY = "gs_auth_ctx_v1";

const NAV_ICONS = {
  dashboard: `<svg class="nav-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></svg>`,
  billing: `<svg class="nav-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2.5 3h2l2.4 11.5a1.5 1.5 0 0 0 1.5 1.2h9.6a1.5 1.5 0 0 0 1.4-1.1L21 7H6.2"/></svg>`,
  inventory: `<svg class="nav-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 8.5V15.5a2 2 0 0 1-1 1.73l-7 4a2 2 0 0 1-2 0l-7-4A2 2 0 0 1 3 15.5V8.5a2 2 0 0 1 1-1.73l7-4a2 2 0 0 1 2 0l7 4A2 2 0 0 1 21 8.5Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/></svg>`,
  products: `<svg class="nav-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="m8.5 8.5-3.3-2.2a1 1 0 0 0-1.5.5l-1.2 3a1 1 0 0 0 .5 1.2l3 1.2"/><path d="m15.5 15.5 3.3 2.2a1 1 0 0 0 1.5-.5l1.2-3a1 1 0 0 0-.5-1.2l-3-1.2"/></svg>`,
  customers: `<svg class="nav-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="3.5"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a3.5 3.5 0 0 1 0 6.74"/></svg>`,
  sales: `<svg class="nav-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/><path d="M21 11h-6a2 2 0 0 0 0 4h6v-4Z"/><circle cx="16.5" cy="13" r="0.8" fill="currentColor"/></svg>`,
  reports: `<svg class="nav-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3v18h18"/><path d="m7 15 4-4 3 3 5-6"/><path d="M16 8h3v3"/></svg>`,
  staff: `<svg class="nav-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="10" cy="7" r="3.5"/><path d="M3 20v-1.5a4.5 4.5 0 0 1 4.5-4.5h5a4.5 4.5 0 0 1 4.5 4.5V20"/><circle cx="18.5" cy="10.5" r="2.2"/><path d="M16.5 14.2a3.2 3.2 0 0 1 4 0"/></svg>`,
  settings: `<svg class="nav-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/></svg>`,
  logout: `<svg class="nav-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>`,
};

const ADMIN_MENU = [
  { href: "dashboard.html", label: "Dashboard", icon: NAV_ICONS.dashboard },
  { href: "billing.html", label: "New Sale / Billing", icon: NAV_ICONS.billing },
  { href: "inventory.html", label: "Inventory", icon: NAV_ICONS.inventory },
  { href: "products.html", label: "Products", icon: NAV_ICONS.products },
  { href: "customers.html", label: "Customers", icon: NAV_ICONS.customers },
  { href: "sales.html", label: "Sales History", icon: NAV_ICONS.sales },
  { href: "reports.html", label: "Reports", icon: NAV_ICONS.reports },
  { href: "staff.html", label: "Staff Management", icon: NAV_ICONS.staff },
  { href: "settings.html", label: "Settings", icon: NAV_ICONS.settings },
];

const STAFF_MENU = [
  { href: "dashboard.html", label: "Dashboard", icon: NAV_ICONS.dashboard },
  { href: "billing.html", label: "New Sale / Billing", icon: NAV_ICONS.billing },
  { href: "inventory.html", label: "View Inventory", icon: NAV_ICONS.inventory },
  { href: "customers.html", label: "Customers", icon: NAV_ICONS.customers },
  { href: "sales.html", label: "My Sales History", icon: NAV_ICONS.sales },
];

export function isAdminRole(profile) {
  return profile?.role === "admin";
}

export function getInstantSidebarContext() {
  try {
    const raw = sessionStorage.getItem(AUTH_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.profile
      ? { profile: parsed.profile, shopSettings: parsed.shopSettings || null }
      : null;
  } catch (_) {
    return null;
  }
}

function getUserAvatarInitials(fullName, email) {
  const source = String(fullName || email || "GS").trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return source.slice(0, 2).toUpperCase() || "GS";
}

function ensureFloatingNewBillButton(activePage) {
  let fab = document.getElementById("floating-new-bill-fab");
  if (!fab) {
    fab = document.createElement("a");
    fab.id = "floating-new-bill-fab";
    fab.className = "floating-new-bill-btn";
    fab.href = "billing.html";
    fab.title = "New Bill";
    fab.setAttribute("aria-label", "New Bill");
    fab.innerHTML = `
      <svg class="floating-bill-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M5 3h14a1 1 0 0 1 1 1v17l-2.5-1.5L15 21l-2.5-1.5L10 21l-2.5-1.5L5 21V4a1 1 0 0 1 1-1Z"/>
        <line x1="8.5" y1="8" x2="15.5" y2="8"/>
        <line x1="8.5" y1="12" x2="15.5" y2="12"/>
        <line x1="8.5" y1="16" x2="12.5" y2="16"/>
      </svg>
    `;
    document.body.appendChild(fab);
  }
  fab.style.display = activePage === "billing.html" ? "none" : "inline-flex";
}

function ensureMobileDrawerTrigger(sidebarEl) {
  let mobileBtn = document.getElementById("mobile-menu-btn");
  if (!mobileBtn) {
    mobileBtn = document.createElement("button");
    mobileBtn.type = "button";
    mobileBtn.id = "mobile-menu-btn";
    mobileBtn.className = "floating-mobile-menu-btn";
    mobileBtn.setAttribute("aria-label", "Toggle Menu");
    mobileBtn.textContent = "☰";
    document.body.appendChild(mobileBtn);
  }

  const backdrop = document.getElementById("sidebar-backdrop");
  mobileBtn.onclick = () => {
    sidebarEl?.classList.toggle("open");
    backdrop?.classList.toggle("open");
  };
  if (backdrop) {
    backdrop.onclick = () => {
      sidebarEl?.classList.remove("open");
      backdrop.classList.remove("open");
    };
  }
}

export function renderAppChrome({ profile, activePage }) {
  const menuItems = isAdminRole(profile) ? ADMIN_MENU : STAFF_MENU;
  const roleLabel = isAdminRole(profile) ? "Owner / Admin" : "Cashier / Staff";
  const avatarInitials = getUserAvatarInitials(profile?.full_name, profile?.email);

  const sidebarEl = document.getElementById("app-sidebar");
  if (sidebarEl) {
    sidebarEl.innerHTML = `
      <div class="sidebar-profile-top">
        <span class="user-avatar-circle" aria-hidden="true">${escapeHTML(avatarInitials)}</span>
        <div class="sidebar-profile-meta">
          <div class="sidebar-profile-name">${escapeHTML(profile.full_name)}</div>
          <div class="sidebar-profile-role">${escapeHTML(roleLabel)}</div>
        </div>
      </div>
      <nav class="sidebar-nav" aria-label="Primary Navigation">
        ${menuItems
          .map(
            (item) => `
            <a href="${item.href}" class="nav-link ${item.href === activePage ? "active" : ""}">
              <span class="nav-icon-slot">${item.icon}</span>
              <span>${escapeHTML(item.label)}</span>
            </a>`
          )
          .join("")}
        <button type="button" id="sidebar-logout-btn" class="nav-link logout-btn">
          <span class="nav-icon-slot">${NAV_ICONS.logout}</span>
          <span>Logout</span>
        </button>
      </nav>
    `;
  }

  const topbarEl = document.getElementById("app-topbar");
  if (topbarEl) {
    topbarEl.style.display = "none";
    topbarEl.innerHTML = "";
  }

  ensureMobileDrawerTrigger(sidebarEl);
  ensureFloatingNewBillButton(activePage);

  document.getElementById("sidebar-logout-btn")?.addEventListener("click", logoutUser);
}