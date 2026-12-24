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

/** How old, in seconds, a Stripe-Signature timestamp may be and still count
 *  as fresh. A replayed probe or event older than this is refused. */
const RELAY_SIGNATURE_MAX_AGE_SECONDS = 300;

function relaySignatureAge(header) {
  const match = /(?:^|,)\s*t\s*=\s*(\d+)/.exec(header || "");
  if (!match) return Number.POSITIVE_INFINITY;
  return Math.abs(Math.floor(Date.now() / 1000) - Number(match[1]));
}

/** The hostname this site's configured public origin names — no scheme, no
 *  port, never a value taken from a request header or the probe itself. */
function relayHostName(env) {
  const raw = typeof env.NEXT_PUBLIC_SITE_URL === "string" ? env.NEXT_PUBLIC_SITE_URL.trim() : "";
  if (!raw) return "";
  let url;
  try {
    url = new URL(raw);
  } catch {
    return "";
  }
  if (url.protocol !== "https:" || url.port) return "";
  return url.hostname.toLowerCase();
}

/** POST /api/pay/relay — Shipsite's relay receiver. The signature is verified
 *  against the exact raw body with OWNER_RELAY_SECRET and a freshness window
 *  before anything is read, and the handler fails closed when the secret is
 *  not on the Worker. A verified probe (shipsite.relay.probe) is answered
 *  only when its project and host both match this site's own configuration,
 *  and it never reads or writes business data. A real event must carry a
 *  provider event id; granting still happens only through the signed webhook
 *  path, which keeps every live-mode and entitlement check. */
export async function handlePayRelay(request, env) {
  const secret = env.OWNER_RELAY_SECRET;
  if (typeof secret !== "string" || secret.length === 0) {
    return json({ error: "relay_not_configured" }, 503);
  }
  const rawBody = await request.text();
  const signatureHeader = request.headers.get("stripe-signature") || "";
  if (relaySignatureAge(signatureHeader) > RELAY_SIGNATURE_MAX_AGE_SECONDS) {
    return json({ error: "stale_signature" }, 400);
  }
  const valid = await verifyStripeSignature(secret, rawBody, signatureHeader);
  if (!valid) {
    return json({ error: "invalid_signature" }, 400);
  }
  let payload;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return json({ error: "invalid_payload" }, 400);
  }
  if (payload?.type !== "shipsite.relay.probe") {
    // A real payment event relayed through: it must identify itself like any
    // webhook event. No business data is touched here; the webhook remains
    // the only granting path.
    if (typeof payload?.id !== "string" || payload.id.length === 0) {
      return json({ error: "missing_event_id" }, 400);
    }
    return json({ received: true });
  }
  const expectedProject = env.SHIPSITE_PROJECT_ID;
  const expectedHost = relayHostName(env);
  if (payload.project !== expectedProject || payload.host !== expectedHost) {
    return json({ error: "forbidden" }, 403);
  }
  return new Response(null, {
    status: 204,
    headers: { "x-shipsite-relay-host": expectedHost },
  });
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

  // Sales status. Without payment keys the site is free-first and closed:
  // keysBound=false and no mode (mode is read from the key the checkout
  // would charge with, never guessed from the environment).
  if (path === "/api/pay/status") {
    const mode = paymentMode(env);
    const products = [];
    const priceEnv = env.PAYMENT_PRICE_PRO_MONTHLY || env.PAYMENT_PRICE_PRO_ANNUAL || "";
    if (typeof priceEnv === "string" && priceEnv.length > 0) products.push(priceEnv);
    return json(
      { keysBound: mode !== null, mode, project: env.SHIPSITE_PROJECT_ID || null, products, ready: mode !== null }
    );
  }

  if (path === "/api/pay/return") return redirect("/pricing/");

  if (path === "/api/pay/portal") return json({ error: "portal_not_available" }, 409);

  // The relay receiver: Shipsite (and only Shipsite, proven by the signature)
  // posts probes and signed payment events through here. Verified before the
  // static/webhook paths so a probe is never mistaken for a transaction.
  if (path === "/api/pay/relay" && method === "POST") return handlePayRelay(request, env);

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
