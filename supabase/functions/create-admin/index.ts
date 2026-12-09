import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-supabase-api-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function respond(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return respond({ error: "Method not allowed." }, 405);

  const projectUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const authorization = request.headers.get("Authorization");
  if (!projectUrl || !anonKey || !serviceRoleKey || !authorization?.startsWith("Bearer ")) {
    return respond({ error: "Authentication service is not configured." }, 503);
  }

  const token = authorization.slice("Bearer ".length);
  const callerClient = createClient(projectUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: authorization } },
  });
  const { data: callerData, error: callerError } = await callerClient.auth.getUser(token);
  if (callerError || callerData.user?.app_metadata?.role !== "admin") {
    return respond({ error: "Only an administrator can create administrator accounts." }, 403);
  }

  let email = "";
  let username = "";
  try {
    const body = await request.json();
    email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    username = typeof body.username === "string" ? body.username.trim().toLowerCase() : "";
  } catch {
    return respond({ error: "Invalid request." }, 400);
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    || !/^[a-z0-9._-]{3,30}$/.test(username)) {
    return respond({ error: "Enter a valid email address and username." }, 400);
  }

  const serviceClient = createClient(projectUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data, error } = await serviceClient.auth.admin.inviteUserByEmail(email, {
    data: { username },
  });
  if (error || !data.user) {
    return respond({ error: "The administrator invitation could not be sent. Check that the email and username are unused." }, 409);
  }

  const { error: roleError } = await serviceClient.auth.admin.updateUserById(data.user.id, {
    app_metadata: { role: "admin" },
  });
  if (roleError) {
    const { error: cleanupError } = await serviceClient.auth.admin.deleteUser(data.user.id);
    return respond({
      error: cleanupError
        ? "The invitation was sent, but admin-role assignment failed and account cleanup also failed. Contact the project owner before the invite is accepted."
        : "Admin-role assignment failed. The invited account was removed; contact the project owner.",
    }, 500);
  }

  return respond({ invited: true, email: data.user.email });
});
