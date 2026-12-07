import { test } from "node:test";
import assert from "node:assert/strict";
import { analyze } from "./analysis.js";
import { maxDocumentLength } from "./gemini-response.js";
import { translateText } from "./translate.js";

const document = "Notificação de autuação\nPrazo para defesa prévia: 26/05/2099\nCPF 123.456.789-01";
const explanation = { summary: "Você recebeu uma notificação.", steps: ["Confira a notificação original."], alerts: ["Confirme a data."] };

test("the browser sends only masked text and uses Gemini while preserving locally extracted deadlines and fields", async (t) => {
  const fetch = t.mock.fn(async () => Response.json(explanation));
  const expectedLocal = analyze(document);
  const { source, result } = await translateText(document, fetch);
  assert.equal(source, "gemini");
  assert.equal(result.doc.summary, explanation.summary);
  assert.deepEqual(result.doc.steps, explanation.steps);
  assert.deepEqual(result.alerts, [...expectedLocal.alerts, ...explanation.alerts]);
  assert.deepEqual(result.deadline, expectedLocal.deadline);
  assert.deepEqual(result.fields, expectedLocal.fields);
  assert.equal(fetch.mock.callCount(), 1);
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(url, "/.netlify/functions/gemini");
  assert.equal(options.method, "POST");
  assert.ok(options.signal instanceof AbortSignal);
  assert.deepEqual(JSON.parse(options.body), { text: document.replace("123.456.789-01", "[oculto]") });
});

test("the browser falls back to unchanged local analysis on missing key or function, rate limit, and upstream errors", async () => {
  const local = { source: "local", result: analyze(document) };
  for (const status of [404, 429, 502, 503, 504]) {
    assert.deepEqual(await translateText(document, async () => new Response(null, { status })), local);
  }
});

test("the browser falls back to local analysis on network failures and unusable responses", async () => {
  const local = { source: "local", result: analyze(document) };
  assert.deepEqual(await translateText(document, async () => { throw new TypeError("offline"); }), local);
  assert.deepEqual(await translateText(document, async () => new Response("<html>Not a function</html>")), local);
  assert.deepEqual(await translateText(document, async () => Response.json({ ...explanation, steps: [] })), local);
});

test("the browser aborts a stalled Gemini request and uses local analysis", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const translation = translateText(document, (_url, { signal }) => new Promise((_, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  }));
  t.mock.timers.tick(10_000);
  assert.deepEqual(await translation, { source: "local", result: analyze(document) });
});

test("the browser analyzes oversized text locally without transmitting it", async (t) => {
  const text = document + " ".repeat(maxDocumentLength);
  const fetch = t.mock.fn();
  assert.deepEqual(await translateText(text, fetch), { source: "local", result: analyze(text) });
  assert.equal(fetch.mock.callCount(), 0);
});

test("localOnly mode analyzes in the browser without calling the Gemini function", async (t) => {
  const fetch = t.mock.fn();
  assert.deepEqual(await translateText(document, fetch, { localOnly: true }), { source: "local", result: analyze(document) });
  assert.equal(fetch.mock.callCount(), 0);
});
