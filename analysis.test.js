import { test } from "node:test";
import assert from "node:assert/strict";
import { analyze, exampleText, maskTaxIds, whatsappMessages } from "./analysis.js";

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

test("uses the end, not the start, of a contract validity range", () => {
  for (const period of ["Vigência de 03/06/2026 a 30/06/2026", "Prazo de vigência: 03/06/2026 até 30/06/2026"]) {
    const result = analyze(`Contrato\n${period}\nVencimento: 11/06/2026`, today);
    assert.equal(result.deadline.label, "30/06/2026");
    assert.deepEqual(result.earlierDeadlines.map(({ label }) => label), ["11/06/2026"]);
  }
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
  assert.match(messages[0], /contestação/);
  assert.match(messages[1], /confirmar o que preciso fazer/);
  for (const message of messages) {
    assert.match(message, /Jefferson/);
    assert.match(message, /Não reconheço/);
    assert.match(message, /EX-20481/);
    assert.doesNotMatch(message, /123\.456|345\.678\/|00190/);
  }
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

test("detects and redacts an OCR CPF written in groups separated by spaces", () => {
  const result = analyze("Boleto\nEmpresa: Teste (CPF 123 456 789 09)", today);
  assert.equal(Object.fromEntries(result.fields).CPF, "***.***.***-**");
  for (const message of whatsappMessages(result, "", "")) {
    assert.match(message, /CPF \[documento oculto\]/);
    assert.doesNotMatch(message, /123 456 789 09/);
  }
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
  assert.match(contest, /um documento que recebi\. Emissor: Departamento Municipal de Trânsito \(exemplo\)\./);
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
