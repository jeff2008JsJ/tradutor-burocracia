import { test } from "node:test";
import assert from "node:assert/strict";
import { analyze, exampleText } from "./analysis.js";
import { buildCalendarIcs, buildWhatsAppShareUrl, buildWhatsAppSummary } from "./result-actions.js";

const now = new Date("2026-05-12T23:42:53.123Z");
const appUrl = "https://descomplica-app.netlify.app";
const unfold = (ics) => ics.replace(/\r\n /g, "");

test("exports the main deadline as an all-day reminder with the local summary", () => {
  const exampleNow = new Date(2026, 4, 12, 12);
  const result = analyze(exampleText(exampleNow), exampleNow);
  const ics = buildCalendarIcs(result, now);
  assert.match(ics, /^BEGIN:VCALENDAR\r\nVERSION:2\.0\r\n/);
  assert.match(ics, /\r\nUID:[^\r\n]+\r\nDTSTAMP:20260512T234253Z\r\n/);
  assert.ok(ics.includes("DTSTART;VALUE=DATE:20260526\r\nDTEND;VALUE=DATE:20260527\r\n"));
  assert.match(ics, /SUMMARY:Multa de trânsito — Prazo indicado\r\n/);
  assert.ok(unfold(ics).includes(appUrl));
  assert.ok(ics.includes("BEGIN:VALARM\r\nTRIGGER:-P1D\r\nACTION:DISPLAY\r\n"));
  assert.ok(ics.endsWith("END:VALARM\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n"));
  assert.doesNotMatch(ics.replaceAll("\r\n", ""), /[\r\n]/);
});

test("rolls the calendar end date into a new year or leap day", () => {
  for (const [label, start, end] of [
    ["31/12/2026", "20261231", "20270101"],
    ["28/02/2028", "20280228", "20280229"],
    ["29/02/2028", "20280229", "20280301"],
  ]) {
    const ics = buildCalendarIcs({ deadline: { label, isDueDate: true } }, now);
    assert.ok(ics.includes(`DTSTART;VALUE=DATE:${start}\r\nDTEND;VALUE=DATE:${end}\r\n`));
    assert.match(ics, /SUMMARY:Documento — Vencimento\r\n/);
  }
});

test("never exports a cited, relative, ambiguous or invalid date as a deadline", () => {
  for (const text of ["Boleto\nEmitido em 26/05/2026", "Boleto\nPagar em até 10 dias", "Boleto\nPrazo: 26/05/2026 ou 27/05/2026"]) {
    assert.equal(buildCalendarIcs(analyze(text, now), now), null, text);
  }
  assert.equal(buildCalendarIcs(undefined, now), null);
  for (const label of ["31/04/2026", "29/02/2026", "00/05/2026", "2026-05-26", "31/12/9999"]) {
    assert.equal(buildCalendarIcs({ deadline: { label } }, now), null, label);
  }
});

test("escapes calendar text and folds long lines by UTF-8 bytes", () => {
  const summary = `Valor, condição; revisão\\cópia\r\nEND:VEVENT\rOutra linha\n${"é😀".repeat(40)}`;
  const ics = buildCalendarIcs({ doc: { name: "Revisão", summary }, deadline: { label: "26/05/2026", purpose: "Retorno em" } }, now);
  assert.match(ics, /SUMMARY:Revisão — Retorno em 26\/05\/2026\r\n/);
  assert.match(ics, /\r\n /);
  assert.ok(ics.split("\r\n").every((line) => Buffer.byteLength(line, "utf8") <= 75));
  assert.ok(unfold(ics).includes(`DESCRIPTION:Valor\\, condição\\; revisão\\\\cópia\\nEND:VEVENT\\nOutra linha\\n${"é😀".repeat(40)}\\n\\n`));
  assert.equal(ics.match(/^END:VEVENT\r$/gm).length, 1);
});

test("shares the document type, summary and only the main deadline followed by the app link", () => {
  const result = {
    doc: { name: "Boleto ou cobrança", summary: "Confira o valor & as condições." },
    deadline: { label: "26/05/2026", isDueDate: true },
    otherDeadlines: [{ label: "27/05/2026" }],
    alerts: ["Alerta detalhado."],
  };
  const expected = `Boleto ou cobrança\n\nConfira o valor & as condições.\n\nVencimento: 26/05/2026\n\nExplicado pelo Descomplica: ${appUrl}`;
  assert.equal(buildWhatsAppSummary(result), expected);
  const url = buildWhatsAppShareUrl(result);
  assert.equal(url, `https://wa.me/?text=${encodeURIComponent(expected)}`);
  assert.equal(new URL(url).searchParams.get("text"), expected);
  result.deadline.purpose = "Retorno em";
  assert.match(buildWhatsAppSummary(result), /\n\nRetorno em 26\/05\/2026\n\n/);
});

test("omits absent and malformed deadlines from the share", () => {
  const result = { doc: { name: "Aviso", summary: "É informativo." }, candidate: { label: "26/05/2026" } };
  const expected = `Aviso\n\nÉ informativo.\n\nExplicado pelo Descomplica: ${appUrl}`;
  assert.equal(buildWhatsAppSummary(result), expected);
  assert.equal(buildWhatsAppSummary({ ...result, deadline: { label: "31/02/2026" } }), expected);
  assert.equal(buildWhatsAppSummary(undefined), `Documento\n\nExplicado pelo Descomplica: ${appUrl}`);
});

test("includes the overdue deadline warning only for medical documents with a missed deadline", () => {
  const doc = { name: "Pedido de retorno", summary: "Confira as orientações.", medicalSubject: true };
  const overdue = { label: "10/05/2026", days: -2, purpose: "Agendar até" };
  const appointment = { label: "11/05/2026", days: -1, purpose: "Retorno em" };
  const warning = "Atenção: há um prazo vencido no documento.";
  for (const result of [{ doc, deadline: overdue }, { doc, deadline: appointment, otherDeadlines: [overdue] }]) {
    assert.equal(buildWhatsAppSummary(result).split("\n\n")[1], `${doc.summary} ${warning}`);
  }
  for (const result of [{ doc, deadline: appointment }, { doc, otherDeadlines: [overdue] }, { doc: { ...doc, medicalSubject: false }, deadline: overdue }]) {
    assert.ok(!buildWhatsAppSummary(result).includes(warning));
  }
});

test("redacts formatted, labeled and unlabeled tax IDs from both exports", () => {
  const result = {
    doc: { name: "Aviso 123.456.789-09", summary: "CPF: 12345678900; 98765432100; 12.345.678/0001-90; 98765432000199." },
    deadline: { label: "26/05/2026", purpose: "Retorno do cadastro 11122233344 até" },
  };
  for (const output of [unfold(buildCalendarIcs(result, now)), buildWhatsAppSummary(result), new URL(buildWhatsAppShareUrl(result)).searchParams.get("text")]) {
    assert.doesNotMatch(output, /123\.456\.789-09|12345678900|98765432100|12\.345\.678\/0001-90|98765432000199|11122233344/);
    assert.equal(output.match(/\[documento oculto\]/g).length, 6);
  }
});

test("replaces a malformed Unicode character rather than breaking the share URL", () => {
  const url = buildWhatsAppShareUrl({ doc: { summary: "Texto \ud800 👋" } });
  assert.match(new URL(url).searchParams.get("text"), /Texto � 👋/);
});
