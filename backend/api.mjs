// Sentence Counter's API: the routes the approved backend contract names
// (.shipsite/plan/backend-contract.md). Free-first is the operating state of
// this launch: no session is issued and no checkout starts until the owner's
// GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET and payment keys are on the Worker,
// so every route answers the "not connected yet" shape the pages expect.

const JSON_HEADERS = { "content-type": "application/json; charset=utf-8" };

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}

function redirect(location, status = 302) {
  return new Response(null, { status, headers: { location } });
}

/** A browser wants the page; a script or a prefetch wants JSON. */
function isBrowser(request) {
  const accept = request.headers.get("accept") || "";
  return accept.includes("text/html");
}

/** The mode the checkout would charge with, read from the key itself. */
function paymentMode(env) {
  const secret = env.PAYMENT_SECRET_KEY || env.PAYMENT_TEST_SECRET_KEY || "";
  if (typeof secret !== "string" || secret.length === 0) return null;
  if (secret.startsWith("sk_live_") || secret.startsWith("rk_live_")) return "live";
  return "test";
}

/** Stripe's v1 webhook signature: HMAC-SHA256 over `${t}.${payload}`. */
async function verifyStripeSignature(secret, payload, header) {
  if (!header) return false;
  const parts = Object.create(null);
  for (const piece of header.split(",")) {
    const eq = piece.indexOf("=");
    if (eq > 0) parts[piece.slice(0, eq).trim()] = piece.slice(eq + 1).trim();
  }
  const timestamp = parts.t;
  const signature = parts.v1;
  if (!timestamp || !signature) return false;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, encoder.encode(`${timestamp}.${payload}`));
  const bytes = new Uint8Array(mac);
  let expected = "";
  for (const b of bytes) expected += b.toString(16).padStart(2, "0");
  if (expected.length !== signature.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i += 1) diff |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
  return diff === 0;
}

/** POST /api/_site/contact — rate-limited (10/hour/IP) insert, 201 {ok:true}. */
async function handleContact(request, env) {
  let payload;
  try {
    payload = await request.json();
  } catch {
    return json({ error: "invalid_body" }, 400);
  }
  const email = typeof payload?.email === "string" ? payload.email.trim() : "";
  const message = typeof payload?.message === "string" ? payload.message.trim() : "";
  if (!email || !message) return json({ error: "missing_fields" }, 400);
  if (email.length > 320 || message.length > 5000) return json({ error: "too_long" }, 400);

  const db = env.DB;
  if (!db) return json({ error: "storage_unavailable" }, 503);

  const ip = (request.headers.get("cf-connecting-ip") || "unknown").slice(0, 64);
  const now = Math.floor(Date.now() / 1000);
  const row = await db
    .prepare("SELECT COUNT(*) AS n FROM shipsite_contact_messages WHERE ip = ? AND created_at >= ?")
    .bind(ip, now - 3600)
    .first();
  const used = row && typeof row.n === "number" ? row.n : 0;
  if (used >= 10) return json({ error: "rate_limit_exceeded" }, 503);

  const id = crypto.randomUUID();
  await db
    .prepare(
      "INSERT INTO shipsite_contact_messages (id, email, message, ip, created_at) VALUES (?, ?, ?, ?, ?)",
    )
    .bind(id, email, message, ip, now)
    .run();

  return json({ ok: true }, 201);
}

/**
 * Route one /api request. Every path the contract names is here; an unknown
 * path answers 404 rather than falling through to the static asset layer, so a
 * typo in a link is visible instead of silently serving a page.
 */
export async function handleApi(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;

  if (path === "/api/auth/config") {
    return json({ sign_in_ready: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) });
  }

  if (path === "/api/auth/google/start") {
    if (isBrowser(request)) return redirect(`${url.origin}/?sign_in=google_auth_not_configured`);
    return json({ error: "google_auth_not_configured" }, 409);
  }

  if (path === "/api/auth/google/callback") return redirect(`${url.origin}/`);

  if (path === "/api/auth/me") return json({ signed_in: false, email: null, plan: "free" });

  if (path === "/api/auth/logout" && method === "POST") return json({ ok: true });

  if (path === "/api/pay/plan") {
    return json({
      signed_in: false,
      signedIn: false,
      plan: "free",
      ready: false,
      limits: { documents_compared: 1 },
    });
  }

  if (path === "/api/pay/status") {
    const mode = paymentMode(env);
    return json({
      keysBound: mode !== null,
      mode: mode === null ? "setup" : mode,
      project: env.SHIPSITE_PROJECT_ID || null,
      products: {},
    });
  }

  // Sales are not open on this launch (free-first): nothing to buy today.
  if (path === "/api/pay/checkout") return json({ error: "checkout_not_available" }, 409);

  if (path === "/api/pay/return") return redirect(`${url.origin}/pricing/`);

  if (path === "/api/pay/portal") return json({ error: "portal_not_available" }, 409);

  if (path === "/api/pay/webhook") {
    const secret = env.PAYMENT_WEBHOOK_SECRET;
    if (!secret) return json({ received: true });
    const body = await request.text();
    const signature = request.headers.get("stripe-signature") || "";
    const valid = await verifyStripeSignature(secret, body, signature);
    if (!valid) return json({ error: "bad_signature" }, 400);
    return json({ received: true });
  }

  if (path === "/api/_site/contact" && method === "POST") return handleContact(request, env);

  return json({ error: "not_found" }, 404);
}
