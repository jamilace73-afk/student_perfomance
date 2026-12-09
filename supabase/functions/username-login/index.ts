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

async function hash(value: string) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return respond({ error: "Method not allowed." }, 405);

  const projectUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!projectUrl || !anonKey || !serviceRoleKey) {
    return respond({ error: "Authentication service is not configured." }, 503);
  }

  let username = "";
  let password = "";
  try {
    const body = await request.json();
    username = typeof body.username === "string" ? body.username.trim().toLowerCase() : "";
    password = typeof body.password === "string" ? body.password : "";
  } catch {
    return respond({ error: "Invalid request." }, 400);
  }

  if (!/^[a-z0-9._-]{3,30}$/.test(username) || !password) {
    return respond({ error: "Invalid username or password." }, 400);
  }

  const serviceClient = createClient(projectUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const clientIp = request.headers.get("cf-connecting-ip")
    || request.headers.get("x-forwarded-for")?.split(",")[0].trim()
    || "unknown";
  const rateKey = await hash(`${clientIp}\n${username}`);
  const { data: allowed, error: rateError } = await serviceClient.rpc(
    "check_username_login_rate_limit",
    { p_key_hash: rateKey },
  );
  if (rateError) return respond({ error: "Sign-in is temporarily unavailable." }, 503);
  if (!allowed) return respond({ error: "Too many sign-in attempts. Try again later." }, 429);

  const { data: profile, error: profileError } = await serviceClient
    .from("profiles")
    .select("id")
    .eq("username", username)
    .maybeSingle();
  if (profileError || !profile) return respond({ error: "Invalid username or password." }, 401);

  const { data: account, error: accountError } = await serviceClient.auth.admin.getUserById(profile.id);
  if (accountError || !account.user?.email) return respond({ error: "Invalid username or password." }, 401);

  const publicClient = createClient(projectUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: session, error: signInError } = await publicClient.auth.signInWithPassword({
    email: account.user.email,
    password,
  });
  if (signInError || !session.session) {
    return respond({ error: "Invalid username or password." }, 401);
  }

  return respond({
    access_token: session.session.access_token,
    refresh_token: session.session.refresh_token,
  });
});
