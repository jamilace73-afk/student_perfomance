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
  if (!projectUrl || !anonKey || !serviceRoleKey) {
    return respond({ error: "Authentication service is not configured." }, 503);
  }
  if (!authorization?.startsWith("Bearer ")) {
    return respond({ error: "Authentication required." }, 401);
  }

  const token = authorization.slice("Bearer ".length);
  const callerClient = createClient(projectUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: authorization } },
  });
  const { data: callerData, error: callerError } = await callerClient.auth.getUser(token);
  if (callerError || callerData.user?.app_metadata?.role !== "super_admin") {
    return respond({ error: "Only a super admin can review admin access requests." }, 403);
  }

  let requestId = "";
  let decision = "";
  try {
    const body = await request.json();
    requestId = typeof body.requestId === "string" ? body.requestId : "";
    decision = typeof body.decision === "string" ? body.decision : "";
  } catch {
    return respond({ error: "Invalid request." }, 400);
  }

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requestId)
    || !["approve", "reject"].includes(decision)) {
    return respond({ error: "Provide a valid request and review decision." }, 400);
  }

  const serviceClient = createClient(projectUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data, error } = await serviceClient.rpc("review_admin_access_request", {
    p_request_id: requestId,
    p_decision: decision,
    p_actor_id: callerData.user.id,
  });
  if (error) {
    if (error.message.includes("not found")) {
      return respond({ error: "The admin access request was not found." }, 404);
    }
    if (error.message.includes("already been reviewed")) {
      return respond({ error: "This admin access request has already been reviewed." }, 409);
    }
    if (error.message.includes("email must be confirmed")) {
      return respond({ error: "The account email must be confirmed before approval." }, 409);
    }
    if (error.message.includes("Invalid review decision")) {
      return respond({ error: "Provide a valid review decision." }, 400);
    }
    return respond({ error: "The admin access request could not be reviewed." }, 500);
  }

  return respond({ reviewed: true, request: data });
});
