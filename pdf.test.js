import { test } from "node:test";
import assert from "node:assert/strict";
import { analyze } from "./analysis.js";
import { extractPdfPages, isPdf, processPdf } from "./pdf.js";

test("accepts PDFs by MIME type or case-insensitive file extension", () => {
  assert.equal(isPdf({ type: "application/pdf", name: "documento" }), true);
  assert.equal(isPdf({ type: "application/octet-stream", name: "documento.PDF" }), true);
  assert.equal(isPdf({ type: "image/jpeg", name: "documento.jpg" }), false);
});

test("extracts native text and uses OCR for scanned pages in order, respecting the page limit", async () => {
  const opened = [];
  const cleaned = [];
  const scanned = [];
  const progress = [];
  const pageItems = [
    [{ str: "Conta de energia elétrica", hasEOL: true }, {}, { str: "Vencimento: 18/12/2026" }],
    [{ str: "2" }],
    [{ str: "Anexo" }],
  ];
  const pdf = {
    numPages: 12,
    async getPage(number) {
      opened.push(number);
      return {
        number,
        getTextContent: async () => ({ items: pageItems[number - 1] ?? [{ str: "Página sem necessidade de OCR" }] }),
        getAnnotations: async () => [],
        cleanup: () => cleaned.push(number),
      };
    },
  };
  const result = await extractPdfPages(pdf, async (page, onProgress) => {
    scanned.push(page.number);
    onProgress(0.5);
    return page.number === 2
      ? { text: "Valor total: R$ 125,00", confidence: 61 }
      : { text: "", confidence: 0 };
  }, (...event) => progress.push(event));

  assert.deepEqual(opened, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.deepEqual(cleaned, opened);
  assert.deepEqual(scanned, [2, 3]);
  assert.deepEqual(progress.slice(0, 3), [[1, 10, 0], [2, 10, 0.1], [2, 10, 0.15]]);
  assert.deepEqual(result, {
    text: ["Conta de energia elétrica\nVencimento: 18/12/2026", "Valor total: R$ 125,00", "Anexo",
      ...Array(7).fill("Página sem necessidade de OCR")].join("\n\n"),
    pageCount: 10,
    totalPages: 12,
    lowConfidence: true,
  });
});

test("includes filled AcroForm values even when the native text skips OCR", async () => {
  const deadlineField = { subtype: "Widget", fieldType: "Tx", fieldName: "data_1", alternativeText: "Vencimento", fieldValue: "18/12/2026" };
  const pdf = {
    numPages: 1,
    getPage: async () => ({
      getTextContent: async () => ({ items: [{ str: "Conta de energia elétrica" }] }),
      getAnnotations: async () => [
        deadlineField,
        deadlineField,
        { subtype: "Widget", fieldType: "Ch", fieldName: "Plano", fieldValue: ["basico"],
          options: [{ exportValue: "basico", displayValue: "Básico" }] },
        { subtype: "Widget", fieldType: "Tx", fieldName: "Vazio", fieldValue: " " },
        { subtype: "Widget", fieldType: "Tx", fieldName: "Senha", password: true, fieldValue: "exemplo" },
        { subtype: "Link", fieldValue: "Ignorar" },
      ],
      cleanup() {},
    }),
  };

  const { text } = await extractPdfPages(pdf, () => assert.fail("Native text should skip OCR"), () => {});
  assert.equal(text, "Conta de energia elétrica\nVencimento: 18/12/2026\nPlano: Básico");
  assert.equal(analyze(text, new Date(2026, 11, 5)).deadline?.label, "18/12/2026");
});

test("pairs dates with their visually aligned headers despite PDF source order and baseline differences", async () => {
  const item = (str, x, y, width, hasEOL = false) => ({ str, transform: [10, 0, 0, 10, x, y], width, height: 10, hasEOL });
  const extract = async (items) => extractPdfPages({
    numPages: 1,
    getPage: async () => ({
      getTextContent: async () => ({ items }),
      getAnnotations: async () => [],
      cleanup() {},
    }),
  }, () => assert.fail("Native text should skip OCR"), () => {});

  const items = [
    item("Conta de energia elétrica", 40, 720, 130, true),
    item("Data de", 220, 674, 35),
    item("vencimento", 258, 674, 60, true),
    item("18/12/2026", 240, 657, 53, true),
    item("Emissão", 40, 675, 40, true),
    item("04/12/2026", 45, 657, 53, true),
    item("Valor total: R$ 125,00", 40, 606, 100),
  ];
  const { text } = await extract(items);
  assert.match(text, /Emissão: 04\/12\/2026\nData de vencimento: 18\/12\/2026/);
  assert.match(text, /^Conta de energia elétrica[\s\S]*Valor total: R\$ 125,00$/);
  const result = analyze(text, new Date(2026, 11, 5));
  assert.equal(result.deadline?.label, "18/12/2026");
  assert.deepEqual(result.ambiguousDeadlines, []);

  const shiftedDates = items.map((part) => part.transform[5] === 657
    ? item(part.str, part.transform[4] + 80, part.transform[5], part.width, part.hasEOL) : part);
  assert.doesNotMatch((await extract(shiftedDates)).text, /Emissão:|vencimento:/);
});

function view(readPdf) {
  let text = "Texto anterior";
  const feedback = [];
  const busy = [];
  return {
    readPdf,
    showFeedback: (message, options) => feedback.push({ message, options }),
    setBusy: (value) => busy.push(value),
    getText: () => text,
    setText: (value) => { text = value; },
    feedback,
    busy,
  };
}

test("puts PDF text in the editable field and reports truncated or uncertain reading", async () => {
  const file = { size: 1024 };
  const ui = view(async (input, progress) => {
    assert.equal(input, file);
    progress(1, 10, 0);
    return { text: "Vencimento: 18/12/2026", pageCount: 10, totalPages: 12, lowConfidence: true };
  });
  assert.equal(await processPdf(file, ui), true);
  assert.deepEqual(ui.busy, [true, false]);
  assert.deepEqual(ui.feedback.map(({ options }) => options?.progress), [null, 0, undefined]);
  assert.match(ui.feedback.at(-1).message, /12 páginas.*primeiras 10.*pode ter erros/);
  assert.equal(ui.getText(), "Vencimento: 18/12/2026");
});

test("preserves existing edits for oversized, unreadable, protected and empty PDFs", async () => {
  const oversized = view(() => assert.fail("Oversized PDFs must not reach PDF.js"));
  assert.equal(await processPdf({ size: 25 * 1024 * 1024 + 1 }, oversized), false);
  assert.match(oversized.feedback[0].message, /mais de 25 MB/);
  assert.deepEqual(oversized.busy, []);
  assert.equal(oversized.getText(), "Texto anterior");

  for (const [readPdf, message] of [
    [async () => { throw new Error("Invalid PDF"); }, /Não consegui ler o PDF/],
    [async () => { throw Object.assign(new Error(), { name: "PasswordException" }); }, /protegido por senha/],
    [async () => ({ text: "", pageCount: 1, totalPages: 1 }), /Não encontrei texto/],
  ]) {
    const ui = view(readPdf);
    assert.equal(await processPdf({ size: 1024 }, ui), false);
    assert.deepEqual(ui.busy, [true, false]);
    assert.equal(ui.getText(), "Texto anterior");
    assert.match(ui.feedback.at(-1).message, message);
    assert.match(ui.feedback.at(-1).message, /ainda contém o texto anterior/);
    assert.deepEqual(ui.feedback.at(-1).options, { error: true });
  }
});
