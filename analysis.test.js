import { test } from "node:test";
import assert from "node:assert/strict";
import { analyze, exampleText, whatsappMessages } from "./analysis.js";

const today = new Date(2026, 4, 12, 23);

test("classifies the example and detects its deadline, amount, issuer and auto", () => {
  const result = analyze(exampleText(today), today);
  assert.equal(result.doc.name, "Multa de trânsito");
  assert.equal(result.deadline.label, "26/05/2026");
  assert.equal(result.deadline.days, 14);
  assert.equal(result.reference, "EX-20481");
  assert.equal(result.issuer, "Departamento Municipal de Trânsito (exemplo)");
  assert.deepEqual(result.amounts, ["R$ 195,23"]);
  assert.ok(result.terms.some(([term]) => term === "Defesa prévia"));
});

test("selects the latest explicit deadline and preserves earlier deadlines including past dates", () => {
  const result = analyze("Emissão: 11/05/2026\nVencimento: 01/05/2026\nPrazo para contestar:\n22/05/2026\nPrazo: 31/06/2026\n29/05/2027", today);
  assert.equal(result.deadline.label, "22/05/2026");
  assert.equal(result.deadline.days, 10);
  assert.deepEqual(result.earlierDeadlines.map(({ days }) => days), [-11]);
  assert.equal(result.candidate.label, "29/05/2027");
});

test("does not call a collection date or an unlabeled date a deadline", () => {
  const result = analyze("Hemograma\nColeta: 14/05/2026\n13/05/2026", today);
  assert.equal(result.deadline, null);
  assert.equal(result.candidate.label, "13/05/2026");
  assert.equal(analyze("Hemograma\nColeta: 14/05/2026", today).candidate, null);
});

test("reads a written cancellation deadline without promoting an unrelated date", () => {
  const result = analyze("Cancelar até 18 de maio de 2026. Anotação do balcão: 22/05/2026\nPrazo: 31 de junho de 2026", today);
  assert.equal(result.deadline.label, "18/05/2026");
  assert.equal(result.deadline.days, 6);
  assert.deepEqual(result.earlierDeadlines, []);
  assert.match(whatsappMessages(result, "", "")[1], /Data indicada no documento: 18\/05\/2026/);
  assert.equal(analyze("Cancelar até 8 de MARÇO de 2026", today).deadline.label, "08/03/2026");
});

test("highlights relative notice periods without turning an anchor into a deadline", () => {
  const result = analyze("Contrato de academia: fidelidade de 12 meses. Aviso prévio de 30 dias antes da próxima cobrança.\nPrazo de 7 dias úteis a partir de 14/05/2026", today);
  assert.equal(result.deadline, null);
  assert.deepEqual(result.relativeDeadlines, ["Aviso prévio de 30 dias antes da próxima cobrança", "Prazo de 7 dias úteis a partir de 14/05/2026"]);
  assert.doesNotMatch(whatsappMessages(result, "", "")[1], /Data indicada no documento/);
});

test("finds conflicting relative deadlines at the end of long pasted text without duplicating repeated clauses", () => {
  const first = "Prazo de 15 dias após recebimento";
  const second = "Prazo de 30 dias após recebimento";
  const text = `Aditivo\n${"Trecho digitalizado — anexo indisponível.\n".repeat(1500)}${first}\n${second}\n${first}`;
  const result = analyze(text, today);
  assert.equal(result.deadline, null);
  assert.deepEqual(result.relativeDeadlines, [first, second]);
});

test("explains exam terms without interpreting results or adding results to WhatsApp", () => {
  const result = analyze("Hemograma\nGlicose: 232 mg/dL\nColesterol LDL/HDL\nTSH\nReferência: 100 mg/dL\nAlterada", today);
  assert.equal(result.doc.name, "Exame médico");
  assert.match(result.doc.steps[0], /médico/);
  assert.deepEqual(result.terms.map(([term]) => term), ["Hemograma", "Glicose", "Colesterol", "LDL", "HDL", "TSH", "Valor de referência", "Alterado"]);
  for (const message of whatsappMessages(result, "", "")) {
    assert.match(message, /canal seguro/);
    assert.doesNotMatch(message, /232|alterada|glicose/i);
  }
});

test("recognizes common document types and falls back on unknown text", () => {
  for (const [text, type] of [
    ["Conta de água", "Conta de consumo"], ["Contrato de locação", "Contrato"],
    ["Boleto bancário", "Boleto ou cobrança"], ["Notificação do INSS", "Carta ou notificação"],
    ["Alô, mundo", "Tipo não identificado"],
  ]) assert.equal(analyze(text, today).doc.name, type);
});

test("includes confirmed details and omits identity numbers and payment codes from messages", () => {
  const result = analyze("Boleto\nCPF: 123.456.789-01\nCNPJ: 12.345.678/0001-90\nLinha digitável: 00190.00009 01234.567890 12345.678901 2 12345678901234\nProtocolo nº EX-20481", today);
  assert.equal(Object.fromEntries(result.fields).CPF, "***.***.***-**");
  assert.equal(Object.fromEntries(result.fields).CNPJ, "**.***.***/****-**");
  assert.match(Object.fromEntries(result.fields)["Linha digitável"], /^00190/);
  const messages = whatsappMessages(result, "Jefferson", "Não reconheço este valor.");
  assert.match(messages[0], /contestação/);
  assert.match(messages[1], /confirmar o que preciso fazer/);
  for (const message of messages) {
    assert.match(message, /Jefferson/);
    assert.match(message, /Não reconheço/);
    assert.match(message, /EX-20481/);
    assert.doesNotMatch(message, /123\.456|345\.678\/|00190/);
  }
});
