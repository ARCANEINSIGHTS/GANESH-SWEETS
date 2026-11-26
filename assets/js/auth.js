import { supabase } from "./supabase.js";

const AUTH_CACHE_KEY = "gs_auth_ctx_v1";
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

function readCachedAuth(userId) {
  try {
    const raw = sessionStorage.getItem(AUTH_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed.userId === userId &&
      parsed.profile &&
      parsed.shopSettings &&
      Date.now() - parsed.ts < CACHE_TTL_MS
    ) {
      return { profile: parsed.profile, shopSettings: parsed.shopSettings };
    }
  } catch (_) {
    // Ignore storage errors
  }
  return null;
}

function writeCachedAuth(userId, profile, shopSettings) {
  try {
    sessionStorage.setItem(
      AUTH_CACHE_KEY,
      JSON.stringify({ userId, profile, shopSettings, ts: Date.now() })
    );
  } catch (_) {
    // Ignore storage errors
  }
}

export function clearAuthCache() {
  try {
    sessionStorage.removeItem(AUTH_CACHE_KEY);
  } catch (_) {
    // Ignore storage errors
  }
}

export async function fetchActiveProfile(userId) {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, shop_id, full_name, email, phone, role, is_active")
    .eq("id", userId)
    .single();

  if (error || !data || !data.is_active) {
    return null;
  }
  return data;
}

export async function fetchShopSettings(shopId) {
  const { data, error } = await supabase
    .from("shop_settings")
    .select("*")
    .eq("shop_id", shopId)
    .maybeSingle();

  if (!error && data) return data;

  const { data: fallback } = await supabase
    .from("shop_settings")
    .select("*")
    .limit(1)
    .maybeSingle();

  return (
    fallback || {
      shop_name: "GANESH SWEETS",
      timezone: "Asia/Kolkata",
      default_low_stock_threshold: 15,
      gst_enabled: false,
      gst_rate_percent: 0,
      whatsapp_cloud_enabled: false,
    }
  );
}

export async function requireAuth({ adminOnly = false } = {}) {
  const {
    data: { session },
    error,
  } = await supabase.auth.getSession();

  if (error || !session?.user) {
    clearAuthCache();
    window.location.replace("login.html");
    return null;
  }

  const user = session.user;
  const cached = readCachedAuth(user.id);

  let profile = cached?.profile || null;
  let shopSettings = cached?.shopSettings || null;

  if (!profile || !shopSettings) {
    const fetchedProfile = await fetchActiveProfile(user.id);
    if (!fetchedProfile) {
      clearAuthCache();
      await supabase.auth.signOut();
      window.location.replace("login.html");
      return null;
    }
    const fetchedSettings = await fetchShopSettings(fetchedProfile.shop_id);
    profile = fetchedProfile;
    shopSettings = fetchedSettings;
    writeCachedAuth(user.id, profile, shopSettings);
  } else {
    // Refresh profile & settings in background without blocking page render
    Promise.all([fetchActiveProfile(user.id), fetchShopSettings(profile.shop_id)])
      .then(([freshProfile, freshSettings]) => {
        if (!freshProfile) {
          clearAuthCache();
          supabase.auth.signOut().then(() => window.location.replace("login.html"));
          return;
        }
        writeCachedAuth(user.id, freshProfile, freshSettings);
      })
      .catch(() => {});
  }

  if (adminOnly && profile.role !== "admin") {
    window.location.replace("dashboard.html");
    return null;
  }

  return { user, profile, shopSettings };
}

export async function loginWithEmail(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
  });
  if (error) throw error;

  const profile = await fetchActiveProfile(data.user.id);
  if (!profile) {
    clearAuthCache();
    await supabase.auth.signOut();
    throw new Error("Your account is inactive or not assigned to a shop profile.");
  }

  const shopSettings = await fetchShopSettings(profile.shop_id);
  writeCachedAuth(data.user.id, profile, shopSettings);
  return { user: data.user, profile, shopSettings };
}

export async function logoutUser() {
  clearAuthCache();
  await supabase.auth.signOut();
  window.location.replace("login.html");
}