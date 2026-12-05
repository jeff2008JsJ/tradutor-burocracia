import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { canTranslate, matchesUnlockCode, receiptWhatsAppUrl, remainingTranslations } from "./monetization.js";

test("allows two free translations and exempts the example and unlocked users", () => {
  for (const [used, remaining] of [[null, 2], ["1", 1], ["2", 0], ["3", 0], ["corrompido", 2], ["-1", 2]]) {
    assert.equal(remainingTranslations(used, 2), remaining);
    assert.equal(canTranslate({ remaining, unlocked: false, example: false }), remaining > 0);
  }
  assert.equal(canTranslate({ remaining: 0, unlocked: true }), true);
  assert.equal(canTranslate({ remaining: 0, unlocked: false, example: true }), true);
});

test("validates a trimmed access code against SHA-256 hashes and rejects inactive or invalid codes", async () => {
  const hash = createHash("sha256").update("DESCOMPLICA-teste").digest("hex");
  assert.equal(await matchesUnlockCode(" DESCOMPLICA-teste ", [hash]), true);
  assert.equal(await matchesUnlockCode("descomplica-teste", [hash]), false);
  assert.equal(await matchesUnlockCode("DESCOMPLICA-teste", []), false);
  assert.equal(await matchesUnlockCode(" ", [hash]), false);
});

test("links to the payment contact with a prefilled WhatsApp receipt message", () => {
  const link = new URL(receiptWhatsAppUrl("+55 (11) 90000-0000"));
  assert.equal(link.origin, "https://wa.me");
  assert.equal(link.pathname, "/5511900000000");
  assert.equal(link.searchParams.get("text"), "Olá! Fiz o Pix do Descomplica, segue o comprovante.");
  assert.equal(receiptWhatsAppUrl(""), "");
});
