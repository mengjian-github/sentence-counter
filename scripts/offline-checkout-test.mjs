// Offline test harness for Sentence Counter's payment-surface contract
// (.shipsite/plan/backend-contract.md + offline-checkout.json). Runs the real
// backend/api.mjs handlers in-process with a mock environment: no network, no
// Stripe operations, no credentials read or written. The temporary signing
// key comes from OWNER_RELAY_SECRET in the harness environment only and is
// never printed.
//
//   OWNER_RELAY_SECRET=<temp key> node scripts/offline-checkout-test.mjs
//
// Sales are closed (free-first): /api/pay/checkout and /api/pay/portal answer
// their fixed 409 "not available" shapes, so no provider request is ever
// possible; the harness asserts that with a mock fetch that fails the run if
// it is ever called (no outbound request is allowed). The relay receiver is
// exercised with exactly the declared production settings plus the temporary
// signing key — no invented bindings.

import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { handleApi } from "../backend/api.mjs";

// Mock provider: any outbound call during the harness fails the test.
const outbound = [];
globalThis.fetch = async (input, init) => {
  outbound.push(String(typeof input === "string" ? input : input?.url));
  throw new Error(`outbound_request_forbidden: ${outbound[outbound.length - 1]}`);
};

const SECRET = process.env.OWNER_RELAY_SECRET;
if (typeof SECRET !== "string" || SECRET.length === 0) {
  console.error("Set OWNER_RELAY_SECRET to a temporary signing key (never committed).");
  process.exit(2);
}

// Exactly the production settings wrangler.toml declares, plus the temporary
// signing key. DB is a trap: any read or write of business data fails.
const DB_TRAP = new Proxy({}, {
  get() { throw new Error("business_data_access_forbidden"); },
  has() { throw new Error("business_data_access_forbidden"); },
});
const env = {
  SHIPSITE_PROJECT_ID: "prj_041e4e2f-04b",
  NEXT_PUBLIC_SITE_URL: "https://sentence-counter.com",
  SHIPSITE_ENVIRONMENT: "production",
  OWNER_RELAY_SECRET: SECRET,
  get DB() { return DB_TRAP; },
};

const PROBE_BODY = '{"type":"shipsite.relay.probe","project":"prj_041e4e2f-04b","host":"sentence-counter.com"}';

function sign(body, secret = SECRET, seconds = Math.floor(Date.now() / 1000)) {
  const mac = createHmac("sha256", secret).update(`${seconds}.${body}`, "utf8").digest("hex");
  return `t=${seconds},v1=${mac}`;
}

function relayRequest(body, header) {
  return new Request("https://sentence-counter.com/api/pay/relay", {
    method: "POST",
    headers: { "stripe-signature": header, "content-type": "application/json" },
    body,
  });
}

async function relay(body, header) {
  const response = await handleApi(relayRequest(body, header), env);
  return { status: response.status, host: response.headers.get("x-shipsite-relay-host") };
}

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

// --- Relay: the signed probe -------------------------------------------------
test("signed probe for this project and host returns 204 with the relay host header", async () => {
  const r = await relay(PROBE_BODY, sign(PROBE_BODY));
  assert.equal(r.status, 204);
  assert.equal(r.host, "sentence-counter.com");
});

test("probe signed for a wrong host returns 403", async () => {
  const body = '{"type":"shipsite.relay.probe","project":"prj_041e4e2f-04b","host":"other-example.com"}';
  const r = await relay(body, sign(body));
  assert.equal(r.status, 403);
});

test("probe signed for a wrong project returns 403", async () => {
  const body = '{"type":"shipsite.relay.probe","project":"prj_other","host":"sentence-counter.com"}';
  const r = await relay(body, sign(body));
  assert.equal(r.status, 403);
});

test("wrong signature returns 400", async () => {
  const r = await relay(PROBE_BODY, sign(PROBE_BODY, "not-the-secret"));
  assert.equal(r.status, 400);
});

test("stale (older than 300s) signature returns 400 before anything is read", async () => {
  const old = Math.floor(Date.now() / 1000) - 400;
  const r = await relay(PROBE_BODY, sign(PROBE_BODY, SECRET, old));
  assert.equal(r.status, 400);
});

test("future timestamp outside the freshness window returns 400", async () => {
  const future = Math.floor(Date.now() / 1000) + 400;
  const r = await relay(PROBE_BODY, sign(PROBE_BODY, SECRET, future));
  assert.equal(r.status, 400);
});

test("signature over a different body returns 400 (raw-body binding)", async () => {
  const r = await relay(PROBE_BODY, sign('{"type":"shipsite.relay.probe","project":"prj_041e4e2f-04b","host":"evil.com"}'));
  assert.equal(r.status, 400);
});

test("missing signature header returns 400", async () => {
  const r = await relay(PROBE_BODY, "");
  assert.equal(r.status, 400);
});

test("fail closed: no OWNER_RELAY_SECRET on the Worker answers 503 and touches nothing", async () => {
  const response = await handleApi(relayRequest(PROBE_BODY, sign(PROBE_BODY)),
    { ...env, OWNER_RELAY_SECRET: undefined });
  assert.equal(response.status, 503);
});

// --- Relay: real relayed events ----------------------------------------------
test("relayed real event without an id is rejected (400)", async () => {
  const body = '{"type":"checkout.completed"}';
  const r = await relay(body, sign(body));
  assert.equal(r.status, 400);
});

test("relayed real event with an id is acknowledged without touching business data", async () => {
  const body = '{"id":"evt_1","type":"checkout.completed"}';
  const r = await relay(body, sign(body));
  assert.equal(r.status, 200);
});

test("unsigned real event is rejected (400)", async () => {
  const body = '{"id":"evt_1","type":"checkout.completed"}';
  const r = await relay(body, "");
  assert.equal(r.status, 400);
});

// --- Sales closed: the fixed not-connected shapes ----------------------------
test("POST /api/pay/checkout never starts checkout (409, no provider call)", async () => {
  const response = await handleApi(new Request("https://sentence-counter.com/api/pay/checkout", {
    method: "POST",
    body: JSON.stringify({ plan: "pro", interval: "month" }),
    headers: { "content-type": "application/json" },
  }), env);
  assert.equal(response.status, 409);
  const data = await response.json();
  assert.equal(data.error, "checkout_not_available");
  assert.equal(outbound.length, 0);
});

test("GET /api/pay/status reports closed sales without keys", async () => {
  const response = await handleApi(new Request("https://sentence-counter.com/api/pay/status"), env);
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.keysBound, false);
  assert.equal(data.ready, false);
  assert.equal(data.project, "prj_041e4e2f-04b");
});

test("POST /api/pay/webhook without a signing secret answers 400 (never a silent grant)", async () => {
  const response = await handleApi(new Request("https://sentence-counter.com/api/pay/webhook", {
    method: "POST",
    body: PROBE_BODY,
    headers: { "content-type": "application/json" },
  }), env);
  assert.equal(response.status, 400);
});

test("GET /api/pay/plan answers the free tier", async () => {
  const response = await handleApi(new Request("https://sentence-counter.com/api/pay/plan"), env);
  const data = await response.json();
  assert.equal(data.plan, "free");
});

let failed = 0;
for (const [name, fn] of tests) {
  try {
    await fn();
    console.log(`ok   ${name}`);
  } catch (error) {
    failed += 1;
    console.error(`FAIL ${name}: ${error?.message ?? error}`);
  }
}
console.log(failed === 0 ? `\nall ${tests.length} checks passed` : `\n${failed} of ${tests.length} checks FAILED`);
process.exit(failed === 0 ? 0 : 1);
