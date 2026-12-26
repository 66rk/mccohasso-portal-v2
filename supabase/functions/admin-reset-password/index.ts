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

    const { targetAuthUserId, newPassword, forceChange = true } = await req.json();
    if (!targetAuthUserId || !newPassword || String(newPassword).length < 8) {
      return new Response(JSON.stringify({ ok: false, error: "Invalid payload" }), { status: 400, headers: corsHeaders });
    }

    const { error: updErr } = await adminClient.auth.admin.updateUserById(targetAuthUserId, {
      password: newPassword
    });
    if (updErr) {
      return new Response(JSON.stringify({ ok: false, error: updErr.message }), { status: 400, headers: corsHeaders });
    }

    await adminClient
      .from("user_roles")
      .update({ must_change_password: Boolean(forceChange) })
      .eq("auth_user_id", targetAuthUserId);

    await adminClient.from("audit_logs").insert({
      id: "AUD-" + crypto.randomUUID().slice(0, 12),
      actor_uid: caller.user.id,
      actor_role: "president",
      action: "EDGE_ADMIN_PASSWORD_RESET",
      ref: targetAuthUserId,
      metadata: { forceChange: Boolean(forceChange) }
    });

    return new Response(JSON.stringify({ ok: true }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (err) {
    return new Response(JSON.stringify({ ok: false, error: String(err) }), { status: 500, headers: corsHeaders });
  }
});
