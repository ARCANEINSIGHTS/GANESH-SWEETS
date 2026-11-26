import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
      return jsonResponse({ error: "Server Supabase configuration is missing" }, 500);
    }

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return jsonResponse({ error: "Missing Authorization header" }, 401);
    }

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: { user }, error: authError } = await userClient.auth.getUser();
    if (authError || !user) {
      return jsonResponse({ error: "Invalid or expired session" }, 401);
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    const { data: callerProfile, error: profileErr } = await adminClient
      .from("profiles")
      .select("shop_id, role, is_active")
      .eq("id", user.id)
      .maybeSingle();

    if (profileErr || !callerProfile || !callerProfile.is_active || callerProfile.role !== "admin") {
      return jsonResponse({ error: "Forbidden: Only Owner/Admin can manage staff" }, 403);
    }

    let body: Record<string, unknown>;
    try {
      body = await req.json();
    } catch {
      return jsonResponse({ error: "Invalid JSON request body" }, 400);
    }

    const action = typeof body?.action === "string" ? body.action : "";

    if (action === "create_staff") {
      const fullName = typeof body.full_name === "string" ? body.full_name.trim() : "";
      const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      const password = typeof body.password === "string" ? body.password : "";
      const phone = typeof body.phone === "string" ? body.phone.trim() : "";
      const role = body.role === "admin" ? "admin" : "staff";

      if (!fullName || !email || password.length < 8) {
        return jsonResponse(
          { error: "Staff name, valid email, and password (at least 8 characters) are required" },
          400
        );
      }

      const { data: createdAuth, error: createUserErr } = await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      });

      if (createUserErr || !createdAuth.user) {
        return jsonResponse({ error: createUserErr?.message || "Failed to create login account" }, 400);
      }

      const { data: profile, error: insertProfileErr } = await adminClient
        .from("profiles")
        .insert({
          id: createdAuth.user.id,
          shop_id: callerProfile.shop_id,
          full_name: fullName,
          email,
          phone: phone || null,
          role,
          is_active: true,
        })
        .select()
        .single();

      if (insertProfileErr) {
        await adminClient.auth.admin.deleteUser(createdAuth.user.id);
        return jsonResponse({ error: insertProfileErr.message }, 400);
      }

      return jsonResponse({ staff: profile }, 200);
    }

    if (action === "update_staff") {
      const staffId = typeof body.staff_id === "string" ? body.staff_id.trim() : "";
      if (!staffId) {
        return jsonResponse({ error: "staff_id is required" }, 400);
      }

      if (staffId === user.id && (body.is_active === false || body.role === "staff")) {
        return jsonResponse(
          { error: "You cannot deactivate or demote your own currently logged-in admin account" },
          400
        );
      }

      const updates: Record<string, unknown> = {};
      if (typeof body.full_name === "string" && body.full_name.trim()) {
        updates.full_name = body.full_name.trim();
      }
      if (typeof body.phone === "string") {
        updates.phone = body.phone.trim() || null;
      }
      if (body.role === "admin" || body.role === "staff") {
        updates.role = body.role;
      }
      if (typeof body.is_active === "boolean") {
        updates.is_active = body.is_active;
      }

      if (Object.keys(updates).length === 0) {
        return jsonResponse({ error: "No valid fields provided to update" }, 400);
      }

      const { data: updated, error: updateErr } = await adminClient
        .from("profiles")
        .update(updates)
        .eq("id", staffId)
        .eq("shop_id", callerProfile.shop_id)
        .select()
        .maybeSingle();

      if (updateErr) {
        return jsonResponse({ error: updateErr.message }, 400);
      }

      if (!updated) {
        return jsonResponse({ error: "Staff profile not found in your shop" }, 404);
      }

      if (typeof body.is_active === "boolean") {
        await adminClient.auth.admin.updateUserById(staffId, {
          ban_duration: body.is_active ? "none" : "876000h",
        });
      }

      return jsonResponse({ staff: updated }, 200);
    }

    return jsonResponse({ error: "Unsupported action" }, 400);
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : "Unexpected server error" },
      500
    );
  }
});