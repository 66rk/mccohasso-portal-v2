import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type"
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const authHeader = req.headers.get("Authorization") ?? "";

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } }
    });
    const { data: caller } = await userClient.auth.getUser();
    if (!caller?.user) {
      return new Response(JSON.stringify({ ok: false, error: "Unauthorized" }), { status: 401, headers: corsHeaders });
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey);
    const { data: roleRow } = await adminClient
      .from("user_roles")
      .select("role_code")
      .eq("auth_user_id", caller.user.id)
      .maybeSingle();

    if (roleRow?.role_code !== "president") {
      return new Response(JSON.stringify({ ok: false, error: "President role required" }), { status: 403, headers: corsHeaders });
    }

    const { code, name_sw, name_en, email } = await req.json();
    const tempPassword = "TMP-" + crypto.randomUUID().slice(0, 8).toUpperCase() + "!";

    const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
      email,
      password: tempPassword,
      email_confirm: true
    });
    if (createErr || !created.user) {
      return new Response(JSON.stringify({ ok: false, error: createErr?.message || "Failed" }), { status: 400, headers: corsHeaders });
    }

    await adminClient.from("ministries").upsert({
      code,
      name_sw,
      name_en,
      officer: name_sw,
      auth_user_id: created.user.id
    });

    await adminClient.from("user_roles").insert({
      auth_user_id: created.user.id,
      role_code: code,
      ministry_code: code,
      must_change_password: true
    });

    return new Response(JSON.stringify({ ok: true, userId: created.user.id, oneTimePassword: tempPassword }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" }
    });
  } catch (err) {
    return new Response(JSON.stringify({ ok: false, error: String(err) }), { status: 500, headers: corsHeaders });
  }
});
