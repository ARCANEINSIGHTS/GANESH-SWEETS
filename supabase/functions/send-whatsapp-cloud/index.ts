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
    const waToken = Deno.env.get("WHATSAPP_CLOUD_TOKEN");
    const waPhoneNumberId = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID");

    if (!supabaseUrl || !anonKey) {
      return jsonResponse({ error: "Missing Supabase server configuration" }, 500);
    }

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return jsonResponse({ error: "Missing Authorization header" }, 401);
    }

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: { user }, error: authErr } = await userClient.auth.getUser();
    if (authErr || !user) {
      return jsonResponse({ error: "Unauthorized session" }, 401);
    }

    const { data: memberProfile, error: profErr } = await userClient
      .from("profiles")
      .select("is_active")
      .eq("id", user.id)
      .maybeSingle();

    if (profErr || !memberProfile?.is_active) {
      return jsonResponse({ error: "Forbidden: Inactive or unauthorized user" }, 403);
    }

    let payloadBody: Record<string, unknown>;
    try {
      payloadBody = await req.json();
    } catch {
      return jsonResponse({ error: "Invalid JSON request body" }, 400);
    }

    const cleanedPhone = String(payloadBody?.to_phone || "").replace(/[^0-9]/g, "");
    const message = String(payloadBody?.message || "").trim();

    if (!cleanedPhone || !message) {
      return jsonResponse({ error: "to_phone and message are required" }, 400);
    }

    if (!waToken || !waPhoneNumberId) {
      return jsonResponse(
        { error: "WhatsApp Business Cloud API secrets are not configured yet" },
        503
      );
    }

    const waRes = await fetch(`https://graph.facebook.com/v20.0/${waPhoneNumberId}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${waToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: cleanedPhone,
        type: "text",
        text: { body: message },
      }),
    });

    const waPayload = await waRes.json();
    if (!waRes.ok) {
      return jsonResponse(
        { error: waPayload?.error?.message || "WhatsApp Cloud API request failed" },
        502
      );
    }

    return jsonResponse({ status: "sent", provider_response: waPayload }, 200);
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : "Unexpected server error" },
      500
    );
  }
});