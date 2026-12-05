import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) throw new Error("Unauthorized");

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")!;

    const callerClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user: caller } } = await callerClient.auth.getUser();
    if (!caller) throw new Error("Sesi tidak valid.");

    const adminClient = createClient(supabaseUrl, supabaseServiceKey);
    const { data: callerProfile } = await adminClient
      .from("users")
      .select("role, is_active")
      .eq("id", caller.id)
      .single();

    if (!callerProfile || callerProfile.role !== "admin" || !callerProfile.is_active) {
      throw new Error("Akses ditolak. Hanya Administrator yang dapat mengelola akun.");
    }

    const payload = await req.json();
    const { action } = payload;

    if (action === "CREATE_TUTOR") {
      const { email, username, full_name, password, phone_number, subjects } = payload;
      const { data: newAuth, error: createErr } = await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name, username, role: "tutor" },
      });
      if (createErr) throw createErr;

      await adminClient.from("users").insert({
        id: newAuth.user.id,
        username,
        email,
        full_name,
        role: "tutor",
        is_active: true,
      });

      await adminClient.from("tutor_profiles").insert({
        user_id: newAuth.user.id,
        phone_number: phone_number || "",
        subjects: subjects || [],
      });

      await adminClient.from("audit_logs").insert({
        actor_id: caller.id,
        action_type: "ACCOUNT_CREATE",
        target_table: "users",
        target_id: newAuth.user.id,
        description: `Administrator membuat akun tutor baru: ${full_name} (${username})`,
      });

      return new Response(JSON.stringify({ success: true, user_id: newAuth.user.id }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (action === "RESET_PASSWORD") {
      const { target_user_id, new_password } = payload;
      const { error: resetErr } = await adminClient.auth.admin.updateUserById(target_user_id, {
        password: new_password,
      });
      if (resetErr) throw resetErr;

      await adminClient.from("audit_logs").insert({
        actor_id: caller.id,
        action_type: "PASSWORD_RESET",
        target_table: "users",
        target_id: target_user_id,
        description: `Administrator mereset password akun tutor ID: ${target_user_id}`,
      });

      return new Response(JSON.stringify({ success: true }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    throw new Error("Action tidak dikenali.");
  } catch (err: any) {
    return new Response(JSON.stringify({ success: false, error: err.message }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 400,
    });
  }
});