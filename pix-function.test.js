import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { createPixHandler } from "./netlify/functions/pix.mjs";

const origin = "https://descomplica-app.netlify.app";
const url = `${origin}/.netlify/functions/pix`;
const paymentsUrl = "https://api.mercadopago.com/v1/payments";
const request = (method = "GET", search = "", headers = { origin }) => new Request(url + search, { method, headers });
const signedToken = (id) => createHmac("sha256", "token").update(`pix:${id}`).digest("hex");
const statusQuery = (id) => `?id=${id}&token=${signedToken(id)}`;

test("rejects unsupported methods and disallowed origins without contacting Mercado Pago", async () => {
  const handler = createPixHandler({ getToken: () => assert.fail("should not read token") });
  const unsupported = await handler(request("PUT"));
  assert.equal(unsupported.status, 405);
  assert.equal(unsupported.headers.get("allow"), "GET, POST");
  assert.equal(unsupported.headers.get("cache-control"), "no-store");
  assert.equal(unsupported.headers.get("vary"), "Origin");
  assert.deepEqual(await unsupported.json(), { error: "method_not_allowed" });
  for (const input of [
    request("POST", "", { origin: "https://other.example" }),
    request("GET", "", { "sec-fetch-site": "cross-site" }),
    request("POST", "", { "sec-fetch-site": "same-origin" }),
  ]) {
    const response = await handler(input);
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { error: "forbidden_origin" });
  }
});

test("returns unavailable when the token is unset or blank", async () => {
  for (const token of [undefined, "", " "]) {
    const handler = createPixHandler({ getToken: () => token, fetchImpl: () => assert.fail("unexpected fetch") });
    for (const input of [request("POST"), request("GET", "?id=123")]) {
      const response = await handler(input);
      assert.equal(response.status, 503);
      assert.deepEqual(await response.json(), { error: "pix_not_configured" });
    }
  }
});

test("creates a R$ 9,90 Pix with a distinct idempotency key and only returns checkout data", async () => {
  const keys = new Set();
  const expiresAt = "2026-12-31T12:00:00.000Z";
  const handler = createPixHandler({
    getToken: () => " token ",
    fetchImpl: async (path, options) => {
      assert.equal(path, paymentsUrl);
      assert.equal(options.method, "POST");
      assert.equal(options.headers.Authorization, "Bearer token");
      assert.equal(options.headers["Content-Type"], "application/json");
      assert.match(options.headers["X-Idempotency-Key"], /^[\da-f-]{36}$/i);
      keys.add(options.headers["X-Idempotency-Key"]);
      assert.equal(options.redirect, "error");
      assert.deepEqual(JSON.parse(options.body), {
        transaction_amount: 9.9,
        description: "Descomplica - Acesso completo",
        payment_method_id: "pix",
        payer: { email: "pagador@descomplica-app.netlify.app" },
      });
      return Response.json({
        id: 123, status: "pending", date_of_expiration: expiresAt, private: "do not return",
        point_of_interaction: { transaction_data: { qr_code: "pix-code", qr_code_base64: "cGl4" } },
      });
    },
  });
  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await handler(request("POST"));
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { id: "123", token: signedToken("123"), status: "pending", qrCode: "pix-code", qrCodeBase64: "cGl4", expiresAt });
  }
  assert.equal(keys.size, 2);
});

test("creates Pix without optional image or expiration metadata", async () => {
  const handler = createPixHandler({
    getToken: () => "token",
    fetchImpl: async () => Response.json({
      id: "123", status: "pending", point_of_interaction: { transaction_data: { qr_code: "pix-code" } },
    }),
  });
  const response = await handler(request("POST"));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { id: "123", token: signedToken("123"), status: "pending", qrCode: "pix-code", qrCodeBase64: "", expiresAt: null });
});

test("validates IDs and checks status from a same-origin GET without an Origin header", async () => {
  const id = "12345678901234567890";
  const handler = createPixHandler({ getToken: () => "token", fetchImpl: () => assert.fail("unexpected fetch") });
  for (const query of ["", "?id=", "?id=../1", "?id=1a", `?id=${id}0`]) {
    const response = await handler(request("GET", query));
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: "invalid_payment_id" });
  }
  for (const status of ["pending", "approved"]) {
    const check = createPixHandler({
      getToken: () => "token",
      fetchImpl: async (path, options) => {
        assert.equal(path, `${paymentsUrl}/${id}`);
        assert.equal(options.method, "GET");
        assert.equal(options.headers.Authorization, "Bearer token");
        assert.equal(options.body, undefined);
        return Response.json({ id, status, private: "do not return" });
      },
    });
    const response = await check(request("GET", statusQuery(id), { "sec-fetch-site": "same-origin" }));
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { id, status, approved: status === "approved" });
  }
});

test("rejects missing, malformed, and mismatched payment tokens before fetching status", async () => {
  let fetched = false;
  const handler = createPixHandler({
    getToken: () => "token",
    fetchImpl: async () => { fetched = true; },
  });
  for (const query of ["?id=123", "?id=123&token=", "?id=123&token=ab", `?id=123&token=${signedToken("456")}`]) {
    const response = await handler(request("GET", query));
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { error: "invalid_payment_token" });
  }
  assert.equal(fetched, false);
});

test("rate limits Pix creation per IP without limiting status checks, and resets after ten minutes", async () => {
  let time = 0;
  let created = 0;
  const handler = createPixHandler({
    getToken: () => "token",
    now: () => time,
    fetchImpl: async (_path, options) => {
      if (options.method === "POST") created++;
      return Response.json({ id: 123, status: "pending", point_of_interaction: { transaction_data: { qr_code: "pix-code" } } });
    },
  });
  const client = { ip: "203.0.113.10" };
  for (let attempt = 0; attempt < 5; attempt++) {
    assert.equal((await handler(request("POST"), client)).status, 200);
  }
  const limited = await handler(request("POST", "", { origin, "x-forwarded-for": "203.0.113.20" }), client);
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get("retry-after"), "600");
  assert.deepEqual(await limited.json(), { error: "rate_limited" });
  assert.equal(created, 5);
  assert.equal((await handler(request("GET", statusQuery("123")), client)).status, 200);
  assert.equal((await handler(request("POST"), { ip: "203.0.113.11" })).status, 200);
  time = 600_000;
  assert.equal((await handler(request("POST"), client)).status, 200);
});

test("returns a generic error for upstream failures or invalid responses", async () => {
  for (const [method, fetches] of [
    ["POST", [async () => Response.json({ status: "pending" }), async () => Response.json({ id: 123, status: "pending" })]],
    ["GET", [async () => Response.json({ id: 123 }), async () => Response.json({ id: 456, status: "approved" })]],
  ]) {
    for (const fetchImpl of [
      ...fetches,
      async () => new Response("upstream detail", { status: 500 }),
      async () => new Response("not JSON"),
      async () => { throw new Error("upstream detail"); },
    ]) {
      const handler = createPixHandler({ getToken: () => "token", fetchImpl });
      const response = await handler(request(method, statusQuery("123")));
      assert.equal(response.status, 502);
      assert.deepEqual(await response.json(), { error: "pix_unavailable" });
    }
  }
});
