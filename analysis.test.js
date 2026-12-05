import { test } from "node:test";
import assert from "node:assert/strict";
import { analyze, exampleText, formalLetter, formatDeadline, isOverdueDeadline, maskTaxIds, whatsappMessages } from "./analysis.js";

const today = new Date(2026, 4, 12, 23);

test("creates a formal letter with document context, grounds, requests and signature", () => {
  const result = analyze(exampleText(today), today);
  const letter = formalLetter(result, "Maria", "Não reconheço a infração. CPF 123.456.789-01.");
  assert.match(letter, /A: Departamento Municipal de Trânsito/);
  assert.match(letter, /Assunto: Carta de contestação ou recurso/);
  assert.match(letter, /Referência: EX-20481/);
  assert.match(letter, /Prazo\(s\) indicado\(s\) no documento: .*26\/05\/2026/);
  assert.match(letter, /Fundamentos do pedido\nNão reconheço a infração/);
  assert.doesNotMatch(letter, /123\.456\.789-01/);
  assert.match(letter, /Pedidos\n1\. .*\n2\. Informar o número do protocolo/);
  assert.match(letter, /Anexos: .*\n\[Local e data\]\nAtenciosamente,\nMaria$/);
});

test("uses a privacy-aware correction request for medical documents without copying test data", () => {
  const result = analyze("Hemograma\nHemoglobina: 12,4 g/dL\nRetorno em 26/05/2026", today);
  const letter = formalLetter(result, "", "");
  assert.match(letter, /À unidade de saúde responsável\nAssunto: Pedido formal de correção/);
  assert.match(letter, /\[seu nome completo\]/);
  assert.match(letter, /\[Descreva o que está incorreto/);
  assert.match(letter, /canal seguro/);
  assert.match(letter, /Retorno em 26\/05\/2026/);
  assert.doesNotMatch(letter, /Hemoglobina|12,4/);
});

test("labels separate payment, appeal and unspecified deadlines in a formal letter", () => {
  const result = analyze("Notificação de autuação\nVencimento: 18/05/2026\nPagar até 20/05/2026\nPrazo para recorrer: 22/05/2026\nOutro prazo: 24/05/2026", today);
  const letter = formalLetter(result, "", "");
  assert.match(letter, /Vencimento: 18\/05\/2026; Prazo para pagamento: 20\/05\/2026; Prazo para contestar ou recorrer: 22\/05\/2026; Prazo indicado: 24\/05\/2026/);
});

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
  assert.match(whatsappMessages(result, "", "")[1], /Prazo indicado: 18\/05\/2026/);
  assert.equal(analyze("Cancelar até 8 de MARÇO de 2026", today).deadline.label, "08/03/2026");
});

test("prefers the date after a deadline label's colon or até marker", () => {
  for (const [text, days] of [
    ["Prazo para contestar a cobrança de 18 de maio de 2026: 30/05/2026", 18],
    ["Prazo para contestar a cobrança de 18 de maio de 2026 até 30/05/2026", 18],
    ["Prazo para contestar: 30/05/2026, conforme cobrança de 18 de maio de 2026", 18],
  ]) {
    const result = analyze(text, today);
    assert.equal(result.deadline.label, "30/05/2026");
    assert.equal(result.deadline.days, days);
    assert.deepEqual(result.earlierDeadlines, []);
  }
  const separate = analyze("Vencimento: 20/05/2026, prazo para contestar: 30/05/2026. Anotação: 02/06/2026", today);
  assert.equal(separate.deadline.label, "20/05/2026");
  assert.deepEqual(separate.otherDeadlines.map(({ label }) => label), ["30/05/2026"]);
});

test("highlights relative notice periods without turning an anchor into a deadline", () => {
  const result = analyze("Contrato de academia: fidelidade de 12 meses. Aviso prévio de 30 dias antes da próxima cobrança.\nPrazo de 7 dias úteis a partir de 14/05/2026", today);
  assert.equal(result.deadline, null);
  assert.deepEqual(result.relativeDeadlines, ["Aviso prévio de 30 dias antes da próxima cobrança", "Prazo de 7 dias úteis a partir de 14/05/2026"]);
  assert.doesNotMatch(whatsappMessages(result, "", "")[1], /(?:Prazo indicado|Vencimento):/);
});

test("keeps the date immediately after vence em when a later reference date follows", () => {
  const result = analyze("Pagamento vence em 20/05/2026, conforme fatura de 18/05/2026", today);
  assert.equal(result.deadline.label, "20/05/2026");
  assert.deepEqual(result.earlierDeadlines, []);
});

test("replaces an earlier due date with an explicit extension", () => {
  for (const extension of ["prorrogado até", "prorrogação até"]) {
    const result = analyze(`Pagamento vence em 20/05/2026, ${extension} 30/05/2026`, today);
    assert.equal(result.deadline.label, "30/05/2026");
    assert.deepEqual(result.earlierDeadlines, []);
    assert.match(whatsappMessages(result, "", "")[1], /Vencimento: 30\/05\/2026\./);
  }
});

test("returns ambiguous dates for confirmation without choosing one as the deadline", () => {
  for (const text of ["Prazo: 20/05/2026 ou 30/05/2026", "Prazo para contestar 20/05/2026, 30/05/2026"]) {
    const result = analyze(text, today);
    assert.equal(result.deadline, null);
    assert.deepEqual(result.ambiguousDeadlines, ["20/05/2026", "30/05/2026"]);
    assert.doesNotMatch(whatsappMessages(result, "", "")[1], /(?:Prazo indicado|Vencimento):/);
  }
});

test("keeps the labeled deadline when another date is labeled as an appointment or reference", () => {
  for (const label of ["atendimento agendado para", "Atendimento:", "agendado para", "emissão em", "fatura de", "fatura emitida em", "publicação em"]) {
    const result = analyze(`Prazo para contestar 20/05/2026, ${label} 30/05/2026`, today);
    assert.equal(result.deadline?.label, "20/05/2026", label);
    assert.deepEqual(result.ambiguousDeadlines, [], label);
    assert.deepEqual(result.otherDeadlines, [], label);
  }
});

test("recognizes a relative deadline with a parenthesized written duration", () => {
  for (const text of [
    "Prazo de 7 (sete) dias úteis a partir de 14 de maio de 2026",
    "Aviso prévio de 21 (vinte e um) dias a partir de 14/05/2026",
  ]) {
    const result = analyze(text, today);
    assert.equal(result.deadline, null);
    assert.deepEqual(result.relativeDeadlines, [text]);
    assert.doesNotMatch(whatsappMessages(result, "", "")[1], /(?:Prazo indicado|Vencimento):/);
  }
});

test("keeps an explicit cutoff alongside a relative deadline in the same clause", () => {
  const text = "Prazo de 7 (sete) dias úteis, até 30/05/2026";
  const result = analyze(text, today);
  assert.equal(result.deadline?.label, "30/05/2026");
  assert.deepEqual(result.relativeDeadlines, [text]);
  for (const message of whatsappMessages(result, "", "")) {
    assert.match(message, /Prazo indicado: 30\/05\/2026\./);
  }
});

test("identifies a publication date as the start of a relative count, not the deadline", () => {
  for (const [duration, date] of [["Prazo de sete dias", "20/05/2026"], ["Sete dias", "20/05"]]) {
    const text = `${duration} após a publicação, prevista até ${date}`;
    const result = analyze(text, today);
    assert.equal(result.deadline, null);
    assert.deepEqual(result.relativeDeadlines, [text]);
    assert.deepEqual(result.relativeAnchors, [date]);
    assert.doesNotMatch(whatsappMessages(result, "", "")[1], /(?:Prazo indicado|Vencimento):/);
  }
});

test("finds conflicting relative deadlines at the end of long pasted text without duplicating repeated clauses", () => {
  const first = "Prazo de 15 dias após recebimento";
  const second = "Prazo de 30 dias após recebimento";
  const text = `Aditivo\n${"Trecho digitalizado — anexo indisponível.\n".repeat(1500)}${first}\n${second}\n${first}`;
  const result = analyze(text, today);
  assert.equal(result.deadline, null);
  assert.deepEqual(result.relativeDeadlines, [first, second]);
});

test("uses the end, not the start, of a contract validity range", () => {
  for (const period of ["Vigência de 03/06/2026 a 30/06/2026", "Prazo de vigência: 03/06/2026 até 30/06/2026"]) {
    const onlyPeriod = analyze(`Contrato\n${period}`, today);
    assert.equal(onlyPeriod.deadline.label, "30/06/2026");
    const withDueDate = analyze(`Contrato\n${period}\nVencimento: 11/06/2026`, today);
    assert.equal(withDueDate.deadline.label, "11/06/2026");
    assert.deepEqual(withDueDate.otherDeadlines.map(({ label }) => label), ["30/06/2026"]);
  }
});

test("uses the end of a written validity range while preserving a relative notice", () => {
  const result = analyze("Contrato\nPrazo de vigência: 3 de junho de 2026 a 30 de junho de 2026. Aviso prévio de 7 dias para renovação.", today);
  assert.equal(result.deadline.label, "30/06/2026");
  assert.deepEqual(result.earlierDeadlines, []);
  assert.deepEqual(result.relativeDeadlines, ["Aviso prévio de 7 dias para renovação"]);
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

test("reads written and parenthesized counts in medical return intervals", () => {
  for (const count of ["sete", "7 (sete)"]) {
    const instruction = `Retorno em ${count} dias úteis após a consulta`;
    const result = analyze(`Laudo médico\nHemograma\n${instruction}`, today);
    assert.equal(result.deadline, null);
    assert.deepEqual(result.relativeDeadlines, [instruction]);
    assert.ok(whatsappMessages(result, "", "")[1].includes(instruction));
  }
});

test("keeps medical return duration qualifiers with every supported unit", () => {
  for (const duration of ["48 horas corridas", "7 dias corridos", "duas semanas corridas", "dois meses corridos", "7 dias úteis"]) {
    const instruction = `Retorno em ${duration} após a alta`;
    const result = analyze(`Guia de retorno\n${instruction}`, today);
    assert.deepEqual(result.relativeDeadlines, [instruction], duration);
    assert.ok(whatsappMessages(result, "", "")[1].includes(instruction), duration);
  }
});

test("keeps an explicit scheduling cutoff after the discharge date in a return interval", () => {
  const instruction = "Agendar até 30 dias após a alta (12/05/2026)";
  const result = analyze(`Guia de retorno\n${instruction}, até 22/05/2026`, today);
  assert.equal(result.deadline?.label, "22/05/2026");
  assert.deepEqual(result.relativeDeadlines, [instruction]);
  assert.deepEqual(result.otherDeadlines, []);
  for (const message of whatsappMessages(result, "", "")) assert.match(message, /22\/05\/2026/);
});

test("does not use a medical leave end date as the return cutoff", () => {
  const instruction = "Retorno em 7 dias úteis após a alta (01/05/2026)";
  for (const label of ["afastamento", "licença", "licença médica", "atestado", "atestado válido", "afastamento prorrogado"]) {
    const text = `Guia de retorno\n${instruction}, ${label} até 08/05/2026`;
    const result = analyze(text, today);
    assert.equal(result.deadline, null, label);
    assert.equal(result.candidate, null, label);
    assert.deepEqual(result.relativeDeadlines, [instruction], label);
    for (const message of whatsappMessages(result, "", "")) assert.doesNotMatch(message, /08\/05\/2026|Prazo vencido/);
    const withCutoff = analyze(`${text}, agendar até 22/05/2026`, today);
    assert.equal(formatDeadline(withCutoff.deadline), "Agendar até 22/05/2026", label);
    assert.deepEqual(withCutoff.otherDeadlines, [], label);
  }
});

test("keeps an independent confirmed deadline when a scheduling option has the same date", () => {
  const result = analyze("Guia de retorno\nAgendar até 22/05/2026 ou 30/05/2026\nPrazo para entregar documentos: 22/05/2026", today);
  assert.equal(result.deadline?.label, "22/05/2026");
  assert.deepEqual(result.ambiguousDeadlines, ["22/05/2026", "30/05/2026"]);
  assert.deepEqual(result.otherDeadlines, []);
  assert.match(whatsappMessages(result, "", "")[1], /Data indicada no documento: 22\/05\/2026/);
});

test("does not invent a date or count treatment durations as return deadlines", () => {
  const result = analyze("Guia de retorno\nEmissão: 11/05/2026\nRetorno em 10 dias úteis após a consulta.\nUsar por 7 dias.", today);
  assert.equal(result.deadline, null);
  assert.equal(result.candidate, null);
  assert.deepEqual(result.relativeDeadlines, ["Retorno em 10 dias úteis após a consulta"]);
  assert.deepEqual(analyze("Contrato\nRetornar em 30 dias", today).relativeDeadlines, []);
});

test("keeps the discharge date as a reference inside the scheduling interval", () => {
  const instruction = "Agendar até 30 dias após a alta (12/05/2026)";
  const result = analyze(`Guia de retorno\r\n${instruction}`, today);
  assert.equal(result.deadline, null);
  assert.equal(result.candidate, null);
  assert.deepEqual(result.relativeDeadlines, [instruction]);
  const [, reply] = whatsappMessages(result, "", "");
  assert.ok(reply.includes(`Orientação de prazo: ${instruction}.`));
  assert.doesNotMatch(reply, /Data indicada no documento:/);
  const withDeadline = analyze(`Guia de retorno\n${instruction}. Agendar até 22/05/2026`, today);
  assert.equal(withDeadline.deadline.label, "22/05/2026");
});

test("defines hemoglobin without inferring a diagnosis from a flagged result", () => {
  const result = analyze("Hemograma\nHemoglobina: 10,8 g/dL (referência: 12,0 a 16,0) - baixa", today);
  assert.match(Object.fromEntries(result.terms).Hemoglobina, /leva oxigênio/);
  assert.match(result.doc.summary, /não confirma uma doença/);
  assert.match(result.doc.steps[0], /resultados marcados como fora da faixa/);
  assert.doesNotMatch(whatsappMessages(result, "", "")[1], /hemoglobina|10,8|baixa/i);
});

test("keeps business-day units and their starting events in the instruction and reply", () => {
  for (const instruction of ["Retornar em 1 dia útil após a alta", "Retornar em 3 dias úteis após o exame"]) {
    const result = analyze(`Guia de retorno\n${instruction}`, today);
    assert.deepEqual(result.relativeDeadlines, [instruction]);
    assert.ok(whatsappMessages(result, "", "")[1].includes(`${instruction}.`));
  }
});

test("prioritizes the earlier scheduling deadline and labels both medical dates", () => {
  for (const returnDate of ["10/06/2026", "22/05/2026"]) {
    const result = analyze(`Guia de retorno\nAgendar até 22/05/2026\nRetornar em ${returnDate}`, today);
    assert.equal(formatDeadline(result.deadline), "Agendar até 22/05/2026");
    assert.deepEqual(result.earlierDeadlines.map(formatDeadline), [`Retorno em ${returnDate}`]);
    for (const message of whatsappMessages(result, "", "")) {
      assert.ok(message.includes("Agendar até 22/05/2026."));
      assert.ok(message.includes(`Retorno em ${returnDate}.`));
    }
  }
});

test("recognizes common wording between a scheduling cutoff and its date", () => {
  for (const wording of ["até o dia", "até dia", "até a data de"]) {
    const result = analyze(`Guia de retorno\nAgendar ${wording} 22/05/2026`, today);
    assert.equal(formatDeadline(result.deadline), "Agendar até 22/05/2026");
    assert.match(whatsappMessages(result, "", "")[1], /Agendar até 22\/05\/2026/);
  }
});

test("does not surface historical return labels as deadlines", () => {
  const history = "Último retorno: 08/05/2026\nRetorno anterior: 18/05/2026";
  const withoutDeadline = analyze(`Guia de retorno\n${history}`, today);
  assert.equal(withoutDeadline.deadline, null);
  assert.equal(withoutDeadline.candidate, null);

  const result = analyze(`Guia de retorno\n${history}\nAgendar até 22/05/2026\nRetorno: 10/06/2026`, today);
  assert.equal(formatDeadline(result.deadline), "Agendar até 22/05/2026");
  assert.deepEqual(result.earlierDeadlines.map(formatDeadline), ["Retorno em 10/06/2026"]);
  assert.doesNotMatch(whatsappMessages(result, "", "")[1], /(?:08|18)\/05\/2026/);
});

test("keeps an overdue deadline distinct from a past appointment", () => {
  const result = analyze("Guia de retorno\nRetorno em 08/05/2026\nPrazo para retornar em 10/05/2026", today);
  assert.equal(formatDeadline(result.deadline), "Prazo para retornar em 10/05/2026");
  assert.equal(isOverdueDeadline(result.deadline), true);
  const [appointment] = result.earlierDeadlines;
  assert.equal(formatDeadline(appointment), "Retorno em 08/05/2026");
  assert.equal(isOverdueDeadline(appointment), false);
  const [, reply] = whatsappMessages(result, "", "");
  assert.match(reply, /Prazo para retornar em 10\/05\/2026\. Prazo vencido\./);
  assert.doesNotMatch(reply, /Retorno em 08\/05\/2026\. Prazo vencido\./);
});

test("recognizes a scheduling cutoff after a reference to the last return", () => {
  for (const context of ["Após o último retorno,", "Após o último retorno em 08/05/2026,"]) {
    const result = analyze(`Guia de retorno\n${context} agendar até 22/05/2026`, today);
    assert.equal(formatDeadline(result.deadline), "Agendar até 22/05/2026");
    assert.deepEqual(result.earlierDeadlines, []);
    assert.doesNotMatch(whatsappMessages(result, "", "")[1], /08\/05\/2026/);
  }
});

test("keeps negated return instructions without turning them into deadlines", () => {
  for (const instruction of ["Não agendar até o dia 22/05/2026 sem confirmação.", "Não retornar até 22/05/2026", "Não agendar até 30 dias após a alta."]) {
    const result = analyze(`Guia de retorno\n${instruction}`, today);
    assert.equal(result.deadline, null);
    assert.equal(result.candidate, null);
    assert.deepEqual(result.relativeDeadlines, []);
    assert.deepEqual(result.medicalInstructions, [instruction]);
    const [, reply] = whatsappMessages(result, "", "");
    assert.match(reply, /confirmar a orientação sobre quando devo marcar o retorno/);
    assert.doesNotMatch(reply, /22\/05\/2026|30 dias/);
  }
  const mixed = analyze("Guia de retorno\nNão agendar até o dia 22/05/2026; agendar até 25/05/2026.", today);
  assert.equal(formatDeadline(mixed.deadline), "Agendar até 25/05/2026");
  assert.deepEqual(mixed.medicalInstructions, ["Não agendar até o dia 22/05/2026"]);
});

test("recognizes common document types and falls back on unknown text", () => {
  for (const [text, type] of [
    ["Conta de água", "Conta de consumo"], ["Contrato de locação", "Contrato"],
    ["Boleto bancário", "Boleto ou cobrança"], ["Notificação do INSS", "Carta ou notificação"],
    ["Alô, mundo", "Tipo não identificado"],
  ]) assert.equal(analyze(text, today).doc.name, type);
});

test("ranks document titles and strong context above generic fields", () => {
  for (const [text, type] of [
    ["FATURA DE ENERGIA\nNúmero do contrato: ABC-12\nConsumo: 100 kWh", "Conta de consumo"],
    ["Número do contrato: ABC-12\nConsumo: 100 kWh", "Conta de consumo"],
    ["Notificação do INSS\nBeneficiário: Maria Oliveira", "Carta ou notificação"],
    ["Beneficiário: Maria Oliveira\nDecisão de benefício do INSS", "Carta ou notificação"],
    ["CONTRATO DE FORNECIMENTO\nEnergia elétrica", "Contrato"],
  ]) assert.equal(analyze(text, today).doc.name, type);
});

test("classifies a card bill as cobrança rather than a notice from a bank", () => {
  for (const title of ["FATURA DO CARTÃO DE CRÉDITO", "FATURA"]) {
    assert.equal(analyze(`${title}\nInstituição financeira: Banco Teste`, today).doc.name, "Boleto ou cobrança");
  }
  assert.equal(analyze("Comunicado de segurança\nInstituição financeira: Banco Teste", today).doc.name, "Carta ou notificação");
});

test("preserves negative currency amounts in extracted fields and messages", () => {
  const result = analyze("Boleto\nAjuste: -R$ 50,00\nTotal: R$ 50,00\nCrédito: R$ −1.234,56", today);
  assert.deepEqual(result.amounts, ["-R$ 50,00", "R$ 50,00", "-R$ 1.234,56"]);
  const credit = analyze("Boleto\nAjuste: -R$ 50,00", today);
  assert.match(whatsappMessages(credit, "", "")[0], /Valor informado: -R\$ 50,00/);
});

test("treats a spaced dash before R$ as a list marker, not a minus sign", () => {
  const result = analyze("Boleto\n- R$ 150,00\n-R$ 25,00\nR$ -12,75", today);
  assert.deepEqual(result.amounts, ["R$ 150,00", "-R$ 25,00", "-R$ 12,75"]);
});

test("reads spaced minus signs after R$ or a Unicode minus before it", () => {
  const result = analyze("Boleto\nR$ - 50,00\n− R$ 25,00\n−R$ 10,00\n- R$ 150,00", today);
  assert.deepEqual(result.amounts, ["-R$ 50,00", "-R$ 25,00", "-R$ 10,00", "R$ 150,00"]);
});

test("does not borrow list dashes from the line after a currency symbol", () => {
  const result = analyze("Valores em R$\n- 150,00\nOutros valores em R$\r\n- 25,00\nTotal: R$\n175,00\nAjuste: R$ \t- 10,00", today);
  assert.deepEqual(result.amounts, ["R$ 175,00", "-R$ 10,00"]);
});

test("recognizes monetary amounts after a nonbreaking space or OCR line break", () => {
  const result = analyze("Boleto\nR$\u00a050,00\nR$\n60,00\nR$\u00a0-25,10", today);
  assert.deepEqual(result.amounts, ["R$ 50,00", "R$ 60,00", "-R$ 25,10"]);
});

test("identifies the INSS from the header without mistaking the beneficiary for the issuer", () => {
  const result = analyze("Notificação do INSS\nBeneficiário: Maria Oliveira", today);
  assert.equal(Object.fromEntries(result.fields).Emissor, "INSS");
  assert.match(whatsappMessages(result, "", "")[1], /recebi\. Emissor: INSS\./);
  assert.doesNotMatch(whatsappMessages(result, "", "")[1], /Maria Oliveira/);
  assert.equal(analyze("Benefício previdenciário\nInstituto Nacional do Seguro Social\nBeneficiário: Maria Oliveira", today).issuer, "INSS");
  assert.equal(analyze("Notificação do INSS\nEmissor: Agência da Previdência Social\nBeneficiário: Maria Oliveira", today).issuer, "Agência da Previdência Social");
  assert.equal(analyze("Boleto bancário\nBeneficiário: Maria Oliveira", today).issuer, undefined);
});

test("includes confirmed details and omits identity numbers and payment codes from messages", () => {
  const result = analyze("Boleto\nCPF: 123.456.789-01\nCNPJ: 12.345.678/0001-90\nLinha digitável: 00190.00009 01234.567890 12345.678901 2 12345678901234\nProtocolo nº EX-20481", today);
  assert.equal(Object.fromEntries(result.fields).CPF, "***.***.***-**");
  assert.equal(Object.fromEntries(result.fields).CNPJ, "**.***.***/****-**");
  assert.match(Object.fromEntries(result.fields)["Linha digitável"], /^00190/);
  const messages = whatsappMessages(result, "Jefferson", "Não reconheço este valor.");
  assert.match(messages[0], /contestar/);
  assert.match(messages[1], /confirmar os detalhes/);
  for (const message of messages) {
    assert.match(message, /Jefferson/);
    assert.match(message, /Não reconheço/);
    assert.match(message, /EX-20481/);
    assert.doesNotMatch(message, /123\.456|345\.678\/|00190/);
  }
});
test("prioritizes the soonest upcoming deadline on a traffic fine and keeps later JARI deadline", () => {
  const fine = `DETRAN-SP
NOTIFICAÇÃO DE PENALIDADE DE MULTA
Órgão autuador: DETRAN-SP
AIT nº: A01-984321-7
Data da infração: 18/04/2026
Valor original da multa: R$ 130,16
Valor com 20% de desconto: R$ 104,13
Vencimento / Data limite para pagamento com desconto: 19/05/2026
Prazo limite para recurso à JARI: 02/06/2026`;
  const result = analyze(fine, today);
  assert.equal(result.doc.name, "Multa de trânsito");
  assert.equal(result.reference, "A01-984321-7");
  assert.equal(result.primaryAmount, "R$ 130,16");
  assert.equal(result.deadline.label, "19/05/2026");
  assert.equal(result.deadline.days, 7);
  assert.deepEqual(result.otherDeadlines.map(({ label, days }) => ({ label, days })), [{ label: "02/06/2026", days: 21 }]);
  assert.ok(result.doc.steps.some((step) => /JARI/.test(step)));
  const [contest] = whatsappMessages(result, "Maria", "");
  assert.match(contest, /A01-984321-7/);
  assert.match(contest, /R\$ 130,16/);
  assert.match(contest, /Vencimento: 19\/05\/2026/);
  assert.match(contest, /JARI/);
});

test("classifies PRF/CTB traffic fines without literal 'multa de trânsito' phrase", () => {
  const prf = `POLÍCIA RODOVIÁRIA FEDERAL - PRF
NOTIFICAÇÃO DE PENALIDADE - INFRAÇÃO CTB
AIT: PRF-2026-88412
Infração em: 01/05/2026
Data limite para indicação do condutor (FICI): 09/05/2026
Prazo para recurso JARI: 25/05/2026
Valor da penalidade: R$ 293,47`;
  const result = analyze(prf, today);
  assert.equal(result.doc.name, "Multa de trânsito");
  assert.equal(result.reference, "PRF-2026-88412");
  assert.equal(result.deadline.label, "25/05/2026");
  assert.deepEqual(result.otherDeadlines.map(({ days }) => days), [-3]);
});

test("does not treat a JARI hearing date as a filing deadline", () => {
  const notice = `DETRAN-SP — NOTIFICAÇÃO DE PENALIDADE
AIT: A01-984321-7
Sessão de julgamento da JARI: 15/05/2026
Prazo para recurso à JARI: 28/05/2026`;
  const result = analyze(notice, today);
  assert.equal(result.deadline.label, "28/05/2026");
  assert.deepEqual(result.otherDeadlines, []);
});

test("flags overdue boleto with abusive late fee (>2%) and SPC/Serasa warning", () => {
  const boleto = `BANCO ITAÚ - 341-7
34191.79001 01043.510047 91020.150008 4 98760000019989
Empresa: ACME Serviços Ltda
CNPJ: 12.345.678/0001-90
Data do documento: 01/04/2026
Vencimento: 02/05/2026
Nosso Número: 109/12345678-8
Valor do documento: R$ 149,90
Instruções: Após vencimento cobrar multa de 10% (R$ 14,99) e juros de mora de R$ 3,50 ao dia.
Valor cobrado atualizado: R$ 199,89
Sujeito a negativação no SPC/Serasa e protesto em cartório.`;
  const result = analyze(boleto, today);
  assert.equal(result.doc.name, "Boleto ou cobrança");
  assert.equal(result.deadline.label, "02/05/2026");
  assert.equal(result.deadline.days, -10);
  assert.equal(result.reference, "109/12345678-8");
  assert.equal(result.primaryAmount, "R$ 199,89");
  assert.ok(result.alerts.some((alert) => /vencida/i.test(alert)));
  assert.ok(result.alerts.some((alert) => /10%.*2%/.test(alert)));
  assert.ok(result.alerts.some((alert) => /SPC\/Serasa/i.test(alert)));
  const [contest] = whatsappMessages(result, "Carlos", "");
  assert.match(contest, /R\$ 199,89/);
  assert.match(contest, /109\/12345678-8/);
  assert.match(contest, /10%.*2%/);
  assert.match(contest, /negativação ou protesto/);
  assert.doesNotMatch(contest, /34191|12\.345\.678/);
});

test("bases overdue bill alert on due date even with a future payment cutoff or expired contestation deadline", () => {
  const overdueWithCutoff = analyze("Boleto\nVencimento: 02/05/2026\nNão receber após 25/05/2026\nValor: R$ 100,00", today);
  assert.ok(overdueWithCutoff.alerts.some((alert) => /vencida/i.test(alert)));
  assert.match(whatsappMessages(overdueWithCutoff, "", "")[0], /boleto está vencido/);

  const expiredContestationOnly = analyze("Boleto\nPrazo para contestação até 02/05/2026\nValor: R$ 100,00", today);
  assert.ok(!expiredContestationOnly.alerts.some((alert) => /vencida/i.test(alert)));
  assert.doesNotMatch(whatsappMessages(expiredContestationOnly, "", "")[0], /boleto está vencido/);
});

test("classifies telecom bill with 'Contrato:' header as utility bill and avoids medical glossary false positives", () => {
  const telecom = `CLARO S.A. - TELEFONIA MÓVEL E BANDA LARGA
FATURA MENSAL
Operadora: Claro S.A.
Contrato: 99887766
Nº da Fatura: 2026-11987432
Período de referência: 01/04/2026 a 30/04/2026
Emissão: 01/05/2026
Vencimento: 18/05/2026
Total a pagar: R$ 219,80
Plano Pós-Pago 30GB: R$ 119,90
Serviços Digitais / SVA (Clube Apps): R$ 49,90
Cobrança avulsa: R$ 50,00`;
  const result = analyze(telecom, today);
  assert.equal(result.doc.name, "Conta de consumo");
  assert.equal(result.issuer, "Claro S.A.");
  assert.equal(result.reference, "2026-11987432");
  assert.equal(result.primaryAmount, "R$ 219,80");
  assert.equal(result.deadline.label, "18/05/2026");
  assert.ok(result.alerts.some((alert) => /SVA|terceiros/i.test(alert)));
  assert.ok(result.doc.steps.some((step) => /Anatel/.test(step)));
  assert.ok(!result.terms.some(([term]) => term === "Valor de referência"));
  assert.ok(result.terms.some(([term]) => term === "SVA"));
  const [contest] = whatsappMessages(result, "Ana", "");
  assert.match(contest, /Claro S\.A\./);
  assert.match(contest, /2026-11987432/);
  assert.match(contest, /R\$ 219,80/);
  assert.match(contest, /cancelamento imediato e o estorno/);
});

test("preserves negative sign when extracting primary amount on bill credits", () => {
  const creditBill = `Fatura de energia elétrica
Total da fatura -R$ 50,00
Encargos: R$ 10,00`;
  const result = analyze(creditBill, today);
  assert.equal(result.primaryAmount, "-R$ 50,00");
  assert.match(whatsappMessages(result, "", "")[0], /Valor informado: -R\$ 50,00\./);
});

test("redacts tax IDs embedded in every source of a WhatsApp draft", () => {
  const result = analyze("Boleto\nEmpresa: ACME (CPF 123.456.789-01)\nProtocolo: 12345678901234", today);
  for (const message of whatsappMessages(result, "Jefferson (12345678901)", "CNPJ da empresa: 23.456.789/0001-23")) {
    assert.match(message, /ACME \(CPF \[documento oculto\]\)/);
    assert.equal(message.match(/\[documento oculto\]/g)?.length, 4);
    assert.doesNotMatch(message, /123\.456|123456789|23\.456/);
  }
  assert.equal(maskTaxIds("CPF 12345678901; código 012345678901234"), "CPF [documento oculto]; código 012345678901234");
});

test("adds just one period after a protocol reference in both WhatsApp drafts", () => {
  for (const [input, expected] of [["EX-15418.", "EX-15418"], ["AB-12.34/2026...", "AB-12.34/2026"]]) {
    const result = analyze(`Protocolo nº ${input}`, today);
    for (const message of whatsappMessages(result, "", "")) {
      assert.equal(message.split("\n\n")[1], `Escrevo sobre um documento que recebi. Referência: ${expected}.`);
    }
  }
});

test("detects and redacts an OCR CPF written in groups separated by spaces", () => {
  const result = analyze("Boleto\nEmpresa: Teste (CPF 123 456 789 09)", today);
  assert.equal(Object.fromEntries(result.fields).CPF, "***.***.***-**");
  for (const message of whatsappMessages(result, "", "")) {
    assert.match(message, /CPF \[documento oculto\]/);
    assert.doesNotMatch(message, /123 456 789 09/);
  }
});

test("detects and redacts tax IDs with OCR whitespace around separators", () => {
  for (const text of ["123.456.789 - 09", "123. 456.789-09", "123 .\n456 . 789 - 09"]) {
    assert.equal(maskTaxIds(text, { preserveBarePhone: true }), "[documento oculto]");
    assert.equal(Object.fromEntries(analyze(text, today).fields).CPF, "***.***.***-**");
  }
  for (const text of ["12.345.678/0001 - 90", "12 . 345 . 678 /\n0001 - 90"]) {
    assert.equal(maskTaxIds(text), "[documento oculto]");
    assert.equal(Object.fromEntries(analyze(text, today).fields).CNPJ, "**.***.***/****-**");
  }
  const ordinaryNumbers = "R$ 123.456.789,09; 12 / 03 / 2026; 123.456 - 09; 1234. 456.789-09";
  assert.equal(maskTaxIds(ordinaryNumbers), ordinaryNumbers);
});

test("masks the whole CNPJ after a state registration without changing the registration", () => {
  for (const cnpj of ["12.345.678/0001-90", "12 . 345.678 / 0001 - 90", "12345678000190"]) {
    const text = "Inscrição estadual 000.000.000 - ";
    assert.equal(maskTaxIds(text + cnpj), text + "[documento oculto]");
  }
  assert.equal(maskTaxIds("CPF 123.456.789-09/CNPJ 12.345.678/0001-90"), "CPF [documento oculto]/CNPJ [documento oculto]");
});

test("preserves an invoice number and the date that follows in dispute drafts", () => {
  const result = analyze("Boleto", today);
  for (const details of ["NF 123.456.789 - 05/12/2026", "NF 123.456.789 - 05 / 12 / 2026"]) {
    assert.equal(maskTaxIds(details), details);
    assert.equal(Object.fromEntries(analyze(details, today).fields).CPF, undefined);
    assert.ok(formalLetter(result, "", details).includes(details));
    assert.ok(whatsappMessages(result, "", details).every((message) => message.includes(details)));
  }
});

test("masks labeled CPF and CNPJ before slash-number suffixes, including dotted OCR labels", () => {
  const samples = [
    ["CPF ", "123.456.789-09", "/2026", "CPF"],
    ["CPF: ", "123.456.789-09", "/1", "CPF"],
    ["CPF n. - ", "123.456.789-09", "/1", "CPF"],
    ["c.p.f. nº ", "123. 456.789 - 09", " / 1", "CPF"],
    ["CNPJ: ", "12.345.678/0001-90", "/2026", "CNPJ"],
    ["C . N . P . J .: ", "12.345.678/0001 - 90", "/1", "CNPJ"],
  ];
  for (const [label, id, suffix, field] of samples) {
    const text = label + id + suffix;
    assert.equal(maskTaxIds(text), label + "[documento oculto]" + suffix);
    assert.equal(maskTaxIds(text, { preserveBarePhone: true }), label + "[documento oculto]" + suffix);
    assert.ok(Object.fromEntries(analyze(text, today).fields)[field]);
  }
});

test("a contact phone after a sentence ending in CPF stays in both dispute drafts", () => {
  const result = analyze("Boleto", today);
  for (const label of ["Informe o CPF.\n", "Informe o C.P.F.\r\n", "CPF\n"]) {
    const details = label + "11912345678";
    assert.equal(maskTaxIds(details, { preserveBarePhone: true }), details);
    assert.equal(Object.fromEntries(analyze(details, today).fields).CPF, undefined);
    assert.ok(formalLetter(result, "", details).includes(details));
    assert.ok(whatsappMessages(result, "", details).every((message) => message.includes(details)));
  }
});

test("labeled tax ID masking requires the complete CPF or CNPJ digit groups", () => {
  for (const details of ["CPF: 123456789012", "CPF: 123.456.789-091/1", "CNPJ: 123456780001901", "C.N.P.J.: 12.345.678/0001-901/1"]) {
    assert.equal(maskTaxIds(details), details);
  }
  const onNextLine = "C.P.F.:\n123.456.789-09/1";
  assert.equal(maskTaxIds(onNextLine), onNextLine);
});

test("does not combine separate paragraphs to form a tax ID", () => {
  const text = "NF 123.456.789 -\n\n09 dias";
  assert.equal(maskTaxIds(text), text);
});

test("preserves user-provided phone numbers without exposing identifiable CPFs", () => {
  const result = analyze("Boleto\nEmpresa: Teste (98765432100)", today);
  const details = "Tel.: 11912345678 ou (11) 91234-5678; CPF: 12345678909 ou 123.456.789-09";
  for (const message of whatsappMessages(result, "", details)) {
    assert.match(message, /Teste \(\[documento oculto\]\)/);
    assert.match(message, /11912345678 ou \(11\) 91234-5678/);
    assert.match(message, /CPF: \[documento oculto\] ou \[documento oculto\]/);
    assert.equal(maskTaxIds(message, { preserveBarePhone: true }), message);
  }
});

test("names the issuer in messages without gluing a preposition to it", () => {
  const [contest] = whatsappMessages(analyze(exampleText(today), today), "", "");
  assert.match(contest, /uma notificação de trânsito\. Emissor: Departamento Municipal de Trânsito \(exemplo\)\./);
});

test("redacts bare CPFs after number labels or whitespace, including line breaks", () => {
  for (const label of ["CPF nº ", "CPF n° ", "CPF no. ", "CPF número ", "CPF:\n", "CPF\tNÚMERO:\n\u00a0"]) {
    const cpf = `${label}12345678909`;
    assert.equal(maskTaxIds(cpf, { preserveBarePhone: true }), `${label}[documento oculto]`);
    assert.equal(Object.fromEntries(analyze(cpf, today).fields).CPF, "***.***.***-**");
  }
  assert.equal(maskTaxIds("Telefone:\n11912345678", { preserveBarePhone: true }), "Telefone:\n11912345678");
});

test("keeps phone numbers separated from CPF labels by blank lines or other text", () => {
  const options = { preserveBarePhone: true };
  for (const text of ["Mencione CPF\n\n11987654321", "CPF nº:\r\n \t\r\n11987654321", "CPF:\nContato: 11987654321", "CPF\n\nnº\n11987654321", "CPF\nnº\n\n11987654321"]) {
    assert.equal(maskTaxIds(text, options), text);
    assert.equal(Object.fromEntries(analyze(text, today).fields).CPF, undefined);
  }
  assert.equal(maskTaxIds("CPF\r\nnº 12345678909", options), "CPF\r\nnº [documento oculto]");
  assert.equal(maskTaxIds("CPF:\n12345678909", options), "CPF:\n[documento oculto]");
});

test("redacts CPFs when the label, number marker, and number occupy consecutive lines", () => {
  const options = { preserveBarePhone: true };
  for (const marker of ["nº", "n°", "número"]) {
    const label = `CPF\n${marker}\n`;
    for (const number of ["12345678909", "123.456.789-09"]) {
      assert.equal(maskTaxIds(label + number, options), label + "[documento oculto]");
      assert.equal(Object.fromEntries(analyze(label + number, today).fields).CPF, "***.***.***-**");
    }
  }
});
