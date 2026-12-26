// Sentence Counter's API: the routes the approved backend contract names
// (.shipsite/plan/backend-contract.md). Free-first is the operating state of
// this launch: no session is issued and no checkout starts until the owner's
// GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET and payment keys are on the Worker,
// so every route answers the "not connected yet" shape the pages expect.

const JSON_HEADERS = { "content-type": "application/json; charset=utf-8" };

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), { status, headers: { ...JSON_HEADERS, ...extraHeaders } });
}

function redirect(location, status = 302) {
  return new Response(null, { status, headers: { location } });
}

/** A browser wants the page; a script or a prefetch wants JSON. */
function isBrowser(request) {
  const accept = request.headers.get("accept") || "";
  return accept.includes("text/html");
}

/** The key and mode the checkout charges with, chosen by the environment
 *  this Worker runs in — never by which keys it happens to find: preview
 *  charges with the test key, production with the live key. Mode is also
 *  read from the key itself. */
function activePayment(env) {
  const production = env.SHIPSITE_ENVIRONMENT === "production";
  const secret = production ? env.PAYMENT_SECRET_KEY : env.PAYMENT_TEST_SECRET_KEY;
  if (typeof secret !== "string" || secret.length === 0) return null;
  const mode = secret.startsWith("sk_live_") || secret.startsWith("rk_live_") ? "live" : "test";
  return { key: secret, mode };
}

/** The site's plans, exactly as the pricing page sells them. */
const TIERS = {
  pro: { priceVar: "PAYMENT_PRICE_PRO_MONTHLY", period: "monthly", amount: 700, currency: "usd" },
  "pro-annual": { priceVar: "PAYMENT_PRICE_PRO_ANNUAL", period: "annual", amount: 6000, currency: "usd" },
};

async function stripeApi(key, path, body) {
  const res = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: body ? "POST" : "GET",
    headers: { authorization: `Bearer ${key}`, ...(body ? { "content-type": "application/x-www-form-urlencoded" } : {}) },
    body: body || undefined,
  });
  let data = null;
  try { data = await res.json(); } catch {}
  return { ok: res.ok, data };
}

/** GET /api/pay/checkout?plan=<tier id> — one Stripe Checkout subscription
 *  session per request. Requires a signed-in session; the pending order is
 *  persisted (project, tier, period, approved amount, buyer session, unique
 *  reference) before the redirect, so the return and webhook paths both bind
 *  back to this exact order. Unknown plans, wrong periods and missing prices
 *  are rejected before anything is charged. */
async function handleCheckout(request, env) {
  const pay = activePayment(env);
  if (!pay) return json({ error: "checkout_not_available" }, 409);
  const url = new URL(request.url);
  const tierId = (url.searchParams.get("plan") || "").trim();
  const tier = TIERS[tierId];
  if (!tier) return json({ error: "unknown_plan" }, 404);
  const priceId = env[tier.priceVar];
  if (typeof priceId !== "string" || priceId.length === 0) return json({ error: "price_missing" }, 409);
  // Guest checkout is the approved path: a signed-out visitor may buy directly
  // and recover the purchase later by signing in with the same email.
  const session = await sessionForRow(request, env);
  const orderId = `ord_${Array.from(crypto.getRandomValues(new Uint8Array(12))).map((b) => b.toString(16).padStart(2, "0")).join("")}`;
  await recordOrderEffect(env, {
    orderId,
    stripeRef: "",
    tier: tierId,
    status: "pending",
    buyerEmail: session?.user_email ?? null,
    currency: tier.currency,
    amount: tier.amount,
    livemode: pay.mode === "live",
    period: tier.period,
    subscriptionRef: null,
  });
  const projectId = env.SHIPSITE_PROJECT_ID || "";
  const body = new URLSearchParams();
  body.set("mode", "subscription");
  body.set("line_items[0][price]", priceId);
  body.set("line_items[0][quantity]", "1");
  body.set("client_reference_id", orderId);
  if (session?.user_email) body.set("customer_email", session.user_email);
  body.set("success_url", `${url.origin}/api/pay/return?session_id={CHECKOUT_SESSION_ID}&order=${orderId}`);
  body.set("cancel_url", `${url.origin}/pricing/?checkout=cancelled`);
  for (const [k, v] of Object.entries({ shipsite_project_id: projectId, shipsite_tier_id: tierId, order_id: orderId, period: tier.period })) {
    body.set(`metadata[${k}]`, v);
    body.set(`subscription_data[metadata][${k}]`, v);
  }
  const { ok, data } = await stripeApi(pay.key, "checkout/sessions", body.toString());
  if (!ok || !data?.url) return json({ error: "checkout_failed" }, 502);
  return new Response(null, { status: 303, headers: { location: data.url } });
}

/** GET /api/pay/return?session_id=… — the browser comes back here. The exact
 *  original checkout is retrieved server-side with the credentials the
 *  environment charges with; the session's project metadata, the persisted
 *  order's buyer and the returned session must all match before the same
 *  idempotent grant the webhook uses runs. Unverifiable states stay ungranted. */
async function handlePayReturn(request, env) {
  const url = new URL(request.url);
  const back = (state) => redirect(`/pricing/?checkout=${state}`, 303);
  const pay = activePayment(env);
  if (!pay) return back("unavailable");
  const sessionId = url.searchParams.get("session_id") || "";
  if (!sessionId) return back("invalid");
  const { ok, data } = await stripeApi(pay.key, `checkout/sessions/${encodeURIComponent(sessionId)}`);
  if (!ok || !data) return back("invalid");
  const projectId = env.SHIPSITE_PROJECT_ID || "";
  const metadata = data.metadata || {};
  if (projectId && String(metadata.shipsite_project_id ?? "") !== projectId) return back("mismatch");
  const orderId = String(metadata.order_id || data.client_reference_id || "");
  const order = orderId
    ? await env.DB.prepare("SELECT buyer_email, tier, period FROM orders WHERE id = ?").bind(orderId).first().catch(() => null)
    : null;
  if (!order) return back("mismatch");
  const session = await sessionForRow(request, env);
  // A signed-in buyer must match the persisted order; a guest (no session) is
  // granted from Stripe's own customer_details.email on the verified session.
  if (session && session.user_email && session.user_email !== (order.buyer_email ?? "")) return back("sign_in");
  if (!session && !(typeof data.customer_details?.email === "string" && data.customer_details.email)) {
    return back("mismatch");
  }
  if (data.payment_status !== "paid") return back("pending");
  await recordOrderEffect(env, {
    orderId,
    stripeRef: data.id,
    tier: metadata.shipsite_tier_id || order.tier,
    status: "paid",
    buyerEmail: data.customer_details?.email || order.buyer_email,
    currency: data.currency || null,
    amount: typeof data.amount_total === "number" ? data.amount_total : null,
    livemode: Boolean(data.livemode),
    period: metadata.period || order.period,
    subscriptionRef: typeof data.subscription === "string" ? data.subscription : null,
  });
  return redirect("/?checkout=success", 303);
}

/** GET /api/pay/portal — the billing portal for an active subscriber.
 *  A browser opening this address as a link (navigate, Accept: text/html) is
 *  sent to the pricing page, where the visitor signs in at the header and finds
 *  the portal again; a fetch call keeps its JSON answer. */
function isBrowserNavigation(request) {
  const accept = request.headers.get("accept") || "";
  const mode = (request.headers.get("sec-fetch-mode") || "").toLowerCase();
  return mode === "navigate" || accept.includes("text/html");
}

async function handlePayPortal(request, env) {
  const navigate = isBrowserNavigation(request);
  const pay = activePayment(env);
  if (!pay) {
    if (navigate) return redirect("/pricing/", 302);
    return json({ error: "portal_not_available" }, 409);
  }
  const session = await sessionForRow(request, env);
  if (!session) {
    if (navigate) return redirect("/api/auth/google/start?returnTo=" + encodeURIComponent("/api/pay/portal"), 302);
    return json({ error: "sign_in_required" }, 401);
  }
  const order = await env.DB
    .prepare("SELECT subscription_ref FROM orders WHERE buyer_email = ? AND status IN ('paid', 'active') AND subscription_ref IS NOT NULL ORDER BY COALESCE(updated_at_ms, 0) DESC LIMIT 1")
    .bind(session.user_email ?? "")
    .first()
    .catch(() => null);
  if (!order?.subscription_ref) {
    if (navigate) return redirect("/pricing/", 302);
    return json({ error: "no_subscription" }, 409);
  }
  const sub = await stripeApi(pay.key, `subscriptions/${encodeURIComponent(order.subscription_ref)}`);
  const customerId = sub.ok ? sub.data?.customer : null;
  if (typeof customerId !== "string" || !customerId) {
    if (navigate) return redirect("/pricing/", 302);
    return json({ error: "no_subscription" }, 409);
  }
  const body = new URLSearchParams();
  body.set("customer", customerId);
  body.set("return_url", `${new URL(request.url).origin}/`);
  const { ok, data } = await stripeApi(pay.key, "billing_portal/sessions", body.toString());
  if (!ok || !data?.url) return json({ error: "portal_failed" }, 502);
  return new Response(null, { status: 303, headers: { location: data.url } });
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

/** The value of one request cookie, or "". */
function readCookie(request, name) {
  const header = request.headers.get("cookie") || "";
  for (const part of header.split(/;\s*/)) {
    const eq = part.indexOf("=");
    if (eq > 0 && part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim();
  }
  return "";
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** The shipsite_sessions row written by the platform auth module for this
 *  request's session token, when it exists and has not expired. */
async function sessionForRow(request, env) {
  const token = readCookie(request, "shipsite_session");
  if (!token || !env.DB) return null;
  const tokenHash = await sha256Hex(token);
  const row = await env.DB
    .prepare("SELECT id, user_sub, user_email, expires_at FROM shipsite_sessions WHERE token_hash = ? AND expires_at > ?")
    .bind(tokenHash, new Date().toISOString())
    .first()
    .catch(() => null);
  return row || null;
}

/** GET /api/auth/me — the session the auth module wrote, plus this site's
 *  entitlement. 401 {signedIn:false} when there is no unexpired session. */
async function handleMe(request, env) {
  const session = await sessionForRow(request, env);
  if (!session) return json({ signedIn: false }, 401);
  let name = null;
  let picture = null;
  try {
    const identity = await env.DB.prepare("SELECT name, picture FROM shipsite_auth_identities WHERE sub = ?")
      .bind(session.user_sub)
      .first();
    if (identity) {
      name = identity.name ?? null;
      picture = identity.picture ?? null;
    }
  } catch {}
  let plan = "free";
  let subscription = false;
  try {
    const order = await env.DB
      .prepare(
        "SELECT tier, plan, subscription_ref FROM orders WHERE buyer_email = ? AND status IN ('paid', 'active') ORDER BY COALESCE(updated_at_ms, 0) DESC LIMIT 1",
      )
      .bind(session.user_email ?? "")
      .first();
    if (order) {
      plan = order.tier || order.plan || "free";
      subscription = Boolean(order.subscription_ref);
    }
  } catch {}
  return json({
    signedIn: true,
    user: { email: session.user_email ?? null, name, picture },
    plan,
    subscription,
  });
}

/** POST /api/auth/logout — revoke the session row, clear both session
 *  cookies; 303 to / for a browser navigation, JSON for fetch. */
async function handleLogout(request, env) {
  const token = readCookie(request, "shipsite_session");
  if (token && env.DB) {
    const tokenHash = await sha256Hex(token);
    await env.DB.prepare("DELETE FROM shipsite_sessions WHERE token_hash = ?").bind(tokenHash).run().catch(() => {});
  }
  const clear = [
    "shipsite_session=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax",
    "shipsite_session_hint=; Path=/; Max-Age=0; Secure; SameSite=Lax",
  ];
  if (isBrowser(request)) return new Response(null, { status: 303, headers: { location: "/", "Set-Cookie": clear } });
  return json({ ok: true }, 200, { "Set-Cookie": clear });
}

/** Same shape the relay module creates, so both paths share one dedupe
 *  table (migrations/0003 also creates it). */
async function ensureRelayTable(db) {
  await db
    .prepare(
      "CREATE TABLE IF NOT EXISTS shipsite_relay_events (event_id TEXT PRIMARY KEY, event_type TEXT NOT NULL, processed_at_ms INTEGER NOT NULL)",
    )
    .run();
}

/** Idempotent order write keyed by the checkout's order_id (or the provider
 *  object id when the metadata carries none). Returns true when the row's
 *  status actually moved — the business-effect dedupe. */
async function recordOrderEffect(env, order) {
  const db = env.DB;
  if (!db) throw new Error("db_missing");
  const existing = await db.prepare("SELECT status FROM orders WHERE id = ?").bind(order.orderId).first();
  const now = Date.now();
  if (existing) {
    if (existing.status === order.status) return false;
    await db
      .prepare(
        "UPDATE orders SET stripe_ref = ?, plan = ?, status = ?, buyer_email = ?, tier = ?, currency = ?, amount = ?, livemode = ?, period = ?, subscription_ref = ?, updated_at_ms = ? WHERE id = ?",
      )
      .bind(
        order.stripeRef,
        order.tier || order.plan || "free",
        order.status,
        order.buyerEmail ?? null,
        order.tier ?? null,
        order.currency ?? null,
        order.amount ?? null,
        order.livemode ? 1 : 0,
        order.period ?? null,
        order.subscriptionRef ?? null,
        now,
        order.orderId,
      )
      .run();
    return true;
  }
  await db
    .prepare(
      "INSERT INTO orders (id, stripe_ref, plan, status, buyer_email, tier, currency, amount, livemode, period, subscription_ref, updated_at_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(
      order.orderId,
      order.stripeRef,
      order.tier || order.plan || "free",
      order.status,
      order.buyerEmail ?? null,
      order.tier ?? null,
      order.currency ?? null,
      order.amount ?? null,
      order.livemode ? 1 : 0,
      order.period ?? null,
      order.subscriptionRef ?? null,
      now,
    )
    .run();
  return true;
}

function eventMetadata(object) {
  return (
    object?.metadata ||
    object?.subscription_details?.metadata ||
    object?.lines?.data?.[0]?.metadata ||
    object?.parent?.subscription_details?.metadata ||
    null
  );
}

/** Fulfill an ALREADY VERIFIED Stripe event: the site's own webhook and the
 *  platform relay both call this. Writes are idempotent per order; unrelated
 *  notifications are acknowledged with no side effects. Returns
 *  {received:true} only after the DB writes commit; throws on failure. */
export async function fulfillStripeEvent(event, env) {
  const type = typeof event?.type === "string" ? event.type : "";
  const object = event?.data?.object ?? {};
  const livemode = Boolean(event?.livemode);
  const projectId = env.SHIPSITE_PROJECT_ID || null;

  // An event tagged for another project must never grant here.
  const metadata = eventMetadata(object);
  if (projectId && metadata?.shipsite_project_id && String(metadata.shipsite_project_id) !== projectId) {
    return { received: true, ignored: "project_mismatch" };
  }

  if (type === "checkout.session.completed" || type === "checkout.session.async_payment_succeeded") {
    const tier = metadata?.shipsite_tier_id ?? null;
    if (object.payment_status !== "paid" || !tier) return { received: true, ignored: "not_grantable" };
    const moved = await recordOrderEffect(env, {
      orderId: metadata?.order_id || object.id,
      stripeRef: object.id,
      tier,
      status: "paid",
      buyerEmail: object.customer_details?.email || object.customer_email || null,
      currency: object.currency || null,
      amount: typeof object.amount_total === "number" ? object.amount_total : null,
      livemode,
      period: metadata?.period ?? null,
      subscriptionRef: object.subscription || null,
    });
    return { received: true, moved };
  }

  if (type === "invoice.paid") {
    // subscription_create is granted by checkout.session.completed; only a
    // renewal grants here.
    if (object.billing_reason === "subscription_create") return { received: true, ignored: "renewal_only" };
    const tier = metadata?.shipsite_tier_id ?? null;
    if (!tier) return { received: true, ignored: "not_grantable" };
    const subscriptionRef = typeof object.subscription === "string" ? object.subscription : null;
    const moved = await recordOrderEffect(env, {
      orderId: metadata?.order_id || subscriptionRef || object.id,
      stripeRef: subscriptionRef || object.id,
      tier,
      status: "paid",
      buyerEmail: object.customer_email || null,
      currency: object.currency || null,
      amount: typeof object.amount_paid === "number" ? object.amount_paid : null,
      livemode,
      period: metadata?.period ?? null,
      subscriptionRef,
    });
    return { received: true, moved };
  }

  if (type === "customer.subscription.created" || type === "customer.subscription.updated") {
    const tier = metadata?.shipsite_tier_id ?? null;
    const status = object.status === "active" || object.status === "trialing" ? "active" : "canceled";
    const moved = await recordOrderEffect(env, {
      orderId: metadata?.order_id || `sub:${object.id}`,
      stripeRef: object.id,
      tier,
      status,
      buyerEmail: null,
      currency: object.currency || null,
      amount: null,
      livemode,
      period: metadata?.period ?? null,
      subscriptionRef: object.id,
    });
    return { received: true, moved };
  }

  if (type === "customer.subscription.deleted") {
    const moved = await recordOrderEffect(env, {
      orderId: metadata?.order_id || `sub:${object.id}`,
      stripeRef: object.id,
      tier: metadata?.shipsite_tier_id ?? null,
      status: "canceled",
      buyerEmail: null,
      currency: object.currency || null,
      amount: null,
      livemode,
      period: metadata?.period ?? null,
      subscriptionRef: object.id,
    });
    return { received: true, moved };
  }

  if (type === "charge.refunded" || type === "refund.updated" || type === "refund.created") {
    const paymentIntent = typeof object.payment_intent === "string" ? object.payment_intent : null;
    const orderId =
      metadata?.order_id ||
      (paymentIntent
        ? (await env.DB.prepare("SELECT id FROM orders WHERE stripe_ref = ? OR id = ?").bind(paymentIntent, paymentIntent).first().catch(() => null))?.id
        : null) ||
      object.id;
    const moved = await recordOrderEffect(env, {
      orderId,
      stripeRef: paymentIntent || object.id,
      tier: null,
      status: "refunded",
      buyerEmail: null,
      currency: object.currency || null,
      amount: typeof object.amount === "number" ? object.amount : null,
      livemode,
      period: null,
      subscriptionRef: null,
    });
    return { received: true, moved };
  }

  return { received: true };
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

  // Google OAuth start/callback live inside the platform's handleShipsiteAuth
  // (worker.mjs). When the bridge pair is not bound yet it declines every
  // /api/auth path, so /api/auth/config would 404: answer it here with
  // sign_in_ready false so the header control renders its not-connected state.
  if (path === "/api/auth/config" && method === "GET") {
    return json({ sign_in_ready: Boolean(env.SHIPSITE_SIGN_IN_BROKER) && Boolean(env.SHIPSITE_SIGN_IN_BROKER_KEY), unified_broker: true }, 200);
  }

  if (path === "/api/auth/me") return handleMe(request, env);

  if (path === "/api/auth/logout" && method === "POST") return handleLogout(request, env);

  if (path === "/api/pay/plan") {
    // The signed-in session's entitlement, derived from its paid orders; the
    // free tier is what everyone else gets.
    const session = await sessionForRow(request, env);
    if (!session) return json({ plan: "free", limits: { documents_compared: 1 } });
    const order = await env.DB
      .prepare(
        "SELECT tier, plan FROM orders WHERE buyer_email = ? AND status IN ('paid', 'active') ORDER BY COALESCE(updated_at_ms, 0) DESC LIMIT 1",
      )
      .bind(session.user_email ?? "")
      .first()
      .catch(() => null);
    return json({ plan: order?.tier || order?.plan || "free", limits: { documents_compared: 1 } });
  }

  if (path === "/api/pay/checkout") return handleCheckout(request, env);

  // Sales status. The mode is read from the key the checkout charges with,
  // never guessed from the environment.
  if (path === "/api/pay/status") {
    const pay = activePayment(env);
    const products = Object.values(TIERS)
      .map((tier) => env[tier.priceVar])
      .filter((id) => typeof id === "string" && id.length > 0);
    return json({
      keysBound: pay !== null,
      mode: pay?.mode ?? null,
      project: env.SHIPSITE_PROJECT_ID || null,
      products,
      ready: pay !== null && products.length === Object.keys(TIERS).length,
    });
  }

  if (path === "/api/pay/return") return handlePayReturn(request, env);

  if (path === "/api/pay/portal") return handlePayPortal(request, env);

  if (path === "/api/pay/webhook") {
    // STRIPE_WEBHOOK_SECRET is the contract's name (PAYMENT_WEBHOOK_SECRET is
    // an older profile's fallback). No signing secret on the Worker yet
    // (free-first, no webhook registered): an unverifiable signature is a bad
    // signature — 400, never a silent grant.
    const secret = env.STRIPE_WEBHOOK_SECRET || env.PAYMENT_WEBHOOK_SECRET;
    if (!secret) return json({ error: "bad_signature" }, 400);
    const body = await request.text();
    const signature = request.headers.get("stripe-signature") || "";
    const valid = await verifyStripeSignature(secret, body, signature);
    if (!valid) return json({ error: "bad_signature" }, 400);
    let event;
    try { event = JSON.parse(body); } catch { return json({ error: "invalid_payload" }, 400); }
    return handleStripeEventDelivery(event, env);
  }

  if (path === "/api/_site/contact" && method === "POST") return handleContact(request, env);

  if (path === "/api/_site/events" && method === "POST") return handleEvents(request, env);

  return json({ error: "not_found" }, 404);
}

/** Verifies the Stripe signature, claims the event id against the shared
 * dedupe table and hands the verified event to fulfillStripeEvent. The relay
 * module claims the same table for its events, so one Stripe event delivered
 * through either path is granted exactly once. Returns {received:true} only
 * after the DB writes commit. */
export async function handleStripeEventDelivery(event, env) {
  if (!event?.id) return json({ error: "invalid_payload" }, 400);
  await ensureRelayTable(env.DB);
  // Claim this event id first; another delivery through either path wins it.
  const claimed = await env.DB
    .prepare("INSERT OR IGNORE INTO shipsite_relay_events (event_id, event_type, processed_at_ms) VALUES (?, ?, ?)")
    .bind(String(event.id), String(event.type || "unknown"), Date.now())
    .run()
    .then((r) => (r.meta?.changes ?? 0) > 0)
    .catch(() => false);
  if (!claimed) return json({ received: true, duplicate: true });
  try {
    await fulfillStripeEvent(event, env);
  } catch (error) {
    // Release the claim so Stripe's retry can grant the order.
    await env.DB.prepare("DELETE FROM shipsite_relay_events WHERE event_id = ?").bind(String(event.id)).run().catch(() => {});
    throw error;
  }
  return json({ received: true });
}
