import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { monetization } from "./monetization.config.js";
import { createQuotaHandler } from "./netlify/functions/quota.mjs";

const origin = "https://descomplica-app.netlify.app";
const url = `${origin}/.netlify/functions/quota`;
const ip = "203.0.113.10";
const limit = monetization.freeTranslations;
const request = (method = "GET", headers = { origin }) => new Request(url, { method, headers });

function testStore() {
  const entries = new Map();
  return {
    entries,
    async getWithMetadata(key) {
      return entries.get(key) ?? null;
    },
    async setJSON(key, data, { onlyIfNew, onlyIfMatch }) {
      const current = entries.get(key);
      if (onlyIfNew ? current : current?.etag !== onlyIfMatch) return { modified: false };
      entries.set(key, { data, etag: String(data.used) });
      return { modified: true };
    },
  };
}

test("free quota starts at two, survives new requests and handlers, and blocks after exhaustion", async () => {
  const store = testStore();
  const handler = createQuotaHandler({ store });
  const initial = await handler(request(), { ip });
  assert.equal(initial.status, 200);
  assert.equal(initial.headers.get("cache-control"), "no-store");
  assert.equal(initial.headers.get("vary"), "Origin");
  assert.deepEqual(await initial.json(), { used: 0, remaining: 2, limit });

  for (const used of [1, 2]) {
    const consumed = await handler(request("POST"), { ip });
    assert.equal(consumed.status, 200);
    assert.deepEqual(await consumed.json(), { allowed: true, used, remaining: 2 - used, limit });
  }

  const reopened = createQuotaHandler({ store });
  const blocked = await reopened(request("POST"), { ip });
  assert.equal(blocked.status, 429);
  assert.deepEqual(await blocked.json(), { allowed: false, used: 2, remaining: 0, limit, error: "quota_exceeded" });
  const exhausted = await reopened(request("GET", { "sec-fetch-site": "same-origin" }), { ip });
  assert.equal(exhausted.status, 200);
  assert.deepEqual(await exhausted.json(), { used: 2, remaining: 0, limit });
  assert.deepEqual(await (await reopened(request(), { ip: "203.0.113.11" })).json(),
    { used: 0, remaining: 2, limit });
});

test("parallel requests across handlers cannot exceed the quota", async () => {
  const store = testStore();
  const responses = await Promise.all(Array.from({ length: 4 }, () =>
    createQuotaHandler({ store })(request("POST"), { ip })));
  assert.deepEqual(responses.map(({ status }) => status).sort(), [200, 200, 429, 429]);
  assert.equal([...store.entries.values()][0].data.used, 2);
});

test("the trusted Netlify client IP is hashed and the raw address is not stored", async () => {
  const store = testStore();
  const handler = createQuotaHandler({ store });
  await handler(request("POST", { origin, "x-forwarded-for": "203.0.113.99" }), { ip });
  const digest = createHash("sha256").update(`${process.env.QUOTA_SALT || ""}${ip}`).digest("hex");
  assert.deepEqual([...store.entries.keys()], [`ip:${digest}`]);
  assert.equal(JSON.stringify([...store.entries]).includes(ip), false);
});

test("the function rejects unsupported methods and disallowed origins without consuming credits", async () => {
  const store = testStore();
  const handler = createQuotaHandler({ store });
  const disallowed = await handler(request("POST", { origin: "https://other.example" }), { ip });
  assert.equal(disallowed.status, 403);
  assert.deepEqual(await disallowed.json(), { error: "forbidden_origin" });
  assert.equal((await handler(request("GET", { "sec-fetch-site": "cross-site" }), { ip })).status, 403);
  assert.equal((await handler(request("POST", { "sec-fetch-site": "same-origin" }), { ip })).status, 403);
  const unsupported = await handler(request("PUT"), { ip });
  assert.equal(unsupported.status, 405);
  assert.equal(unsupported.headers.get("allow"), "GET, POST");
  assert.equal(store.entries.size, 0);
});

test("storage failures return an unavailable response without allowing consumption", async () => {
  const store = testStore();
  store.setJSON = () => { throw new Error("storage failure"); };
  const handler = createQuotaHandler({ store });
  const response = await handler(request("POST"), { ip });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "quota_unavailable" });
  assert.equal(store.entries.size, 0);
});
