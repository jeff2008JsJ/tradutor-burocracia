import assert from "node:assert/strict";
import test from "node:test";
import { analyze, exampleText, formalLetter, whatsappMessages } from "./analysis.js";
import {
  addHistoryEntry,
  clearHistory,
  deleteHistoryEntry,
  formatSavedAt,
  historyKey,
  hydrateHistoryEntry,
  loadHistory,
  shouldAutoSaveHistory,
  updateHistoryEntry,
} from "./history.js";

function memoryStorage({ maxBytes = Infinity, failRead = false, failWrite = false } = {}) {
  const data = new Map();
  return {
    getItem(key) {
      if (failRead) throw new Error("storage blocked");
      return data.has(key) ? data.get(key) : null;
    },
    setItem(key, value) {
      if (failWrite) throw new Error("storage blocked");
      if (Buffer.byteLength(String(value), "utf8") > maxBytes) {
        const error = new Error("QuotaExceededError");
        error.name = "QuotaExceededError";
        throw error;
      }
      data.set(key, String(value));
    },
    removeItem(key) {
      if (failWrite) throw new Error("storage blocked");
      data.delete(key);
    },
    raw(key) {
      return data.get(key);
    },
  };
}

test("saves translations and contestation letters newest-first and strips RegExp fields", () => {
  const storage = memoryStorage();
  const firstNow = new Date(2026, 11, 20, 10, 0);
  const secondNow = new Date(2026, 11, 25, 14, 30);

  const firstResult = analyze(exampleText(firstNow), firstNow);
  const firstMessages = {
    name: "Maria Silva",
    details: "Não estava no local",
    letter: formalLetter(firstResult, "Maria Silva", "Não estava no local"),
    contest: whatsappMessages(firstResult, "Maria Silva", "Não estava no local")[0],
    reply: whatsappMessages(firstResult, "Maria Silva", "Não estava no local")[1],
  };

  const addedFirst = addHistoryEntry(
    { result: firstResult, source: "gemini", localOnly: false, messages: firstMessages },
    { storage, now: firstNow },
  );
  assert.equal(addedFirst.saved, true);
  assert.ok(addedFirst.entry.id);

  const secondResult = analyze("Conta de energia elétrica\nEnel\nValor: R$ 180,00\nVencimento: 30/12/2026", secondNow);
  const addedSecond = addHistoryEntry(
    {
      result: secondResult,
      source: "local",
      localOnly: true,
      messages: { letter: "Carta da conta", contest: "Contestar conta", reply: "Dúvida conta" },
    },
    { storage, now: secondNow },
  );

  const loaded = loadHistory(storage);
  assert.equal(loaded.length, 2);
  assert.equal(loaded[0].id, addedSecond.entry.id);
  assert.equal(loaded[0].source, "local");
  assert.equal(loaded[0].localOnly, true);
  assert.equal(loaded[0].messages.letter, "Carta da conta");
  assert.equal(loaded[1].id, addedFirst.entry.id);
  assert.equal(loaded[1].source, "gemini");
  assert.equal(loaded[1].messages.name, "Maria Silva");
  assert.equal("pattern" in loaded[1].result.doc, false);
});

test("masks CPF and CNPJ across saved results, letters and personalization fields", () => {
  const storage = memoryStorage();
  const now = new Date(2026, 11, 25, 12, 0);
  const result = analyze("Boleto de cobrança\nCNPJ 12.345.678/0001-99\nCPF 123.456.789-01\nValor: R$ 99,00\nVencimento: 30/12/2026", now);
  result.doc.summary = "Cobrança para CPF 123.456.789-01 emitida por CNPJ 12.345.678/0001-99.";

  addHistoryEntry(
    {
      result,
      source: "local",
      messages: {
        name: "João CPF 123.456.789-01",
        details: "CNPJ 12.345.678/0001-99 cobrou errado",
        letter: "Carta com CPF 123.456.789-01 e telefone 11999998888",
        contest: "Contestação CPF 123.456.789-01",
        reply: "Resposta CNPJ 12.345.678/0001-99",
      },
    },
    { storage, now },
  );

  const raw = storage.raw(historyKey);
  assert.doesNotMatch(raw, /123\.456\.789-01/);
  assert.doesNotMatch(raw, /12\.345\.678\/0001-99/);
  assert.match(raw, /11999998888/);
});

test("preserves formatted boleto barcode without mistaking its 14-digit tail for a CNPJ", () => {
  const storage = memoryStorage();
  const barcode = "23793.38128 60000.000003 00000.000402 1 92340000015000";
  const result = analyze(`Boleto de cobrança\nLinha digitável: ${barcode}\nVencimento: 30/12/2026\nValor: R$ 150,00`, new Date(2026, 11, 25));

  const { entry } = addHistoryEntry({ result }, { storage, now: new Date(2026, 11, 25, 12, 0) });
  const hydrated = hydrateHistoryEntry(entry, new Date(2026, 11, 25));
  const savedBarcode = hydrated.result.fields.find(([label]) => label === "Linha digitável")?.[1];
  assert.equal(savedBarcode, barcode);
});

test("updates edited letter and WhatsApp messages in place without changing list order", () => {
  const storage = memoryStorage();
  const base = analyze("Boleto\nVencimento: 30/12/2026\nValor: R$ 50,00", new Date(2026, 11, 25));

  const first = addHistoryEntry(
    { result: base, messages: { letter: "Original 1", contest: "C1", reply: "R1" } },
    { storage, now: new Date(2026, 11, 25, 10, 0) },
  );
  const second = addHistoryEntry(
    { result: base, messages: { letter: "Original 2", contest: "C2", reply: "R2" } },
    { storage, now: new Date(2026, 11, 25, 11, 0) },
  );

  const updated = updateHistoryEntry(
    first.entry.id,
    {
      messages: {
        name: "Ana",
        details: "Cobrança em duplicidade",
        letter: "Carta editada manualmente",
        contest: "Contestação editada",
        reply: "Dúvida editada",
      },
    },
    { storage },
  );

  assert.equal(updated.saved, true);
  assert.equal(updated.entries[0].id, second.entry.id);
  assert.equal(updated.entries[1].id, first.entry.id);
  assert.equal(updated.entries[1].messages.letter, "Carta editada manualmente");
  assert.equal(updated.entries[1].messages.name, "Ana");

  const partial = updateHistoryEntry(
    first.entry.id,
    { messages: { contest: "Contestação atualizada em outra aba" } },
    { storage },
  );
  assert.equal(partial.saved, true);
  assert.equal(partial.entries[1].messages.contest, "Contestação atualizada em outra aba");
  assert.equal(partial.entries[1].messages.letter, "Carta editada manualmente");
  assert.equal(partial.entries[1].messages.name, "Ana");

  const missing = updateHistoryEntry("missing-id", { messages: { letter: "Nope" } }, { storage });
  assert.equal(missing.saved, false);
  assert.equal(missing.entry, null);
});

test("deletes individual items and clears all history", () => {
  const storage = memoryStorage();
  const base = analyze("Boleto\nVencimento: 30/12/2026\nValor: R$ 50,00", new Date(2026, 11, 25));

  const one = addHistoryEntry({ result: base }, { storage, now: new Date(2026, 11, 25, 10, 0) });
  const two = addHistoryEntry({ result: base }, { storage, now: new Date(2026, 11, 25, 11, 0) });

  const afterUnknown = deleteHistoryEntry("unknown", { storage });
  assert.equal(afterUnknown.removed, false);
  assert.equal(afterUnknown.entries.length, 2);

  const afterDelete = deleteHistoryEntry(one.entry.id, { storage });
  assert.equal(afterDelete.removed, true);
  assert.equal(afterDelete.entries.length, 1);
  assert.equal(afterDelete.entries[0].id, two.entry.id);

  const afterClear = clearHistory({ storage });
  assert.equal(afterClear.saved, true);
  assert.deepEqual(afterClear.entries, []);
  assert.deepEqual(loadHistory(storage), []);
});

test("enforces maxItems cap and trims oldest items on storage quota error", () => {
  const storage = memoryStorage();
  const base = analyze("Boleto\nVencimento: 30/12/2026\nValor: R$ 50,00", new Date(2026, 11, 25));

  for (let i = 0; i < 4; i += 1) {
    addHistoryEntry(
      { result: base, messages: { letter: `Carta ${i}` } },
      { storage, now: new Date(2026, 11, 25, 10, i), maxItems: 3 },
    );
  }
  const capped = loadHistory(storage);
  assert.equal(capped.length, 3);
  assert.equal(capped[0].messages.letter, "Carta 3");
  assert.equal(capped[2].messages.letter, "Carta 1");

  const probeStorage = memoryStorage();
  addHistoryEntry(
    { result: base, messages: { letter: "A".repeat(400) } },
    { storage: probeStorage, now: new Date(2026, 11, 25, 10, 0) },
  );
  const singleEntryBytes = Buffer.byteLength(probeStorage.raw(historyKey), "utf8");

  const smallStorage = memoryStorage({ maxBytes: singleEntryBytes + 100 });
  addHistoryEntry(
    { result: base, messages: { letter: "A".repeat(400) } },
    { storage: smallStorage, now: new Date(2026, 11, 25, 10, 0) },
  );
  const second = addHistoryEntry(
    { result: base, messages: { letter: "B".repeat(400) } },
    { storage: smallStorage, now: new Date(2026, 11, 25, 10, 1) },
  );
  assert.equal(second.saved, true);
  assert.equal(second.entries.length, 1);
  assert.equal(second.entries[0].messages.letter, "B".repeat(400));
});

test("keeps the oldest entry when editing it exceeds storage quota instead of dropping it", () => {
  const base = analyze("Boleto\nVencimento: 30/12/2026\nValor: R$ 50,00", new Date(2026, 11, 25));
  const probe = memoryStorage();
  addHistoryEntry({ result: base, messages: { letter: "A".repeat(100) } }, { storage: probe, now: new Date(2026, 11, 25, 10, 0) });
  addHistoryEntry({ result: base, messages: { letter: "B".repeat(100) } }, { storage: probe, now: new Date(2026, 11, 25, 10, 1) });
  const twoEntriesBytes = Buffer.byteLength(probe.raw(historyKey), "utf8");

  const tightStorage = memoryStorage({ maxBytes: twoEntriesBytes + 20 });
  const oldest = addHistoryEntry({ result: base, messages: { letter: "A".repeat(100) } }, { storage: tightStorage, now: new Date(2026, 11, 25, 10, 0) });
  addHistoryEntry({ result: base, messages: { letter: "B".repeat(100) } }, { storage: tightStorage, now: new Date(2026, 11, 25, 10, 1) });

  const edited = updateHistoryEntry(oldest.entry.id, { messages: { letter: "C".repeat(400) } }, { storage: tightStorage });
  assert.equal(edited.saved, true);
  assert.equal(edited.entry.id, oldest.entry.id);
  assert.equal(edited.entries.some((item) => item.id === oldest.entry.id), true);
  assert.equal(loadHistory(tightStorage)[0].messages.letter, "C".repeat(400));

  const impossible = updateHistoryEntry(oldest.entry.id, { messages: { letter: "D".repeat(twoEntriesBytes * 2) } }, { storage: tightStorage });
  assert.equal(impossible.saved, false);
  assert.equal(impossible.entry, null);
  assert.equal(loadHistory(tightStorage)[0].messages.letter, "C".repeat(400));
});

test("handles corrupted or unavailable storage without throwing", () => {
  const broken = memoryStorage();
  broken.setItem(historyKey, "{not valid json");
  assert.deepEqual(loadHistory(broken), []);

  broken.setItem(historyKey, JSON.stringify([{ bad: true }, null, "oops"]));
  assert.deepEqual(loadHistory(broken), []);

  const blocked = memoryStorage({ failRead: true, failWrite: true });
  assert.deepEqual(loadHistory(blocked), []);
  const base = analyze("Boleto\nVencimento: 30/12/2026", new Date(2026, 11, 25));
  assert.equal(addHistoryEntry({ result: base }, { storage: blocked }).saved, false);
  assert.equal(clearHistory({ storage: blocked }).saved, false);
});

test("recalculates deadline remaining days when reopening an entry on a later date", () => {
  const storage = memoryStorage();
  const savedDate = new Date(2026, 11, 20, 9, 0);
  const reopenDate = new Date(2026, 11, 28, 9, 0);
  const result = analyze("Boleto de cobrança\nVencimento: 25/12/2026\nValor: R$ 120,00", savedDate);
  assert.equal(result.deadline.days, 5);

  const { entry } = addHistoryEntry(
    { result, source: "local", messages: { letter: "Minha carta salva" } },
    { storage, now: savedDate },
  );

  const hydrated = hydrateHistoryEntry(entry, reopenDate);
  assert.equal(hydrated.result.deadline.label, "25/12/2026");
  assert.equal(hydrated.result.deadline.days, -3);
  assert.equal(hydrated.messages.letter, "Minha carta salva");
});

test("promotes the next upcoming deadline when reopening a non-medical document after the first deadline passed", () => {
  const storage = memoryStorage();
  const savedDate = new Date(2026, 11, 20, 9, 0);
  const reopenDate = new Date(2026, 11, 27, 9, 0);
  const result = analyze(
    "Notificação de penalidade de trânsito\nDETRAN-SP\nVencimento para pagamento: 25/12/2026\nPrazo para recurso à JARI até 10/01/2027",
    savedDate,
  );
  assert.equal(result.deadline.label, "25/12/2026");
  assert.equal(result.otherDeadlines[0].label, "10/01/2027");

  const [oldContest, oldReply] = whatsappMessages(result, "", "");
  const { entry } = addHistoryEntry(
    { result, messages: { letter: "Minha carta editada", contest: oldContest, reply: oldReply } },
    { storage, now: savedDate },
  );
  const hydrated = hydrateHistoryEntry(entry, reopenDate);
  assert.equal(hydrated.result.deadline.label, "10/01/2027");
  assert.equal(hydrated.result.deadline.days, 14);
  assert.equal(hydrated.result.otherDeadlines[0].label, "25/12/2026");
  assert.equal(hydrated.result.otherDeadlines[0].days, -2);
  assert.match(hydrated.messages.contest, /10\/01\/2027/);
  assert.match(hydrated.messages.reply, /10\/01\/2027/);
  assert.equal(hydrated.messages.letter, "Minha carta editada");
});

test("formats saved timestamps in pt-BR and ignores invalid dates", () => {
  const formatted = formatSavedAt("2026-12-25T19:45:00.000Z");
  assert.match(formatted, /\d{2}\/\d{2}\/2026/);
  assert.equal(formatSavedAt("not-a-date"), "");
});

test("skips automatic history saving for medical documents and localOnly mode", () => {
  const now = new Date(2026, 11, 25);
  const boleto = analyze("Boleto de cobrança\nVencimento: 30/12/2026\nValor: R$ 90,00", now);
  const exam = analyze("Resultado de exame laboratorial\nHemograma completo\nHemoglobina: 13,5 g/dL", now);

  assert.equal(shouldAutoSaveHistory({ result: boleto, localOnly: false }), true);
  assert.equal(shouldAutoSaveHistory({ result: boleto, localOnly: true }), false);
  assert.equal(shouldAutoSaveHistory({ result: exam, localOnly: false }), false);
  assert.equal(shouldAutoSaveHistory({ result: exam, localOnly: true }), false);
});
