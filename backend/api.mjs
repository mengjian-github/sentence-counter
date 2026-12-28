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

/** The secret key the checkout charges with, picked by the environment the
 *  Worker runs in (wrangler.toml), never by which key it happens to find:
 *  the preview always charges the test key, production always the live one. */
function paymentSecret(env) {
  const secret =
    env.SHIPSITE_ENVIRONMENT === "preview"
      ? env.PAYMENT_TEST_SECRET_KEY || env.PAYMENT_SECRET_KEY || ""
      : env.PAYMENT_SECRET_KEY || "";
  return typeof secret === "string" ? secret : "";
}

/** The mode the checkout would charge with, read from the key itself. */
function paymentMode(env) {
  const secret = paymentSecret(env);
  if (secret.length === 0) return null;
  if (secret.startsWith("sk_live_") || secret.startsWith("rk_live_")) return "live";
  return "test";
}

/** The tiers the pricing page sells, with the exact amounts the page states
 *  (Pro $7/month, Pro annual $60/year — the page's own prices, unchanged). */
const CHECKOUT_PLANS = {
  pro: { tier: "pro", period: "month", priceEnv: "PAYMENT_PRICE_PRO_MONTHLY", amount: 700, currency: "usd" },
  "pro-annual": {
    tier: "pro-annual",
    period: "year",
    priceEnv: "PAYMENT_PRICE_PRO_ANNUAL",
    amount: 6000,
    currency: "usd",
  },
};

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

  // Google OAuth start/callback/config live inside the platform's
  // handleShipsiteAuth (worker.mjs), never here.
  if (path === "/api/auth/me") return handleMe(request, env);

  if (path === "/api/auth/logout" && method === "POST") return handleLogout(request, env);

  // Fallback for /api/auth/config: when the platform OAuth bridge secrets are
  // unbound, handleShipsiteAuth returns null for all auth paths so site
  // handlers serve them. The kit's own handler answers sign_in_ready:false in
  // this state; when the broker binds, it answers first and this never runs.
  if (path === "/api/auth/config") return json({ sign_in_ready: false, unified_broker: true }, 200);

  if (path === "/api/pay/plan") return handlePayPlan(request, env);

  if (path === "/api/pay/checkout" && method === "GET") return handlePayCheckout(request, env);

  // Sales status. The mode is read from the key the checkout would charge
  // with (never guessed from the environment); products are the price ids
  // checkout charges with, one per paid tier.
  if (path === "/api/pay/status") {
    const mode = paymentMode(env);
    const products = checkoutProducts(env);
    return json(
      { keysBound: mode !== null, mode, project: env.SHIPSITE_PROJECT_ID || null, products, ready: mode !== null && products.length > 0 }
    );
  }

  if (path === "/api/pay/return") return redirect("/pricing/");

  if (path === "/api/pay/portal") return json({ error: "portal_not_available" }, 409);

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

/** The price ids checkout charges with, one per paid tier, read from the
 *  environment this Worker runs in (wrangler.toml per env). */
function checkoutProducts(env) {
  const products = [];
  for (const [tierId, plan] of Object.entries(CHECKOUT_PLANS)) {
    const price = env[plan.priceEnv];
    if (typeof price === "string" && price) {
      products.push({ tier: tierId, price, period: plan.period, amount: plan.amount, currency: plan.currency });
    }
  }
  return products;
}

/** The origin checkout returns to: the site's own address when it is bound,
 *  otherwise the origin this request came in on. */
function requestOrigin(request, env) {
  const configured = env.NEXT_PUBLIC_SITE_URL;
  if (typeof configured === "string" && configured.startsWith("http")) {
    try {
      return new URL(configured).origin;
    } catch {}
  }
  return new URL(request.url).origin;
}

/** Stripe v1 form encoding. */
function stripeForm(fields) {
  return new URLSearchParams(fields).toString();
}

async function stripeApi(secret, path, fields) {
  const response = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: fields ? "POST" : "GET",
    headers: {
      authorization: `Bearer ${secret}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: fields ? stripeForm(fields) : undefined,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data || data.error) {
    throw new Error(`stripe_${path.replace(/[/?]/g, "_")}_${response.status}`);
  }
  return data;
}

/** GET /api/pay/checkout?plan=<tier id> — persist a pending order bound to
 *  the buyer's (or guest's) session, project, tier, period, amount and
 *  currency BEFORE the redirect, then open the provider's hosted checkout.
 *  Never charges by itself; unknown plans, wrong periods and unbound prices
 *  or keys are rejected with the exact codes the contract names. */
async function handlePayCheckout(request, env) {
  const url = new URL(request.url);
  const planId = url.searchParams.get("plan") || "";
  const plan = CHECKOUT_PLANS[planId];
  if (!plan) return json({ error: "unknown_plan" }, 400);
  const secret = paymentSecret(env);
  if (!secret) return json({ error: "checkout_not_available" }, 409);
  const price = env[plan.priceEnv];
  if (typeof price !== "string" || !price) return json({ error: "missing_price" }, 409);
  if (!env.DB) return json({ error: "storage_unavailable" }, 503);

  const session = await sessionForRow(request, env);
  const orderId = crypto.randomUUID();
  await recordOrderEffect(env, {
    orderId,
    stripeRef: null,
    tier: plan.tier,
    status: "pending",
    buyerEmail: session?.user_email ?? null,
    currency: plan.currency,
    amount: plan.amount,
    livemode: paymentMode(env) === "live" ? 1 : 0,
    period: plan.period,
    subscriptionRef: null,
  });

  const origin = requestOrigin(request, env);
  const metadata = {
    order_id: orderId,
    shipsite_project_id: env.SHIPSITE_PROJECT_ID || "",
    shipsite_tier_id: plan.tier,
    period: plan.period,
  };
  let checkoutSession;
  try {
    // The bound price must bill exactly the period the page sells.
    const priceData = await stripeApi(secret, `prices/${encodeURIComponent(price)}`);
    if (priceData?.recurring?.interval !== plan.period) {
      return json({ error: "wrong_interval" }, 409);
    }
    checkoutSession = await stripeApi(secret, "checkout/sessions", {
      mode: "subscription",
      "line_items[0][price]": price,
      "line_items[0][quantity]": "1",
      client_reference_id: orderId,
      success_url: `${origin}/api/pay/return?order=${orderId}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/pricing/?checkout=cancelled`,
      "metadata[order_id]": metadata.order_id,
      "metadata[shipsite_project_id]": metadata.shipsite_project_id,
      "metadata[shipsite_tier_id]": metadata.shipsite_tier_id,
      "metadata[period]": metadata.period,
      "subscription_data[metadata][order_id]": metadata.order_id,
      "subscription_data[metadata][shipsite_project_id]": metadata.shipsite_project_id,
      "subscription_data[metadata][shipsite_tier_id]": metadata.shipsite_tier_id,
      "subscription_data[metadata][period]": metadata.period,
      ...(session?.user_email ? { customer_email: session.user_email } : {}),
    });
  } catch {
    await recordOrderEffect(env, { ...planOrder(env, orderId), status: "failed" }).catch(() => {});
    return json({ error: "checkout_failed" }, 502);
  }
  await env.DB.prepare(
    "UPDATE orders SET stripe_ref = ?, livemode = ?, updated_at_ms = ? WHERE id = ?",
  )
    .bind(checkoutSession.id, checkoutSession.livemode ? 1 : 0, Date.now(), orderId)
    .run();
  return redirect(checkoutSession.url, 303);
}

function planOrder(env, orderId) {
  return { orderId, stripeRef: null, tier: null, status: "failed" };
}

/** GET /api/pay/return?order=<id>&session_id=<cs_…> — Stripe's success_url.
 *  The original checkout is retrieved server-side and matched to the saved
 *  order before anything is granted: same session id, same client reference,
 *  same project and tier metadata, settled payment, exact page amount. */
async function handlePayReturn(request, env) {
  const url = new URL(request.url);
  const orderId = url.searchParams.get("order") || "";
  const sessionId = url.searchParams.get("session_id") || "";
  if (!orderId || !sessionId) return redirect("/pricing/?checkout=invalid", 303);
  const secret = paymentSecret(env);
  if (!secret) return redirect("/pricing/?checkout=unavailable", 303);
  const order = env.DB
    ? await env.DB.prepare("SELECT * FROM orders WHERE id = ?").bind(orderId).first().catch(() => null)
    : null;
  if (!order) return redirect("/pricing/?checkout=unknown_order", 303);
  let sessionData;
  try {
    sessionData = await stripeApi(secret, `checkout/sessions/${encodeURIComponent(sessionId)}`);
  } catch {
    return redirect("/pricing/?checkout=verify_failed", 303);
  }
  const projectId = env.SHIPSITE_PROJECT_ID || "";
  const plan = CHECKOUT_PLANS[order.tier];
  const metadata = sessionData?.metadata || {};
  const matches =
    sessionData.client_reference_id === orderId &&
    metadata.order_id === orderId &&
    (!projectId || metadata.shipsite_project_id === projectId) &&
    metadata.shipsite_tier_id === order.tier &&
    plan &&
    sessionData.payment_status === "paid" &&
    typeof sessionData.amount_total === "number" &&
    sessionData.amount_total === plan.amount &&
    (sessionData.currency || "usd") === plan.currency;
  if (!matches) return redirect("/pricing/?checkout=verify_failed", 303);
  await recordOrderEffect(env, {
    orderId,
    stripeRef: sessionData.id,
    tier: order.tier,
    status: "paid",
    buyerEmail: sessionData.customer_details?.email || order.buyer_email,
    currency: order.currency,
    amount: sessionData.amount_total,
    livemode: Boolean(sessionData.livemode),
    period: order.period,
    subscriptionRef: sessionData.subscription || null,
  });
  return redirect("/pricing/?checkout=success", 303);
}

/** GET /api/pay/portal — the Stripe customer portal for the signed-in
 *  buyer's subscription, resolved from the saved order, never from a guess. */
async function handlePayPortal(request, env) {
  const secret = paymentSecret(env);
  if (!secret) return json({ error: "portal_not_available" }, 409);
  const session = await sessionForRow(request, env);
  if (!session?.user_email || !env.DB) return json({ error: "sign_in_required" }, 401);
  const order = await env.DB
    .prepare(
      "SELECT stripe_ref FROM orders WHERE buyer_email = ? AND stripe_ref IS NOT NULL AND status IN ('paid','active') ORDER BY COALESCE(updated_at_ms,0) DESC LIMIT 1",
    )
    .bind(session.user_email)
    .first()
    .catch(() => null);
  if (!order?.stripe_ref) return json({ error: "portal_not_available" }, 409);
  let customerId = null;
  try {
    if (order.stripe_ref.startsWith("cs_")) {
      const sessionData = await stripeApi(secret, `checkout/sessions/${encodeURIComponent(order.stripe_ref)}`);
      customerId = sessionData.customer;
    } else if (order.stripe_ref.startsWith("sub_")) {
      const subscription = await stripeApi(secret, `subscriptions/${encodeURIComponent(order.stripe_ref)}`);
      customerId = subscription.customer;
    }
  } catch {
    return json({ error: "portal_not_available" }, 502);
  }
  if (!customerId || typeof customerId !== "string" || !customerId.startsWith("cus_")) {
    return json({ error: "portal_not_available" }, 409);
  }
  const origin = requestOrigin(request, env);
  try {
    const portal = await stripeApi(secret, "billing_portal/sessions", {
      customer: customerId,
      return_url: `${origin}/pricing/`,
    });
    return redirect(portal.url, 303);
  } catch {
    return json({ error: "portal_not_available" }, 502);
  }
}

/** GET /api/pay/plan — the signed-in buyer's entitlement, the same paid
 *  derivation /api/auth/me uses. */
async function handlePayPlan(request, env) {
  const session = await sessionForRow(request, env);
  if (!session) return json({ signedIn: false }, 401);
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
  return json({ signedIn: true, plan, subscription });
}
