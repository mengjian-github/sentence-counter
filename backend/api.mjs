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

/** The Stripe secret checkout would charge with. In the preview environment
 *  the bound prices are Stripe TEST price ids, so the test key is preferred
 *  there (mode/scope must match); production stays live-first. */
function paySecret(env) {
  const candidates = env.SHIPSITE_ENVIRONMENT === "preview"
    ? [env.PAYMENT_TEST_SECRET_KEY, env.PAYMENT_SECRET_KEY]
    : [env.PAYMENT_SECRET_KEY, env.PAYMENT_TEST_SECRET_KEY];
  for (const secret of candidates) {
    if (typeof secret === "string" && secret.length > 0) return secret;
  }
  return "";
}

/** The mode the checkout would charge with, read from the key itself. */
function paymentMode(env) {
  const secret = paySecret(env);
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

/** One Stripe v1 GET with query params; returns the parsed JSON. */
async function stripeGet(secret, path, params) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null) query.append(key, String(value));
  }
  const response = await fetch(`https://api.stripe.com/v1${path}?${query.toString()}`, {
    headers: { authorization: `Bearer ${secret}` },
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data?.error?.message || `stripe_${response.status}`);
  return data;
}

/** One Stripe v1 POST with form-encoded params; returns the parsed JSON. */
async function stripePost(secret, path, params) {
  const body = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null) body.append(key, String(value));
  }
  const response = await fetch(`https://api.stripe.com/v1${path}`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${secret}`,
      "content-type": "application/x-www-form-urlencoded;charset=UTF-8",
    },
    body: body.toString(),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data?.error?.message || `stripe_${response.status}`);
  return data;
}

/** GET /api/pay/portal — a Stripe customer portal session for the signed-in
 *  buyer. Free-first (no payment key bound) keeps it closed; a visitor without
 *  a session is asked to sign in; otherwise the customer is looked up by email
 *  (created on first use) and the browser is redirected to the portal. */
async function handlePayPortal(request, env) {
  const secret = paySecret(env);
  if (typeof secret !== "string" || secret.length === 0) return json({ error: "portal_not_available" }, 409);
  const session = await sessionForRow(request, env);
  const email = session?.user_email ?? "";
  if (!session || !email) {
    // A visitor who clicks the pricing page's manage/cancel link is sent to
    // sign in first, then back here — never a bare JSON 401 in the browser.
    const returnTo = encodeURIComponent("/api/pay/portal");
    if (isBrowser(request)) return redirect(`/api/auth/google/start?returnTo=${returnTo}`, 302);
    return json({ error: "signed_out", signIn: `/api/auth/google/start?returnTo=${returnTo}` }, 401);
  }
  try {
    let customer = null;
    const found = await stripeGet(secret, "/customers", { email, limit: 1 });
    if (Array.isArray(found.data) && found.data.length > 0) customer = found.data[0];
    else customer = await stripePost(secret, "/customers", { email });
    const origin = new URL(request.url).origin;
    const portal = await stripePost(secret, "/billing_portal/sessions", {
      customer: customer.id,
      return_url: `${origin}/pricing/`,
    });
    return redirect(portal.url, 303);
  } catch {
    return json({ error: "portal_session_failed" }, 502);
  }
}

/** The tiers for sale: each charges exactly the page's amount and period. */
const CHECKOUT_PLANS = {
  pro: { period: "monthly", priceEnv: "PAYMENT_PRICE_PRO_MONTHLY", amount: 700, name: "Pro monthly" },
  "pro-annual": { period: "annual", priceEnv: "PAYMENT_PRICE_PRO_ANNUAL", amount: 6000, name: "Pro annual" },
};

const CRAWLER_RE = /bot|crawler|spider|crawl|slurp|bingpreview|facebookexternalhit|embedly|preview/i;

/** GET /api/pay/checkout?plan=<tier> — validates the tier, binds a pending
 *  order to the signed-in buyer, creates the Stripe subscription Checkout
 *  Session for that tier's price and redirects the browser to it. */
async function handlePayCheckout(request, env) {
  const url = new URL(request.url);
  const planId = (url.searchParams.get("plan") || "").trim();
  const plan = Object.prototype.hasOwnProperty.call(CHECKOUT_PLANS, planId) ? CHECKOUT_PLANS[planId] : null;
  if (!plan) return json({ error: "unknown_plan" }, 400);
  const period = url.searchParams.get("period");
  if (period && period !== plan.period) return json({ error: "wrong_period" }, 400);

  const agent = request.headers.get("user-agent") || "";
  if (CRAWLER_RE.test(agent)) return redirect("/pricing/", 302);

  const secret = paySecret(env);
  if (typeof secret !== "string" || secret.length === 0) return json({ error: "checkout_not_available" }, 409);
  const price = env[plan.priceEnv];
  if (typeof price !== "string" || price.length === 0) return json({ error: "price_not_configured" }, 503);

  const session = await sessionForRow(request, env);
  if (!session || !session.user_email) {
    const returnTo = encodeURIComponent(`/api/pay/checkout?plan=${encodeURIComponent(planId)}`);
    if (isBrowser(request)) return redirect(`/api/auth/google/start?returnTo=${returnTo}`, 302);
    return json({ error: "sign_in_required", signIn: `/api/auth/google/start?returnTo=${returnTo}` }, 401);
  }

  const origin = new URL(request.url).origin;
  const projectId = env.SHIPSITE_PROJECT_ID || "";
  const mode = paymentMode(env);
  const livemode = mode === "live";
  const orderId = `ord_${crypto.randomUUID().replace(/-/g, "")}`;
  const now = Date.now();
  try {
    await env.DB.prepare(
      "INSERT INTO orders (id, stripe_ref, plan, status, buyer_email, tier, currency, amount, livemode, period, updated_at_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
      .bind(orderId, null, planId, "pending", session.user_email, planId, "usd", plan.amount, livemode ? 1 : 0, plan.period, now)
      .run();
  } catch {
    return json({ error: "order_save_failed" }, 500);
  }

  try {
    const metadata = {
      shipsite_project_id: projectId,
      shipsite_tier_id: planId,
      order_id: orderId,
      period: plan.period,
    };
    const params = {
      mode: "subscription",
      customer_email: session.user_email,
      client_reference_id: orderId,
      "line_items[0][price]": price,
      "line_items[0][quantity]": 1,
      success_url: `${origin}/api/pay/return?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/pricing/`,
    };
    for (const [key, value] of Object.entries(metadata)) {
      params[`metadata[${key}]`] = value;
      params[`subscription_data[metadata][${key}]`] = value;
    }
    const checkout = await stripePost(secret, "/checkout/sessions", params);
    if (!checkout?.url || !checkout?.id) throw new Error("checkout_session_failed");
    await env.DB.prepare("UPDATE orders SET stripe_ref = ?, updated_at_ms = ? WHERE id = ?")
      .bind(checkout.id, Date.now(), orderId)
      .run();
    return redirect(checkout.url, 303);
  } catch {
    await env.DB.prepare("DELETE FROM orders WHERE id = ? AND status = 'pending'").bind(orderId).run().catch(() => {});
    return json({ error: "checkout_session_failed" }, 502);
  }
}

/** GET /api/pay/return — retrieves the original Checkout Session server-side,
 *  verifies it is this project's and bound to our saved order, and grants
 *  only when Stripe reports it paid (the same idempotent grant as the webhook). */
async function handlePayReturn(request, env) {
  const url = new URL(request.url);
  const sessionId = (url.searchParams.get("session_id") || "").trim();
  if (!sessionId) return redirect("/pricing/", 303);
  const secret = paySecret(env);
  if (typeof secret !== "string" || secret.length === 0) return redirect("/pricing/", 303);
  try {
    const checkout = await stripeGet(secret, `/checkout/sessions/${encodeURIComponent(sessionId)}`, {});
    const metadata = checkout?.metadata || {};
    const projectId = env.SHIPSITE_PROJECT_ID || null;
    if (projectId && String(metadata.shipsite_project_id || "") !== projectId) {
      return redirect("/pricing/", 303);
    }
    const orderId = metadata.order_id;
    const order = orderId
      ? await env.DB.prepare("SELECT id, stripe_ref, status FROM orders WHERE id = ?").bind(orderId).first().catch(() => null)
      : null;
    if (!order || order.stripe_ref !== checkout.id) return redirect("/pricing/", 303);
    if (checkout.payment_status === "paid" && checkout.status === "complete") {
      await recordOrderEffect(env, {
        orderId,
        stripeRef: checkout.id,
        tier: metadata.shipsite_tier_id || order.id,
        status: "paid",
        buyerEmail: checkout.customer_details?.email || checkout.customer_email || null,
        currency: checkout.currency || null,
        amount: typeof checkout.amount_total === "number" ? checkout.amount_total : null,
        livemode: Boolean(checkout.livemode),
        period: metadata.period ?? null,
        subscriptionRef: checkout.subscription || null,
      });
      return redirect("/pricing/?checkout=success", 303);
    }
    return redirect("/pricing/?checkout=pending", 303);
  } catch {
    return redirect("/pricing/", 303);
  }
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

  if (path === "/api/pay/plan") return handleToolAllowance(request,env,false);
  if (path === "/api/pay/use-tool") return handleToolAllowance(request,env,true);

  if (path === "/api/pay/checkout") return handlePayCheckout(request, env);

  // Sales status. Without payment keys the site is closed:
  // keysBound=false and no mode (mode is read from the key the checkout
  // would charge with, never guessed from the environment).
  if (path === "/api/pay/status") {
    const mode = paymentMode(env);
    const products = [];
    for (const plan of Object.values(CHECKOUT_PLANS)) {
      const price = env[plan.priceEnv];
      if (typeof price === "string" && price.length > 0) products.push(price);
    }
    return json(
      { keysBound: mode !== null, mode, project: env.SHIPSITE_PROJECT_ID || null, products, ready: mode !== null && products.length === Object.keys(CHECKOUT_PLANS).length }
    );
  }

  if (path === "/api/pay/return") return handlePayReturn(request, env);

  if (path === "/api/pay/portal" || path === "/api/pay/portal/") return handlePayPortal(request, env);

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

// The editor stays local. Only an operation name and the number of input
// documents reach this endpoint. An export of an existing result is free.
async function toolPlan(request, env) {
  const visitor = await sessionForRow(request, env);
  if (!visitor) return { signedIn: false, plan: "free" };
  const basic = { signedIn: true, plan: "free" };
  if (!visitor.user_email || !visitor.user_sub) return basic;
  const mode = paymentMode(env);
  if (!mode) return basic;
  const paid = await env.DB.prepare(
    `SELECT COALESCE(NULLIF(o.tier,''),o.plan) AS plan FROM orders o
     WHERE o.buyer_email = ? AND o.livemode = ? AND o.status IN ('paid','active')
       AND COALESCE(NULLIF(o.tier,''),o.plan) IN ('pro','pro-annual')
       AND NOT EXISTS (SELECT 1 FROM orders stop
         WHERE stop.subscription_ref = o.subscription_ref AND stop.livemode = o.livemode
           AND stop.status IN ('canceled','refunded') AND stop.updated_at_ms >= o.updated_at_ms)
     ORDER BY o.updated_at_ms DESC LIMIT 1`
  ).bind(visitor.user_email,mode === "live" ? 1 : 0).first();
  return paid ? { signedIn: true, plan: paid.plan, subject: visitor.user_sub } : basic;
}

async function handleToolAllowance(request, env, use) {
  const reply = (data,status = 200) => json(data,status,{"cache-control":"private, no-store"});
  if (request.method !== (use ? "POST" : "GET")) return reply({error:"method"},405);
  let action;
  if (use) {
    if (request.headers.get("Origin") !== new URL(request.url).origin ||
        request.headers.get("Content-Type")?.split(";")[0] !== "application/json") {
      return reply({error:"origin_or_type"},403);
    }
    const input = await request.json().catch(() => null);
    action = input?.action;
    if (Object.keys(input ?? {}).some(k => !["action","documents"].includes(k)) ||
        !(action === "report" && input.documents === 1 ||
          action === "compare" && Number.isInteger(input.documents) && input.documents >= 2 && input.documents <= 5)) {
      return reply({error:"invalid_operation"},400);
    }
  }
  try {
    const {signedIn,plan,subject} = await toolPlan(request,env);
    if (!use) return reply({signedIn,plan,limits:{
      documents_compared:subject ? 5 : 1, comparisons_per_month:subject ? 100 : 0,
      custom_reports_per_month:subject ? 100 : 0
    }});
    if (!subject) return reply({error:signedIn ? "pro_required" : "sign_in"},signedIn ? 403 : 401);
    // Month is UTC. One row per account and operation, reset on the first use
    // of the next month. Concurrent requests share the same atomic limit.
    await env.DB.prepare(`CREATE TABLE IF NOT EXISTS sentence_tool_usage (
      subject TEXT NOT NULL, operation TEXT NOT NULL, month TEXT NOT NULL,
      used INTEGER NOT NULL, PRIMARY KEY(subject,operation))`).run();
    const row = await env.DB.prepare(`INSERT INTO sentence_tool_usage(subject,operation,month,used)
      VALUES (?, ?, strftime('%Y-%m','now'), 1)
      ON CONFLICT(subject,operation) DO UPDATE SET
        used = CASE WHEN month = excluded.month THEN used+1 ELSE 1 END, month = excluded.month
      WHERE month < excluded.month OR (month = excluded.month AND used < 100)
      RETURNING used`).bind(subject,action).first();
    return row ? reply({ok:true,remaining:100-row.used}) : reply({error:"monthly_limit"},429);
  } catch {
    return reply({error:"allowance_unavailable"},503);
  }
}
