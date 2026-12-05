export const EXAMPLE = `NOTIFICAÇÃO DE AUTUAÇÃO
Órgão autuador: Departamento Municipal de Trânsito (exemplo)
Auto de infração: EX-20481
Valor da multa: R$ 195,23
Prazo para defesa prévia: {date}
Esta notificação comunica a autuação e permite apresentar defesa prévia no canal oficial do órgão.`;

export function exampleText(now = new Date()) {
  const deadline = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 14);
  return EXAMPLE.replace("{date}", deadline.toLocaleDateString("pt-BR"));
}

const normalize = (text) => text.normalize("NFD").replace(/\p{Mark}/gu, "").toLowerCase();
const INSS_HEADER = /^(?:inss\b|instituto nacional do seguro social\b|(?:notificacao|comunicado|carta|intimacao)\b.*\b(?:inss|instituto nacional do seguro social)\b)/;
const FORMATTED_CPF = /(?<!\d)(?:\d{3}\.\d{3}\.\d{3}-\d{2}|\d{3}[ \t\u00a0]+\d{3}[ \t\u00a0]+\d{3}[ \t\u00a0]+\d{2})(?!\d)/;
const LABELED_CPF = /(\bcpf(?=[^\d\r\n\u2028\u2029]*(?:(?:\r\n|[\r\n\u2028\u2029])[^\d\r\n\u2028\u2029]*)?\d)\s*(?::\s*)?(?:n(?:[º°]|o\.|[úu]mero)\s*(?::\s*)?)?)\d{11}(?!\d)/i;
const HIDDEN_TAX_ID = "[documento oculto]";

const documents = [
  {
    name: "Pedido de retorno",
    pattern: /\b(pedido de retorno|guia de retorno|retorno (?:medico|ambulatorial)|consulta de retorno)\b/,
    medicalSubject: "um pedido de retorno",
    summary: "O documento pede que você volte à unidade de saúde ou marque uma nova consulta. Esta explicação não substitui a orientação da equipe de saúde.",
    steps: ["Entre em contato com a unidade de saúde pelo canal oficial para marcar ou confirmar o retorno.", "Confira se há prazo para agendar, quando deve voltar e o que precisa levar."],
  },
  {
    name: "Laudo médico",
    pattern: /\b(laudo medico|ultrassonografia|ultrassom|raio[ -]x|radiografia|tomografia|ressonancia magnetica)\b/,
    medicalSubject: "um laudo de exame",
    summary: "Este documento descreve o que foi visto em um exame. O laudo é avaliado junto com seus sintomas e histórico; esta explicação não substitui orientação médica.",
    steps: ["Separe o laudo completo e, se tiver, as imagens para mostrar a quem pediu o exame.", "Confirme com a equipe de saúde como rever o resultado e tire suas dúvidas sobre a conclusão do laudo."],
  },
  {
    name: "Exame médico",
    pattern: /\b(hemograma|glicose|glicemia|colesterol|triglicerideos|tsh|laudo laboratorial|resultado do exame|exame laboratorial)\b/,
    medicalSubject: "um laudo de exame",
    summary: "Este documento parece trazer resultados de exames. Um valor fora da faixa do laboratório não confirma uma doença. Esta explicação não substitui orientação médica.",
    steps: ["Separe o laudo completo para mostrar ao médico que pediu o exame e anote dúvidas sobre os resultados marcados como fora da faixa.", "Se não tiver retorno marcado, pergunte à equipe de saúde quando e como rever os resultados."],
  },
  {
    name: "Multa de trânsito",
    pattern: /\b(multa de transito|auto de infracao|notificacao de autuacao|orgao autuador|defesa previa|infracao de transito|renainf)\b/,
    summary: "Este documento parece informar uma infração de trânsito. Uma autuação não é necessariamente uma multa definitiva.",
    steps: ["Confira o auto, a placa e o motivo da infração no site oficial do órgão.", "Se houver erro, confira como apresentar defesa ou recurso e guarde o comprovante do envio."],
  },
  {
    name: "Contrato",
    titlePattern: /^contrato\b/,
    pattern: /\b(contratante|contratada|clausula|rescisao)\b/,
    weakPattern: /\b(contrato|vigencia)\b/,
    summary: "Este documento parece registrar um acordo. Ele pode indicar o que cada parte precisa cumprir, por quanto tempo e em que condições.",
    steps: ["Confira valores, obrigações, duração e regras de cancelamento antes de aceitar ou assinar.", "Peça por escrito a explicação de qualquer cláusula que não esteja clara."],
  },
  {
    name: "Conta de consumo",
    pattern: /\b(kwh|bandeira tarifaria|energia eletrica|abastecimento de agua|conta de agua|conta de luz|unidade consumidora|fatura de energia)\b/,
    summary: "Este documento parece cobrar um serviço de consumo, como água ou energia. O valor pode incluir consumo, tarifas e outros itens.",
    steps: ["Compare o consumo e os valores com a conta anterior no canal oficial da empresa.", "Se houver diferença que você não reconhece, peça a revisão e anote o protocolo."],
  },
  {
    name: "Boleto ou cobrança",
    pattern: /\b(boleto|linha digitavel|cobranca|inadimplencia|negativacao|fatura\s+(?:(?:de|do)\s+)?cartao)\b/,
    weakPattern: /\b(fatura|beneficiario)\b/,
    summary: "Este documento parece pedir um pagamento. Não use o código ou link antes de confirmar de onde veio a cobrança.",
    steps: ["Abra o canal oficial da empresa por conta própria e confirme o beneficiário e o valor.", "Se não reconhecer a cobrança, peça o detalhamento e guarde o protocolo antes de pagar."],
  },
  {
    name: "Carta ou notificação",
    titlePattern: INSS_HEADER,
    pattern: /\b(notificacao|comunicado|intimacao|exigencia|inss|instituto nacional do seguro social|previdencia|beneficio)\b/,
    weakPattern: /\binstituicao financeira\b/,
    summary: "Este documento parece comunicar uma decisão ou solicitar uma resposta. Ele não significa necessariamente que você precisa pagar algo.",
    steps: ["Confirme o remetente pelo site ou telefone oficial, sem usar links do documento se houver dúvida.", "Confira se estão pedindo documentos ou uma resposta e guarde o comprovante de envio."],
  },
];

const fallback = {
  name: "Tipo não identificado",
  summary: "Não consegui reconhecer o tipo do documento com segurança. Confira se o texto está completo e se o título foi lido corretamente.",
  steps: ["Confira o título, quem enviou e se o documento pede alguma ação.", "Se tiver dúvidas, procure o emissor por um canal oficial antes de pagar ou enviar dados."],
};

const glossary = [
  ["Auto de infração", "Registro oficial do que o órgão considera uma infração."],
  ["Notificação de autuação", "Aviso de que uma infração foi registrada. Ainda pode haver oportunidade de apresentar defesa."],
  ["Defesa prévia", "Primeira chance de explicar ao órgão por que você discorda da autuação."],
  ["Recurso", "Pedido para que uma decisão seja revista."],
  ["Penalidade", "Consequência aplicada pelo descumprimento de uma regra."],
  ["Vencimento", "Data limite indicada para pagar ou cumprir uma obrigação."],
  ["Inadimplência", "Situação em que um pagamento não foi feito no prazo."],
  ["Juros de mora", "Valor extra que aumenta com o atraso."],
  ["Multa moratória", "Valor extra cobrado por atraso."],
  ["Protesto", "Registro formal em cartório de uma dívida não paga."],
  ["Negativação", "Registro do débito em uma lista de restrição ao crédito."],
  ["Linha digitável", "Sequência de números usada para pagar um boleto."],
  ["Beneficiário", "Pessoa ou empresa que recebe o pagamento ou benefício."],
  ["Sacado", "Pessoa ou empresa indicada para fazer o pagamento."],
  ["Segunda via", "Outra cópia de um documento."],
  ["Bandeira tarifária", "Sinal da tarifa de energia que pode acrescentar um custo na conta."],
  ["kWh", "Unidade usada para medir a energia consumida."],
  ["Unidade consumidora", "Cadastro do imóvel ou local atendido pela empresa de energia."],
  ["Consumo", "Quantidade usada do serviço, como água ou energia."],
  ["Fatura", "Documento que reúne o que foi cobrado em um período."],
  ["Vigência", "Período em que um acordo está valendo."],
  ["Rescisão", "Encerramento de um contrato."],
  ["Cláusula", "Uma regra ou condição escrita no contrato."],
  ["Foro", "Local indicado para discutir conflitos na Justiça."],
  ["Renovação automática", "O acordo continua sem nova assinatura, conforme as condições do contrato."],
  ["Reajuste", "Mudança no valor conforme uma regra ou índice."],
  ["Aviso prévio", "Comunicação que precisa ser feita com antecedência."],
  ["Protocolo", "Número que permite acompanhar um pedido ou atendimento."],
  ["Intimação", "Comunicação oficial que pode pedir uma ação ou informar uma decisão."],
  ["Exigência", "Pedido para completar informações ou enviar documentos."],
  ["Impugnação", "Contestação formal de um pedido, cobrança ou decisão."],
  ["Débito", "Valor que aparece como devido."],
  ["Hemograma", "Exame que conta e descreve as células do sangue, como glóbulos vermelhos, brancos e plaquetas."],
  ["Glicose", "Açúcar no sangue. O resultado depende do contexto, como o tempo de jejum."],
  ["Glicemia", "Medida da quantidade de açúcar no sangue."],
  ["Colesterol", "Tipo de gordura no sangue que costuma ser avaliado junto com outros marcadores."],
  ["LDL", "Parte do colesterol. A meta pode variar conforme a saúde de cada pessoa."],
  ["HDL", "Parte do colesterol que ajuda a transportar gordura no sangue."],
  ["TSH", "Hormônio medido para ajudar a avaliar o funcionamento da tireoide."],
  ["Valor de referência", "Faixa que o laboratório usa para comparar resultados. Não é um diagnóstico."],
  ["Alterado", "Resultado marcado pelo laboratório como fora da faixa esperada. Mostre ao médico; isso sozinho não confirma doença."],
  ["Hemoglobina", "Proteína dos glóbulos vermelhos que leva oxigênio pelo corpo."],
  ["Ecogenicidade", "Quanto uma parte do corpo reflete o som no ultrassom. Isso muda o brilho na imagem."],
  ["Vias biliares", "Canais por onde passa a bile, líquido que ajuda na digestão."],
  ["Esteatose hepática", "Termo usado para descrever acúmulo de gordura no fígado."],
  ["Correlacionar com os dados clínicos", "Avaliar o que aparece no exame junto com os sintomas e o histórico da pessoa."],
];

const DATE = /\b(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})\b/g;
const DEADLINE = /\b(prazo|data limite|vencimento|vence|pagar ate|defesa ate|responder ate|entregar ate|comparecer ate|validade|vigencia ate|retorno ate)\b/;
const SCHEDULE_ACTION = String.raw`(?:agendar(?:\s+(?:[ao]\s+)?(?:retorno|consulta))?|agendamento)`;
const RETURN_ACTION = String.raw`(?:retorno|retornar)`;
const DATE_QUALIFIER = String.raw`(?:\s+(?:(?:o\s+)?dia|(?:a\s+)?data\s+de))?[\s:]*`;
const NEGATION = String.raw`n[aã]o\s+(?:deve\s+)?`;
const MEDICAL_DATE_ACTIONS = [
  ["Agendar até", new RegExp(String.raw`\b${SCHEDULE_ACTION}\s+ate${DATE_QUALIFIER}$`)],
  ["Retorno até", new RegExp(String.raw`\b${RETURN_ACTION}\s+ate${DATE_QUALIFIER}$`)],
  ["Prazo para retornar em", /\bprazo\s+(?:para|de)\s+(?:retorno|retornar)\s+em[\s:]*$/],
  ["Retorno em", /\b(?:retorno|retornar)(?:\s+em[\s:]*|\s*:\s*)$/],
];
const HISTORICAL_RETURN = /\b(?:(?:ultimo|anterior)\s+retorno|retorno(?:\s+(?:medico|ambulatorial))?\s+(?:ultimo|anterior))(?:\s+em)?[\s:]*$/;
const RELATIVE_RETURN = new RegExp(String.raw`\b(?<negated>${NEGATION})?(?:${RETURN_ACTION}|${SCHEDULE_ACTION})\s+(?:em|at[eé]|dentro de)\s+[1-9]\d*\s+(?:dias?(?:\s+(?:[uú]til|[uú]teis|corrido[s]?))?|semanas?|m[eê]s(?:es)?)\b(?:\s+(?:(?:a contar|a partir)\s+d[aeo]|ap[oó]s\s+[ao])\s+(?:alta|consulta|emiss[aã]o|exame)\b(?:\s*\(\s*${DATE.source}\s*\)|\s+em\s+${DATE.source})?)?`, "gi");
const NEGATED_FIXED_RETURN = new RegExp(String.raw`\b${NEGATION}(?:${RETURN_ACTION}|${SCHEDULE_ACTION})\s+at[eé]${DATE_QUALIFIER}${DATE.source}`, "gi");
const NON_DEADLINE = /\b(emissao|coleta|nascimento|realizacao|autuacao em|publicacao|assinatura|infracao em)\b/;
const VALIDITY_START = /\bvigencia\b\s*:?\s*(?:de\b)?$/;
const RANGE_SEPARATOR = /^\s*(?:a|ate|[-–—])\s*$/;
const dayNumber = (year, month, day) => Date.UTC(year, month - 1, day) / 86400000;

function datesFrom(text, now, isMedical, excludedDates) {
  const today = dayNumber(now.getFullYear(), now.getMonth() + 1, now.getDate());
  const dates = new Map();
  const lines = text.split("\n");
  let offset = 0;
  for (const [index, line] of lines.entries()) {
    const lineOffset = offset;
    offset += line.length + 1;
    const matches = [...line.matchAll(DATE)];
    let lastEnd = 0;
    let validityEnd;
    for (const [position, match] of matches.entries()) {
      const [, d, m, y] = match;
      const epoch = dayNumber(+y, +m, +d);
      const valid = new Date(epoch * 86400000);
      const prefix = line.slice(lastEnd, match.index).trim();
      lastEnd = match.index + match[0].length;
      if (excludedDates.has(lineOffset + match.index)) continue;
      const previous = lines[index - 1]?.trim() ?? "";
      const context = normalize(prefix || (line.trimStart().startsWith(match[0]) && ![...previous.matchAll(DATE)].length ? previous : ""));
      const next = matches[position + 1];
      const startsValidity = Boolean(next) && VALIDITY_START.test(context) && RANGE_SEPARATOR.test(normalize(line.slice(lastEnd, next.index)));
      if (startsValidity) validityEnd = next.index;
      if (+y < 1900 || valid.getUTCMonth() + 1 !== +m || valid.getUTCDate() !== +d) continue;
      const purpose = isMedical ? MEDICAL_DATE_ACTIONS.find(([, pattern]) => pattern.test(context))?.[0] : undefined;
      if (isMedical && HISTORICAL_RETURN.test(context)) continue;
      const explicit = !startsValidity && (match.index === validityEnd || DEADLINE.test(context) || Boolean(purpose));
      const date = { label: `${d.padStart(2, "0")}/${m.padStart(2, "0")}/${y}`, days: epoch - today, explicit, historical: !explicit && (startsValidity || NON_DEADLINE.test(context)) };
      if (explicit && purpose) date.purpose = purpose;
      const key = formatDeadline(date);
      const existing = dates.get(key);
      if (!existing || explicit || (existing.historical && !date.historical)) dates.set(key, date);
    }
  }
  const values = [...dates.values()];
  const labeled = new Set(values.filter(({ purpose }) => purpose).map(({ label }) => label));
  return values.filter(({ purpose, label }) => purpose || !labeled.has(label)).sort((a, b) => b.days - a.days);
}

function issuerFrom(text, doc) {
  const labeled = text.match(/^[ \t]*(?:empresa|concession[aá]ria|[oó]rg[aã]o(?: autuador)?|emissor|emitente|laborat[oó]rio)[ \t]*:[ \t]*([^\r\n]{2,100})/im)?.[1].trim();
  if (labeled) return labeled;
  if (doc.name === "Carta ou notificação") {
    const headers = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).slice(0, 3);
    if (headers.some((header) => INSS_HEADER.test(normalize(header)))) return "INSS";
  }
}

export function analyze(text, now = new Date()) {
  const plain = normalize(text);
  const title = plain.trimStart().split(/\r?\n/, 1)[0];
  const doc = documents.find(({ pattern, titlePattern }) => (titlePattern ?? pattern).test(title))
    ?? documents.find(({ pattern }) => pattern.test(plain))
    ?? documents.find(({ weakPattern }) => weakPattern?.test(plain))
    ?? fallback;
  const isMedical = Boolean(doc.medicalSubject);
  const relativeMatches = isMedical ? [...text.matchAll(RELATIVE_RETURN)] : [];
  const negatedFixed = isMedical ? [...text.matchAll(NEGATED_FIXED_RETURN)] : [];
  const relativeDeadlines = [...new Set(relativeMatches.filter(({ groups }) => !groups.negated).map(([label]) => label.replace(/\s+/g, " ")))];
  const negated = [...negatedFixed, ...relativeMatches.filter(({ groups }) => groups.negated)].sort((a, b) => a.index - b.index);
  const medicalInstructions = [...new Set(negated.map((match) => {
    const tail = text.slice(match.index + match[0].length).match(/^[^.!?;\r\n]*(?:[.!?])?/)[0];
    return (match[0] + tail).replace(/\s+/g, " ").trim();
  }))];
  const excludedDates = new Set([...relativeMatches, ...negatedFixed].flatMap((instruction) =>
    [...instruction[0].matchAll(DATE)].map((date) => instruction.index + date.index)));
  const dates = datesFrom(text, now, isMedical, excludedDates);
  const explicit = dates.filter((date) => date.explicit);
  if (isMedical) explicit.sort((a, b) => Number(isReturnAppointment(a)) - Number(isReturnAppointment(b)) || a.days - b.days);
  const deadline = explicit[0] ?? null;
  const earlierDeadlines = explicit.slice(1);
  if (!isMedical) earlierDeadlines.reverse();
  const candidate = dates.find((date) => !date.historical) ?? null;
  const issuer = issuerFrom(text, doc);
  const reference = text.match(/\b(?:protocolo|auto de infra[çc][ãa]o)(?:[ \t]+(?:n[úu]mero|n[.º°o]+))?[ \t]*[:#-]?[ \t]*([a-z0-9./-]*\d[a-z0-9./-]*)/i)?.[1];
  const amountMatches = text.matchAll(/(-|−[ \t\u00a0]*)?R\$(?:[ \t\u00a0]*([-−])[ \t\u00a0]*|\s*)(\d+(?:\.\d{3})*(?:,\d{2})?)(?!\d)/g);
  const amounts = [...new Set([...amountMatches].map(([, before, after, value]) => `${before || after ? "-" : ""}R$ ${value}`))];
  const cpf = FORMATTED_CPF.test(text) || LABELED_CPF.test(text);
  const cnpj = /\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b|\bcnpj[ \t]*:?[ \t]*\d{14}\b/i.test(text);
  const barcode = text.match(/\b\d{5}\.\d{5}\s+\d{5}\.\d{6}\s+\d{5}\.\d{6}\s+\d\s+\d{14}\b|\b(?:\d{11}[- ]?\d\s+){3}\d{11}[- ]?\d\b|\b\d{47,48}\b/)?.[0]?.replace(/\s+/g, " ");
  const fields = [
    ["Emissor", issuer], ["Protocolo ou auto", reference], ["Valores no texto", amounts.join(" · ")],
    ["Linha digitável", barcode], ["CPF", cpf ? "***.***.***-**" : ""], ["CNPJ", cnpj ? "**.***.***/****-**" : ""],
  ].filter(([, value]) => value);
  const terms = glossary.filter(([term]) => {
    const normalized = normalize(term);
    const expression = normalized === "valor de referencia" ? "referencias?|valores? de referencia" : normalized === "alterado" ? "alterad[oa]s?" : normalized;
    return new RegExp(`\\b(?:${expression})\\b`).test(plain);
  });
  return { doc, fields, terms, deadline, earlierDeadlines, relativeDeadlines, medicalInstructions, candidate, issuer, reference, amounts };
}

export function maskTaxIds(text, { preserveBarePhone = false } = {}) {
  const masked = text
    .replaceAll(new RegExp(FORMATTED_CPF, "g"), HIDDEN_TAX_ID)
    .replace(/(?<!\d)(?:\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}|\d{14})(?!\d)/g, HIDDEN_TAX_ID);
  return preserveBarePhone
    ? masked.replaceAll(new RegExp(LABELED_CPF, "gi"), `$1${HIDDEN_TAX_ID}`)
    : masked.replace(/(?<!\d)\d{11}(?!\d)/g, HIDDEN_TAX_ID);
}

export function formatDeadline({ purpose, label }) {
  return purpose ? `${purpose} ${label}` : label;
}

const isReturnAppointment = ({ purpose }) => purpose === "Retorno em";

export function isOverdueDeadline(date) {
  return date.days < 0 && !isReturnAppointment(date);
}

export function whatsappMessages(result, name, details) {
  const { doc, issuer, reference, amounts, deadline, earlierDeadlines, relativeDeadlines, medicalInstructions } = result;
  const isMedical = Boolean(doc.medicalSubject);
  const opening = name.trim() ? `Olá, meu nome é ${maskTaxIds(name.trim())}.` : "Olá!";
  const dates = deadline ? [deadline, ...(isMedical ? earlierDeadlines : [])] : [];
  const subject = maskTaxIds([
    `Escrevo sobre ${doc.medicalSubject ?? "um documento que recebi"}${!isMedical && issuer ? ` de ${issuer}` : ""}.`,
    !isMedical && reference ? `Referência: ${reference}.` : "",
    !isMedical && amounts.length === 1 ? `Valor informado: ${amounts[0]}.` : "",
    ...dates.map((date) => {
      const instruction = date.purpose ? formatDeadline(date) : `Data indicada no documento: ${date.label}`;
      return `${instruction}.${isMedical && isOverdueDeadline(date) ? " Prazo vencido." : ""}`;
    }),
    ...relativeDeadlines.map((label) => `Orientação de prazo: ${label}.`),
  ].filter(Boolean).join(" "));
  const extra = maskTaxIds(details.trim(), { preserveBarePhone: true });
  const contest = isMedical
    ? "Gostaria de pedir a revisão de uma informação do documento. Podem indicar um canal seguro e explicar como solicitar a correção?"
    : "Gostaria de registrar minha contestação. Podem informar o motivo e o detalhamento, o canal oficial para revisão e o prazo para enviar os comprovantes? Peço também o número do protocolo.";
  const returnQuestion = medicalInstructions.length
    ? "Podem confirmar a orientação sobre quando devo marcar o retorno?"
    : deadline || relativeDeadlines.length || doc.name === "Pedido de retorno"
      ? "Podem confirmar o prazo e como agendar o retorno?"
      : "Podem confirmar como posso conversar com a equipe sobre o resultado e se preciso agendar um retorno?";
  const reply = isMedical
    ? `${returnQuestion} Se for necessário compartilhar o documento, por favor indiquem um canal seguro.`
    : "Podem confirmar o que preciso fazer, por qual canal e em que prazo? Se for necessário enviar documentos, por favor me digam quais.";
  return [contest, reply].map((message) => [opening, subject, extra, message, "Agradeço pela ajuda."].filter(Boolean).join("\n\n"));
}
