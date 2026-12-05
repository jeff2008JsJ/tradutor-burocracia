import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const compatibilityScript = readFileSync(new URL("./pdf-compat.js", import.meta.url), "utf8");

test("provides the promise capability PDF.js needs when withResolvers is unavailable", async () => {
  const { fulfilled, rejected } = runInNewContext(`
    delete Promise.withResolvers;
    ${compatibilityScript}
    const fulfilled = Promise.withResolvers();
    const rejected = Promise.withResolvers();
    ({ fulfilled, rejected });
  `);
  fulfilled.resolve("texto");
  assert.equal(await fulfilled.promise, "texto");
  rejected.reject(new Error("invalid PDF"));
  await assert.rejects(rejected.promise, /invalid PDF/);
});
