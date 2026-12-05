import { test } from "node:test";
import assert from "node:assert/strict";
import { processPhoto } from "./photo.js";

const photo = { type: "image/jpeg", size: 1024 };

function view(readPhoto, text = "") {
  const feedback = [];
  const busy = [];
  return {
    readPhoto,
    showFeedback: (message, options) => feedback.push({ message, options }),
    setBusy: (value) => busy.push(value),
    getText: () => text,
    setText: (value) => { text = value; },
    feedback,
    busy,
  };
}

test("signals preparation and recognition separately and leaves the OCR text for review", async () => {
  const ui = view(async (file, progress) => {
    assert.equal(file, photo);
    progress(0.42);
    return { text: "Vencimento: 18/12/2026", confidence: 94 };
  });

  assert.equal(await processPhoto(photo, ui), true);
  assert.deepEqual(ui.busy, [true, false]);
  assert.deepEqual(ui.feedback.map(({ options }) => options?.progress), [null, 0.42, undefined]);
  assert.match(ui.feedback.at(-1).message, /Confira nomes, valores e datas/);
  assert.equal(ui.getText(), "Vencimento: 18/12/2026");
});

test("warns when OCR confidence is low without discarding editable text", async () => {
  const ui = view(async () => ({ text: "18/12/202G", confidence: 58 }));
  assert.equal(await processPhoto(photo, ui), true);
  assert.match(ui.feedback.at(-1).message, /A leitura pode ter erros/);
  assert.equal(ui.getText(), "18/12/202G");
});

test("distinguishes non-image and oversized files without running OCR or clearing edits", async () => {
  const ui = view(() => assert.fail("Invalid files must not reach OCR"), "Texto corrigido");
  assert.equal(await processPhoto({ ...photo, type: "text/plain" }, ui), false);
  assert.equal(await processPhoto({ ...photo, size: 25 * 1024 * 1024 + 1 }, ui), false);
  assert.match(ui.feedback[0].message, /não é uma imagem/);
  assert.match(ui.feedback[1].message, /mais de 25 MB/);
  for (const { message, options } of ui.feedback) {
    assert.match(message, /ainda contém o texto anterior/);
    assert.deepEqual(options, { error: true });
  }
  assert.deepEqual(ui.busy, []);
  assert.equal(ui.getText(), "Texto corrigido");
});

test("keeps corrected text on empty or failed OCR, reports what happened, and unlocks for retry", async () => {
  for (const [readPhoto, expected] of [
    [async () => ({ text: "", confidence: 0 }), /Não encontrei texto/],
    [async () => { throw new Error("Decoding failed"); }, /Não consegui ler/],
  ]) {
    const ui = view(readPhoto, "Texto corrigido");
    assert.equal(await processPhoto(photo, ui), false);
    assert.deepEqual(ui.busy, [true, false]);
    assert.equal(ui.getText(), "Texto corrigido");
    const { message, options } = ui.feedback.at(-1);
    assert.match(message, expected);
    assert.match(message, /ainda contém o texto anterior/);
    assert.deepEqual(options, { error: true });

    ui.readPhoto = async () => ({ text: "Texto da nova foto", confidence: 95 });
    assert.equal(await processPhoto(photo, ui), true);
    assert.equal(ui.getText(), "Texto da nova foto");
  }
});
