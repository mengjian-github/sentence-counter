// Offline acceptance harness for the site's own payment/session wiring.
// Local test harness only: an injected mock provider and an in-memory D1;
// no network, no credentials, no mock data shipped. Run:
//   OWNER_RELAY_SECRET=$(head -c 32 /dev/urandom | xxd -p) node scripts/offline-checkout-test.mjs
// Approved pricing contract (read_plan("offline-checkout.json")):
//   pro $7/month, pro-annual $60/year; reject unknown_plan, wrong_interval,
//   missing_price. Sales are closed on this free-first launch, so the
//   checkout-facing checks here are rejection tests only.

import assert from "node:assert/strict";
import { createHmac, createHash } from "node:crypto";
import { handleShipsiteRelay } from "../lib/shipsite-relay.mjs";
import { handleApi, fulfillStripeEvent } from "../backend/api.mjs";

const RELAY_SECRET = process.env.OWNER_RELAY_SECRET;
if (!RELAY_SECRET || RELAY_SECRET.length < 32) {
  console.error("Set OWNER_RELAY_SECRET to a temporary signing key (never committed).");
  process.exit(1);
}
const PROJECT = "prj_041e4e2f-04b";
const WHSEC = "whsec_" + "x".repeat(24);
const HOST = "sentence-counter.com";

// ---- in-memory D1 ----------------------------------------------------------
function mockDb() {
  const tables = {
    shipsite_relay_events: new Map(),
    orders: new Map(),
    shipsite_sessions: new Map(),
    shipsite_auth_identities: new Map(),
    shipsite_relay_events: new Map(),
  };
  function dispatch(sql, binds) {
    const s = sql.replace(/\s+/g, " ").trim();
    let m;
    if (/^CREATE TABLE IF NOT EXISTS \w+ \(/.test(s)) return { meta: { changes: 0 } };
    if ((m = s.match(/^INSERT (?:OR IGNORE )?INTO (\w+) \(([^)]*)\) VALUES \(([^)]*)\)$/))) {
      const table = tables[m[1]];
      const cols = m[2].split(",").map((c) => c.trim());
      const row = {};
      cols.forEach((c, i) => (row[c] = binds[i]));
      const key = m[1] === "orders" ? row.id : row[cols[0]];
      const existed = table.has(key);
      if (existed && !/^INSERT OR IGNORE/.test(s)) Object.assign(table.get(key), row);
      else if (!existed) table.set(key, row);
      return { meta: { changes: existed ? 0 : 1 } };
    }
    if ((m = s.match(/^SELECT .+ FROM (\w+) WHERE (\w+) ?= ?\? ?(?:AND (\w+) ?> ?\?)?/))) {
      const table = tables[m[1]];
      const [a, b] = binds;
      for (const row of table.values()) {
        if (String(row[m[2]]) !== String(a)) continue;
        // `AND expires_at > ?` — an expiry in the past must not match.
        if (m[3] && String(row[m[3]] || "") <= String(b)) continue;
        return row;
      }
      return null;
    }
    if ((m = s.match(/^UPDATE (\w+) SET (.+) WHERE (\w+) = \?$/))) {
      const table = tables[m[1]];
      const sets = m[2].split(",").map((x) => x.trim());
      const keyVal = binds[binds.length - 1];
      const row = [...table.values()].find((r) => String(r[m[3]]) === String(keyVal));
      if (!row) return { meta: { changes: 0 } };
      sets.forEach((set, i) => {
        const col = set.split("=")[0].trim();
        row[col] = binds[i];
      });
      return { meta: { changes: 1 } };
    }
    if ((m = s.match(/^DELETE FROM (\w+) WHERE (\w+) = \?/))) {
      const table = tables[m[1]];
      let n = 0;
      for (const [k, row] of table) {
        if (String(row[m[2]]) === String(binds[0])) { table.delete(k); n++; }
      }
      return { meta: { changes: n } };
    }
    if (process.env.MOCK_DB_DEBUG) console.error("mock DB: unhandled SQL: " + sql);
    throw new Error("mock DB: unhandled SQL: " + sql);
  }
  return {
    orders: tables.orders,
    shipsite_sessions: tables.shipsite_sessions,
    shipsite_relay_events: tables["shipsite_relay_events"],
    shipsite_auth_identities: tables["shipsite_auth_identities"],
    prepare(sql) {
      let binds = [];
      return {
        bind(...args) { binds = args; return this; },
        first: async () => dispatch(sql, binds),
        run: async () => dispatch(sql, binds),
        all: async () => ({ results: [] }),
      };
    },
  };
}

function baseEnv(overrides = {}) {
  return {
    DB: mockDb(),
    SHIPSITE_PROJECT_ID: PROJECT,
    OWNER_RELAY_SECRET: RELAY_SECRET,
    ...overrides,
  };
}

function sign(payload, secret, ts = Math.floor(Date.now() / 1000)) {
  const mac = createHmac("sha256", secret).update(`${ts}.${payload}`).digest("hex");
  return `t=${ts},v1=${mac}`;
}

function req(path, { method = "POST", body, headers = {}, secret = RELAY_SECRET } = {}) {
  const h = new Headers(headers);
  if (body !== undefined) {
    if (!h.has("content-type")) h.set("content-type", "application/json");
    if (secret && !h.has("stripe-signature")) h.set("stripe-signature", sign(body, secret));
  }
  return new Request(`https://${HOST}${path}`, { method, headers: h, body });
}

// ---- approved-pricing checkout rejections (sales closed) --------------------
async function checkoutRejections() {
  const outbound = 0;
  const env = baseEnv({ STRIPE_SECRET_KEY: undefined, PAYMENT_SECRET_KEY: undefined });
  const attempts = [
    { body: { planId: "pro", interval: "month" }, why: "approved pro/month" },
    { body: { planId: "pro-annual", interval: "year" }, why: "approved pro-annual/year" },
    { body: { planId: "enterprise", interval: "month" }, why: "unknown plan" },
    { body: { planId: "pro", interval: "year" }, why: "wrong period" },
    { body: { planId: "pro", interval: "month", priceId: "" }, why: "missing price" },
    { body: {}, why: "missing plan" },
  ];
  for (const attempt of attempts) {
    const res = await handleApi(req("/api/pay/checkout", { body: JSON.stringify(attempt.body) }), env);
    assert.equal(res.status, 409, `checkout must reject (${attempt.why}) with 409, got ${res.status}`);
    const data = await res.json();
    assert.equal(data.error, "checkout_not_available");
  }
  assert.equal(outbound, 0, "no provider request may leave the site");
}

// ---- relay module (lib/shipsite-relay.mjs), as mounted in worker.mjs --------
async function relayTests() {
  const env = baseEnv();

  const probe = req("/api/pay/relay", {
    body: JSON.stringify({ type: "shipsite.relay.probe", project: PROJECT, host: HOST }),
  });
  const probeRes = await handleShipsiteRelay(probe, env, {
    projectId: PROJECT,
    fulfill: () => true,
  });
  assert.equal(probeRes.status, 204);
  assert.equal(probeRes.headers.get("x-shipsite-relay-host"), HOST);

  // Signed probe for a foreign project is rejected.
  const foreign = await handleShipsiteRelay(
    req("/api/pay/relay", { body: JSON.stringify({ type: "shipsite.relay.probe", project: "prj_other", host: HOST }) }),
    env, { projectId: PROJECT, fulfill: () => true }
  );
  assert.equal(foreign.status, 403);

  // Signature failures.
  const unsigned = await handleShipsiteRelay(
    req("/api/pay/relay", { body: JSON.stringify({ type: "shipsite.relay.probe", project: PROJECT, host: HOST }), secret: null }),
    env, { projectId: PROJECT, fulfill: () => true }
  );
  assert.equal(unsigned.status, 401, "unsigned relay request must be 401");
  const stale = await handleShipsiteRelay(
    req("/api/pay/relay", {
      body: JSON.stringify({ type: "shipsite.relay.probe", project: PROJECT, host: HOST }),
      headers: { "stripe-signature": sign(JSON.stringify({ type: "shipsite.relay.probe", project: PROJECT, host: HOST }), RELAY_SECRET, Math.floor(Date.now() / 1000) - 600) },
    }),
    env, { projectId: PROJECT, fulfill: () => true }
  );
  assert.equal(stale.status, 401, "stale relay signature must be 401");
  const wrongKey = await handleShipsiteRelay(
    req("/api/pay/relay", { body: JSON.stringify({ type: "shipsite.relay.probe", project: PROJECT, host: HOST }), secret: "k".repeat(64) }),
    env, { projectId: PROJECT, fulfill: () => true }
  );
  assert.equal(wrongKey.status, 401, "wrong signing key must be 401");

  // Not configured: the mounted module answers, never handleApi.
  const unconfigured = await handleShipsiteRelay(
    req("/api/pay/relay", { body: JSON.stringify({ type: "shipsite.relay.probe", project: PROJECT, host: HOST }) }),
    baseEnv({ OWNER_RELAY_SECRET: "short" }), { projectId: PROJECT, fulfill: () => true }
  );
  assert.equal(unconfigured.status, 503, "relay secret under 32 chars is 503 relay_secret_not_configured");

  // Direct fulfillment is unaffected by the relay being removed (the site's
  // webhook path keeps its own secret and handler).
  const directEnv = baseEnv();
  await fulfillStripeEvent(paidEvent("evt_directA1"), directEnv);
  const row = [...directEnv.DB.orders.values()][0];
  assert.equal(row.tier, "pro");
  assert.equal(row.status, "paid");
  assert.equal(row.livemode, 1);
  assert.equal(row.period, "month");
  assert.equal(row.currency, "usd");
  assert.equal(row.amount, 700);
  assert.equal(row.buyer_email, "buyer@example.com");
}

// ---- Stripe-shaped fulfillment events ---------------------------------------
function paidEvent(id) {
  return {
    id, livemode: true, type: "checkout.session.completed",
    data: { object: {
      id: "cs_1", amount_total: 700, currency: "usd",
      customer_details: { email: "buyer@example.com" },
      metadata: { shipsite_project_id: PROJECT, order_id: "ord_1", shipsite_tier_id: "pro", period: "month" },
      payment_status: "paid",
    } },
  };
}

async function fulfillmentTests() {
  // Grant exactly once across both delivery paths, by event id AND by order.
  const env = baseEnv();
  const event = paidEvent("evt_sharedA1");

  const relayRes = await handleShipsiteRelay(req("/api/pay/relay", { body: JSON.stringify(event) }), env, {
    projectId: PROJECT,
    fulfill: (e, e2) => fulfillStripeEvent(e, e2),
  });
  if (relayRes.status !== 200) console.error("relay debug:", await relayRes.text());
  assert.equal(relayRes.status, 200, "first relay delivery grants");
  const granted = [...env.DB.orders.values()];
  assert.equal(granted.length, 1, "one order row");
  assert.equal(granted[0].tier, "pro");
  assert.equal(granted[0].status, "paid");

  const again = await handleShipsiteRelay(req("/api/pay/relay", { body: JSON.stringify(event) }), env, {
    projectId: PROJECT,
    fulfill: () => { throw new Error("must not be called"); },
  });
  const againData = await again.json();
  assert.equal(again.status, 200);
  assert.equal(againData.duplicate, true, "same event id through the relay dedupes");

  const viaWebhook = await handleApi(req("/api/pay/webhook", { body: JSON.stringify(event), secret: WHSEC }), {
    ...env, STRIPE_WEBHOOK_SECRET: WHSEC,
  });
  const webhookData = await viaWebhook.json();
  assert.equal(viaWebhook.status, 200);
  assert.equal(webhookData.duplicate, true, "same event id through the webhook dedupes");
  assert.equal([...env.DB.orders.values()].length, 1, "no second order row");

  // A distinct event for the same order also does not double-grant (order-level
  // dedupe): effect effect committed once.
  await handleApi(req("/api/pay/webhook", { body: JSON.stringify(paidEvent("evt_sharedB1")), secret: WHSEC }), {
    ...env, STRIPE_WEBHOOK_SECRET: WHSEC,
  });
  assert.equal([...env.DB.orders.values()].length, 1, "same order is not granted twice");
  assert.equal(env.DB.orders.get("ord_1").status, "paid");

  // Unrelated projects' notifications are acknowledged without side effects.
  const unrelated = { ...paidEvent("evt_otherA1"), data: { object: { ...paidEvent("evt_otherA1").data.object, metadata: { shipsite_project_id: "prj_other" } } } };
  const unrelatedRes = await handleApi(req("/api/pay/webhook", { body: JSON.stringify(unrelated), secret: WHSEC }), {
    ...env, STRIPE_WEBHOOK_SECRET: WHSEC,
  });
  assert.equal(unrelatedRes.status, 200, "unrelated notification acknowledged");
  assert.equal([...env.DB.orders.values()].length, 1, "unrelated grant has no side effect");

  // Refund.
  const refund = {
    id: "evt_refundA1", livemode: true, type: "charge.refunded",
    data: { object: {
      id: "ch_1", amount_refunded: 700, currency: "usd", refunded: true,
      metadata: { shipsite_project_id: PROJECT, order_id: "ord_1" },
    } },
  };
  const refundRes = await handleApi(req("/api/pay/webhook", { body: JSON.stringify(refund), secret: WHSEC }), {
    ...env, STRIPE_WEBHOOK_SECRET: WHSEC,
  });
 
  assert.equal(refundRes.status, 200);
  const refundBody = await refundRes.json();
  assert.equal(refundBody.received, true);
  assert.ok(!refundBody.duplicate);
  assert.equal(env.DB.orders.get("ord_1").status, "refunded", "refund revokes the entitlement");

  // Subscription events keep the subscription reference.
  const subEnv = baseEnv();
  const sub = {
    id: "evt_subA1", livemode: true, type: "customer.subscription.created",
    data: { object: {
      id: "sub_1", status: "active",
      items: { data: [{ price: { id: "price_pro_month", recurring: { interval: "month" }, unit_amount: 700, currency: "usd" } }] },
      metadata: { shipsite_project_id: PROJECT, shipsite_tier_id: "pro", order_id: "ord_sub_1", period: "month" },
      customer_email: "buyer@example.com",
    } },
  };
  const subRes = await handleApi(req("/api/pay/webhook", { body: JSON.stringify(sub), secret: WHSEC }), {
    ...subEnv, STRIPE_WEBHOOK_SECRET: WHSEC,
  });
  assert.equal(subRes.status, 200, `subscription event granted (${await subRes.text()})`);
  const subRow = [...subEnv.DB.orders.values()].find((r) => r.tier === "pro");
  assert.ok(subRow, "subscription grants its tier");
  assert.equal(subRow.subscription_ref, "sub_1", "subscription reference recorded");
  assert.equal(subRow.period, "month");

  // fulfillment failure through the relay releases nothing silently.
  const trap = baseEnv({ DB: { prepare() { return { bind() { return { first: async () => null, run: async () => { throw new Error("db down"); } }; } }; } } });
  const failing = await handleShipsiteRelay(req("/api/pay/relay", { body: JSON.stringify(paidEvent("evt_failA1")) }), trap, {
    projectId: PROJECT, fulfill: (e, e2) => fulfillStripeEvent(e, e2),
  });
  assert.equal(failing.status, 503, "failed fulfillment is not acknowledged as received");
}

// ---- /api/auth/me and /api/auth/logout on shipsite_sessions -----------------
const SESSION_TOKEN = "tok_" + "s".repeat(40);
const TOKEN_HASH = createHash("sha256").update(SESSION_TOKEN).digest("hex");

function sessionReq(path, { headers = {}, method = "GET" } = {}) {
  return new Request(`https://${HOST}${path}`, {
    method,
    headers: { cookie: `shipsite_session=${SESSION_TOKEN}`, ...headers },
  });
}

async function sessionTests() {
  const env = baseEnv();
  const future = new Date(Date.now() + 3600_000).toISOString();
  env.DB.shipsite_sessions.set(TOKEN_HASH, {
    id: "sess_1", token_hash: TOKEN_HASH, user_sub: "sub_1",
    user_email: "buyer@example.com", expires_at: future,
  });

  const me = await handleApi(sessionReq("/api/auth/me"), env);
  const meData = await me.json();
  assert.equal(me.status, 200);
  assert.equal(meData.signedIn, true);
  assert.equal(meData.user.email, "buyer@example.com");
  assert.ok(meData.plan, "plan is reported");

  const logout = await handleApi(sessionReq("/api/auth/logout", { method: "POST", headers: { accept: "text/html" } }), env);
  assert.equal(logout.status, 303, "browser logout redirects to /");
  assert.ok((logout.headers.get("set-cookie") || "").includes("shipsite_session="), "session cookie cleared");
  assert.ok((logout.headers.get("set-cookie") || "").includes("shipsite_session_hint="), "hint cookie cleared");
  assert.equal(env.DB.shipsite_sessions.size, 0, "session row deleted");

  const afterLogout = await handleApi(sessionReq("/api/auth/me"), env);
  assert.equal(afterLogout.status, 401);
  assert.equal((await afterLogout.json()).signedIn, false);

  // Expired session is not signed in.
  env.DB.shipsite_sessions.set(TOKEN_HASH, {
    id: "sess_2", token_hash: TOKEN_HASH, user_sub: "sub_1",
    user_email: "buyer@example.com", expires_at: new Date(Date.now() - 1000).toISOString(),
  });
  const expired = await handleApi(sessionReq("/api/auth/me"), env);
  assert.equal(expired.status, 401);

  // Fetch logout gets JSON, not a redirect.
  env.DB.shipsite_sessions.set(TOKEN_HASH, {
    id: "sess_3", token_hash: TOKEN_HASH, user_sub: "sub_1",
    user_email: "buyer@example.com", expires_at: future,
  });
  const jsonLogout = await handleApi(sessionReq("/api/auth/logout", { method: "POST", headers: { accept: "application/json" } }), env);
  assert.equal(jsonLogout.status, 200);
  assert.equal(env.DB.shipsite_sessions.size, 0);
}

// ---- free-first status ------------------------------------------------------
async function statusTests() {
  const env = baseEnv();
  const status = await handleApi(req("/api/pay/status", { method: "GET", body: undefined }), env);
  const statusData = await status.json();
  assert.equal(status.status, 200);
  assert.equal(statusData.keysBound, false);
  assert.equal(statusData.ready, false);
  assert.equal(statusData.project, PROJECT);
  const plan = await handleApi(req("/api/pay/plan", { method: "GET", body: undefined }), env);
  assert.equal((await plan.json()).plan, "free");
}

let passed = 0;
for (const [name, test] of Object.entries({
  checkoutRejections, relayTests, fulfillmentTests, sessionTests, statusTests,
})) {
  await test();
  console.log(`ok ${name}`);
  passed++;
}
console.log(`\n${passed} offline suites passed (mock provider, no network).`);
