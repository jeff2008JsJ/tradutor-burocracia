import { test } from "node:test";
import assert from "node:assert/strict";
import { maxDocumentLength } from "./gemini-response.js";
import handler from "./netlify/functions/gemini.mjs";
import { translateText } from "./translate.js";

const url = "https://descomplica.example/.netlify/functions/gemini";
const post = (body) => new Request(url, { method: "POST", body: JSON.stringify(body) });
const explanation = { summary: "A notificação avisa sobre uma multa.", steps: ["Confira o prazo."], alerts: [] };
const candidate = (text, finishReason = "STOP") => Response.json({
  candidates: [{ finishReason, content: { parts: [{ text: "rascunho", thought: true }, { text }] } }],
});

test("Gemini receives masked text and structured-output instructions; the key stays in the upstream header", async (t) => {
  t.mock.property(process, "env", { ...process.env, GEMINI_API_KEY: "server-key", GEMINI_MODEL: "gemini-custom-flash" });
  const fetch = t.mock.method(globalThis, "fetch", async () => candidate(JSON.stringify(explanation)));
  const response = await handler(post({ text: "Multa. CPF 123.456.789-01; CNPJ 12345678000199." }));

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), explanation);
  assert.equal(fetch.mock.callCount(), 1);
  const [endpoint, options] = fetch.mock.calls[0].arguments;
  assert.equal(endpoint, "https://generativelanguage.googleapis.com/v1beta/models/gemini-custom-flash:generateContent");
  assert.equal(options.headers["x-goog-api-key"], "server-key");
  assert.ok(options.signal instanceof AbortSignal);
  const body = JSON.parse(options.body);
  assert.equal(body.contents[0].parts[0].text, "Multa. CPF [oculto]; CNPJ [oculto].");
  assert.match(body.systemInstruction.parts[0].text, /português do Brasil/);
  assert.deepEqual(body.generationConfig.responseJsonSchema.required, ["summary", "steps", "alerts"]);
});

test("browser-side masking does not cause the function to reject a document at the character limit", async (t) => {
  t.mock.property(process, "env", { ...process.env, GEMINI_API_KEY: "server-key" });
  const fetch = t.mock.method(globalThis, "fetch", async () => candidate(JSON.stringify(explanation)));
  const text = "CPF 12345678901; CNPJ 12.345.678/0001 - 90. ".padEnd(maxDocumentLength, "x");
  const translation = await translateText(text, (path, options) => handler(new Request(new URL(path, url), options)));

  assert.equal(translation.source, "gemini");
  assert.equal(fetch.mock.callCount(), 1);
  const sent = JSON.parse(fetch.mock.calls[0].arguments[1].body).contents[0].parts[0].text;
  assert.ok(sent.length <= maxDocumentLength);
  assert.match(sent, /^CPF \[oculto\]; CNPJ \[oculto\]\. /);
  assert.doesNotMatch(sent, /12345678901|12\.345\.678/);
});

test("the function rejects methods, invalid bodies and oversized documents without calling Gemini", async (t) => {
  t.mock.property(process, "env", { ...process.env, GEMINI_API_KEY: "server-key" });
  const fetch = t.mock.method(globalThis, "fetch", async () => candidate(JSON.stringify(explanation)));
  const get = await handler(new Request(url));
  assert.equal(get.status, 405);
  assert.equal(get.headers.get("allow"), "POST");
  assert.equal((await handler(new Request(url, { method: "POST", body: "{" }))).status, 400);
  assert.equal((await handler(post({ text: " " }))).status, 400);
  assert.equal((await handler(post({ text: 123 }))).status, 400);
  assert.equal((await handler(post({ text: "a".repeat(maxDocumentLength + 1) }))).status, 413);
  assert.equal(fetch.mock.callCount(), 0);
});

test("a missing key returns an explicit unavailable response and never calls Gemini", async (t) => {
  const env = { ...process.env };
  delete env.GEMINI_API_KEY;
  t.mock.property(process, "env", env);
  const fetch = t.mock.method(globalThis, "fetch", async () => candidate(JSON.stringify(explanation)));
  const response = await handler(post({ text: "Multa" }));
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "gemini_not_configured" });
  assert.equal(fetch.mock.callCount(), 0);
});

test("rate limits, upstream errors and timeouts return safe fallback statuses", async (t) => {
  t.mock.property(process, "env", { ...process.env, GEMINI_API_KEY: "server-key", GEMINI_MODEL: "" });
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response("private upstream error", { status: 429 }));
  const limited = await handler(post({ text: "Multa" }));
  assert.equal(limited.status, 429);
  assert.deepEqual(await limited.json(), { error: "gemini_rate_limited" });
  assert.match(fetch.mock.calls[0].arguments[0], /\/gemini-3\.5-flash-lite:generateContent$/);

  fetch.mock.mockImplementationOnce(async () => new Response("private upstream error", { status: 500 }));
  const unavailable = await handler(post({ text: "Multa" }));
  assert.equal(unavailable.status, 502);
  assert.deepEqual(await unavailable.json(), { error: "gemini_unavailable" });

  fetch.mock.mockImplementationOnce(async () => { throw new DOMException("Timeout", "TimeoutError"); });
  const timedOut = await handler(post({ text: "Multa" }));
  assert.equal(timedOut.status, 504);
  assert.deepEqual(await timedOut.json(), { error: "gemini_timeout" });
});

test("invalid or incomplete Gemini output is not passed to the browser", async (t) => {
  t.mock.property(process, "env", { ...process.env, GEMINI_API_KEY: "server-key" });
  const fetch = t.mock.method(globalThis, "fetch", async () => candidate("não é JSON"));
  const invalid = await handler(post({ text: "Multa" }));
  assert.equal(invalid.status, 502);
  assert.deepEqual(await invalid.json(), { error: "gemini_invalid_response" });

  fetch.mock.mockImplementationOnce(async () => candidate(JSON.stringify(explanation), "MAX_TOKENS"));
  assert.equal((await handler(post({ text: "Multa" }))).status, 502);
});
