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

test("explains imaging terminology and gives health-specific next steps and a private reply", () => {
  const result = analyze("LAUDO MÉDICO – ULTRASSONOGRAFIA ABDOMINAL\nRealização: 12/05/2026\nDiscreto aumento da ecogenicidade. Sem dilatação das vias biliares.\nConclusão: esteatose hepática leve. Correlacionar com os dados clínicos.", today);
  assert.equal(result.doc.name, "Laudo médico");
  assert.match(result.doc.summary, /não substitui orientação médica/);
  assert.match(result.doc.steps[0], /laudo completo.*quem pediu o exame/);
  assert.match(Object.fromEntries(result.terms)["Esteatose hepática"], /gordura no fígado/);
  assert.match(Object.fromEntries(result.terms).Ecogenicidade, /reflete o som/);
  assert.equal(result.deadline, null);
  assert.equal(result.candidate, null);
  const [, reply] = whatsappMessages(result, "", "");
  assert.match(reply, /conversar com a equipe sobre o resultado.*canal seguro/);
  assert.doesNotMatch(reply, /esteatose|ecogenicidade|12\/05\/2026/i);
});

test("keeps a return interval separate from the scheduling deadline and emission date", () => {
  const result = analyze("PEDIDO DE RETORNO MÉDICO\nEmissão: 05/12/2026\nRetornar em 30 dias a contar da emissão.\nAgendar até\n15/01/2027 na recepção.\nProtocolo: MED-123456", new Date(2026, 11, 5));
  assert.equal(result.doc.name, "Pedido de retorno");
  assert.match(result.doc.steps[0], /marcar ou confirmar o retorno/);
  assert.equal(result.deadline.label, "15/01/2027");
  assert.equal(result.deadline.days, 41);
  assert.deepEqual(result.earlierDeadlines, []);
  assert.deepEqual(result.relativeDeadlines, ["Retornar em 30 dias a contar da emissão"]);
  for (const message of whatsappMessages(result, "", "")) {
    assert.match(message, /15\/01\/2027.*Retornar em 30 dias a contar da emissão/);
    assert.match(message, /canal seguro/);
    assert.doesNotMatch(message, /05\/12\/2026|MED-123456/);
  }
  assert.match(whatsappMessages(result, "", "")[1], /confirmar o prazo e como agendar o retorno/);
});

test("does not invent a date or count treatment durations as return deadlines", () => {
  const result = analyze("Guia de retorno\nEmissão: 11/05/2026\nRetorno em 10 dias úteis após a consulta.\nUsar por 7 dias.", today);
  assert.equal(result.deadline, null);
  assert.equal(result.candidate, null);
  assert.deepEqual(result.relativeDeadlines, ["Retorno em 10 dias úteis após a consulta"]);
  assert.deepEqual(analyze("Contrato\nRetornar em 30 dias", today).relativeDeadlines, []);
});

test("defines hemoglobin without inferring a diagnosis from a flagged result", () => {
  const result = analyze("Hemograma\nHemoglobina: 10,8 g/dL (referência: 12,0 a 16,0) - baixa", today);
  assert.match(Object.fromEntries(result.terms).Hemoglobina, /leva oxigênio/);
  assert.match(result.doc.summary, /não confirma uma doença/);
  assert.match(result.doc.steps[0], /resultados marcados como fora da faixa/);
  assert.doesNotMatch(whatsappMessages(result, "", "")[1], /hemoglobina|10,8|baixa/i);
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
