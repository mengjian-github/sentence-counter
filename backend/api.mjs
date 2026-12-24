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

/** POST /api/_site/events — best-effort event record. Accepts {events:[…]},
 *  a bare array, or a single event object; inserts each with an "evt_" id.
 *  Never fails the page: an unreadable payload answers {received:true} so the
 *  batch is dropped, not retried. */
async function handleEvents(request, env) {
  const db = env.DB;
  if (!db) return json({ error: "db_missing" }, 500);
  let payload;
  try {
    payload = await request.json();
  } catch {
    return json({ received: true });
  }
  const events = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.events)
      ? payload.events
      : [payload];
  const rows = [];
  for (const event of events.slice(0, 50)) {
    if (!event || typeof event.name !== "string" || !event.name.trim()) continue;
    const hex = Array.from(crypto.getRandomValues(new Uint8Array(8)))
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");
    const occurred = Number(event.occurred_at ?? event.ts ?? Date.now());
    rows.push([
      `evt_${hex}`,
      event.name.slice(0, 100),
      typeof event.path === "string" ? event.path.slice(0, 300) : "/",
      JSON.stringify(event.props ?? {}),
      Number.isFinite(occurred) ? Math.round(occurred) : Date.now(),
      typeof event.sid === "string" ? event.sid.slice(0, 100) : "",
    ]);
  }
  if (!rows.length) return json({ received: true });
  const statements = rows.map((row) =>
    db
      .prepare(
        "INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .bind(...row),
  );
  await db.batch(statements);
  return json({ received: true, stored: rows.length });
}

/** POST /api/_site/contact — rate-limited (10/hour/IP) insert, 200 {ok:true}. */
async function handleContact(request, env) {
  let payload;
  try {
    payload = await request.json();
  } catch {
    return json({ error: "invalid_request" }, 400);
  }
  const email = typeof payload?.email === "string" ? payload.email.trim() : "";
  const message = typeof payload?.message === "string" ? payload.message.trim() : "";
  if (!message) return json({ error: "invalid_request" }, 400);
  if (email.length > 320 || message.length > 5000) return json({ error: "invalid_request" }, 400);

  const db = env.DB;
  if (!db) return json({ error: "storage_unavailable" }, 503);

  const ip = (request.headers.get("cf-connecting-ip") || "unknown").slice(0, 64);
  const now = Math.floor(Date.now() / 1000);
  const row = await db
    .prepare("SELECT COUNT(*) AS n FROM shipsite_contact_messages WHERE ip = ? AND created_at >= ?")
    .bind(ip, now - 3600)
    .first();
  const used = row && typeof row.n === "number" ? row.n : 0;
  if (used >= 10) return json({ error: "rate_limit_exceeded" }, 429);

  const id = crypto.randomUUID();
  await db
    .prepare(
      "INSERT INTO shipsite_contact_messages (id, email, message, ip, created_at) VALUES (?, ?, ?, ?, ?)",
    )
    .bind(id, email, message, ip, now)
    .run();

  return json({ ok: true });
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
    if (isBrowser(request)) return redirect("/?sign_in=google_auth_not_configured");
    return json({ error: "google_auth_not_configured" }, 409);
  }

  if (path === "/api/auth/google/callback") return redirect("/");

  if (path === "/api/auth/me") return json({ signed_in: false, email: null, plan: "free" });

  if (path === "/api/auth/logout" && method === "POST") return json({ ok: true });

  if (path === "/api/pay/plan") {
    // Free tier is what every caller gets while the payment keys are absent.
    return json({ plan: "free", limits: { documents_compared: 1 } });
  }

  // Sales are not open on this launch (free-first): nothing to buy today.
  if (path === "/api/pay/checkout") return json({ error: "checkout_not_available" }, 409);

  if (path === "/api/pay/return") return redirect("/pricing/");

  if (path === "/api/pay/portal") return json({ error: "portal_not_available" }, 409);

  if (path === "/api/pay/webhook") {
    const secret = env.PAYMENT_WEBHOOK_SECRET;
    // No signing secret on the Worker yet (free-first, no webhook registered):
    // an unverifiable signature is a bad signature — 400, never a silent grant.
    if (!secret) return json({ error: "bad_signature" }, 400);
    const body = await request.text();
    const signature = request.headers.get("stripe-signature") || "";
    const valid = await verifyStripeSignature(secret, body, signature);
    if (!valid) return json({ error: "bad_signature" }, 400);
    return json({ received: true });
  }

  if (path === "/api/_site/contact" && method === "POST") return handleContact(request, env);

  if (path === "/api/_site/events" && method === "POST") return handleEvents(request, env);

  return json({ error: "not_found" }, 404);
}
