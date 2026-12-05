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
    name: "Exame médico",
    pattern: /\b(hemograma|glicose|glicemia|colesterol|triglicerideos|tsh|laudo laboratorial|resultado do exame|exame laboratorial)\b/,
    summary: "Este documento parece trazer resultados de exames. As faixas de referência ajudam na leitura, mas não dão um diagnóstico.",
    steps: ["Guarde o laudo completo e mostre-o ao médico que pediu o exame.", "Se houver indicação de retorno ou orientação escrita no laudo, confirme com a equipe de saúde."],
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
];

const MONTHS = ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const DATE = /\b(\d{1,2})(?:[/.\-](\d{1,2})[/.\-]|\s+de\s+(janeiro|fevereiro|mar[cç]o|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\s+de\s+)(\d{4})\b/gi;
const CLAUSE_BOUNDARY = /[;!?]|\.(?=\s|$)/;
const DEADLINE = /\b(prazo|data limite|vencimento|vence|pagar ate|defesa ate|responder ate|entregar ate|comparecer ate|cancelar ate|cancelamento ate|validade|vigencia ate|retorno ate)\b/;
const UNTIL_DATE = /\bate(?:\s+(?:o\s+)?dia)?\s*$/;
const DIRECT_DEADLINE = /(?:\bvence(?:\s+em)?|:)\s*$/;
const EXTENSION = /\b(?:prorrogad[oa]s?|prorrogacao)(?:\s+do\s+prazo)?\s+ate\b/;
const DATE_ALTERNATIVE = /^(?:[,/]\s*|(?:,\s*)?(?:ou|e)\s*)$/;
const DATE_REFERENCE = /\b(?:conforme|referente a|fatura de|cobranca de)\b/;
const NON_DEADLINE = /\b(emissao|coleta|nascimento|realizacao|autuacao em|publicacao|assinatura|infracao em)\b/;
const COUNT_WORD = "(?:um|uma|dois|duas|tr[eê]s|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze|catorze|quatorze|quinze|dezesseis|dezessete|dezoito|dezenove|vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa|cem|cento)";
const DURATION = String.raw`(?:\d+(?:\s*\(\s*\p{L}+(?:\s+\p{L}+)*\s*\))?|${COUNT_WORD}(?:\s+e\s+${COUNT_WORD})*)\s+(?:horas?|dias?|semanas?|m[eê]s(?:es)?)\b`;
const ANCHOR_START = String.raw`\s*(?:(?:[úu]teis|corridos)\s+)?(?:ap[oó]s|a\s+partir\s+d(?:e|[ao]s?))\b`;
const RELATIVE_DEADLINE = new RegExp(String.raw`\b(?:(?:prazo\s+de|aviso\s+pr[ée]vio\s+de|anteced[êe]ncia\s+de|em\s+at[ée])\s+(?:(?:no\s+m[ií]nimo|at[ée])\s+)?${DURATION}|${DURATION}(?=${ANCHOR_START}))`, "giu");
const ANCHOR_PREFIX = new RegExp(`^${ANCHOR_START}`, "iu");
const ANCHOR_DATE = new RegExp(String.raw`${DATE.source}|(?<![\d/])\b(?:0?[1-9]|[12]\d|3[01])/(?:0?[1-9]|1[0-2])(?![\d/])`, "iu");
const VALIDITY_START = /\bvigencia\b\s*:?\s*(?:de\b)?$/;
const RANGE_SEPARATOR = /^\s*(?:a|ate|[-–—])\s*$/;
const dayNumber = (year, month, day) => Date.UTC(year, month - 1, day) / 86400000;

function isAnchorPrefix(text) {
  return ANCHOR_PREFIX.test(text) && !/,\s*ate\b/.test(normalize(text));
}

function datesFrom(text, now) {
  const today = dayNumber(now.getFullYear(), now.getMonth() + 1, now.getDate());
  const dates = new Map();
  const ambiguousDeadlines = new Set();
  const lines = text.split(/\r?\n/);
  for (const [index, line] of lines.entries()) {
    const matches = [...line.matchAll(DATE)];
    const lineDates = [];
    let lastEnd = 0;
    let validityEnd;
    let pendingDeadline;
    let clauseDeadline;
    let hasRelativeDuration = false;
    const alternatives = new Set();
    const collectAmbiguity = () => {
      if (!alternatives.size) return;
      clauseDeadline.explicit = false;
      ambiguousDeadlines.add(clauseDeadline.label);
      for (const label of alternatives) ambiguousDeadlines.add(label);
      alternatives.clear();
    };
    for (const [position, match] of matches.entries()) {
      const [, d, numericMonth, writtenMonth, y] = match;
      const m = numericMonth ? +numericMonth : MONTHS.indexOf(normalize(writtenMonth)) + 1;
      const epoch = dayNumber(+y, m, +d);
      const valid = new Date(epoch * 86400000);
      const prefix = line.slice(lastEnd, match.index).trim();
      lastEnd = match.index + match[0].length;
      const previous = lines[index - 1]?.trim() ?? "";
      const clauses = (prefix || (line.trimStart().startsWith(match[0]) && ![...previous.matchAll(DATE)].length ? previous : "")).split(CLAUSE_BOUNDARY);
      if (clauses.length > 1) {
        collectAmbiguity();
        pendingDeadline = undefined;
        clauseDeadline = undefined;
        hasRelativeDuration = false;
      }
      const context = clauses.at(-1);
      const next = matches[position + 1];
      const startsValidity = Boolean(next) && VALIDITY_START.test(normalize(context)) && RANGE_SEPARATOR.test(normalize(line.slice(lastEnd, next.index)));
      if (startsValidity) validityEnd = next.index;
      if (+y < 1900 || valid.getUTCMonth() + 1 !== m || valid.getUTCDate() !== +d) continue;
      const lastRelative = [...context.matchAll(RELATIVE_DEADLINE)].at(-1);
      const afterRelative = lastRelative ? context.slice(lastRelative.index + lastRelative[0].length) : context;
      if (lastRelative) hasRelativeDuration = true;
      const anchorsDuration = lastRelative && isAnchorPrefix(afterRelative);
      const dateContext = normalize(afterRelative);
      const hasUntilMarker = UNTIL_DATE.test(dateContext);
      const extendsDeadline = hasUntilMarker && EXTENSION.test(dateContext);
      const hasDeadlineLabel = DEADLINE.test(dateContext) || (hasRelativeDuration && hasUntilMarker);
      const hasDirectMarker = hasUntilMarker || DIRECT_DEADLINE.test(dateContext);
      const isReference = DATE_REFERENCE.test(dateContext);
      const historical = startsValidity || Boolean(anchorsDuration) || NON_DEADLINE.test(normalize(context));
      const endsValidity = match.index === validityEnd;
      const moveDeadline = pendingDeadline && hasDirectMarker && !hasDeadlineLabel && !historical && !lastRelative && !endsValidity;
      const explicit = !startsValidity && !anchorsDuration && Boolean(endsValidity || hasDeadlineLabel || moveDeadline || extendsDeadline);
      if (moveDeadline) pendingDeadline.explicit = false;
      if (explicit && extendsDeadline && clauseDeadline) clauseDeadline.explicit = false;
      const date = { label: `${d.padStart(2, "0")}/${String(m).padStart(2, "0")}/${y}`, days: epoch - today, explicit, historical: !explicit && historical };
      if (explicit && (moveDeadline || extendsDeadline)) alternatives.clear();
      else if (explicit) collectAmbiguity();
      else if (clauseDeadline && date.label !== clauseDeadline.label && !historical && !lastRelative && !isReference && (pendingDeadline || DATE_ALTERNATIVE.test(dateContext))) alternatives.add(date.label);
      if (explicit || historical || lastRelative) pendingDeadline = explicit && !endsValidity && !hasDirectMarker ? date : undefined;
      if (explicit) clauseDeadline = date;
      lineDates.push(date);
    }
    collectAmbiguity();
    for (const date of lineDates) {
      const existing = dates.get(date.label);
      if (!existing || date.explicit || (existing.historical && !date.historical)) dates.set(date.label, date);
    }
  }
  return { dates: [...dates.values()].sort((a, b) => b.days - a.days), ambiguousDeadlines: [...ambiguousDeadlines] };
}

function relativeDeadlinesFrom(text) {
  const excerpts = new Map();
  const anchors = new Set();
  for (const part of text.split(/[\r\n]+/).flatMap((line) => line.split(CLAUSE_BOUNDARY))) {
    const clause = part.trim().replace(/\s+/g, " ");
    for (const match of clause.matchAll(RELATIVE_DEADLINE)) {
      const start = Math.max(0, match.index - 60);
      const durationEnd = match.index + match[0].length;
      const end = durationEnd + 100;
      const excerpt = `${start ? "…" : ""}${clause.slice(start, end)}${end < clause.length ? "…" : ""}`;
      excerpts.set(normalize(excerpt), excerpt);
      const tail = clause.slice(durationEnd);
      const anchor = tail.match(ANCHOR_DATE);
      if (anchor && isAnchorPrefix(tail.slice(0, anchor.index))) anchors.add(anchor[0]);
    }
  }
  return { relativeDeadlines: [...excerpts.values()], relativeAnchors: [...anchors] };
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
  const { dates, ambiguousDeadlines } = datesFrom(text, now);
  const explicit = dates.filter((date) => date.explicit);
  const deadline = explicit[0] ?? null;
  const earlierDeadlines = explicit.slice(1).reverse();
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
  return { doc, fields, terms, deadline, earlierDeadlines, candidate, ambiguousDeadlines, ...relativeDeadlinesFrom(text), issuer, reference, amounts };
}

export function maskTaxIds(text, { preserveBarePhone = false } = {}) {
  const masked = text
    .replaceAll(new RegExp(FORMATTED_CPF, "g"), HIDDEN_TAX_ID)
    .replace(/(?<!\d)(?:\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}|\d{14})(?!\d)/g, HIDDEN_TAX_ID);
  return preserveBarePhone
    ? masked.replaceAll(new RegExp(LABELED_CPF, "gi"), `$1${HIDDEN_TAX_ID}`)
    : masked.replace(/(?<!\d)\d{11}(?!\d)/g, HIDDEN_TAX_ID);
}

export function whatsappMessages(result, name, details) {
  const { doc, issuer, reference, amounts, deadline } = result;
  const isMedical = doc.name === "Exame médico";
  const opening = name.trim() ? `Olá, meu nome é ${maskTaxIds(name.trim())}.` : "Olá!";
  const subject = maskTaxIds([
    `Escrevo sobre ${isMedical ? "um laudo de exame" : "um documento que recebi"}${issuer ? ` de ${issuer}` : ""}.`,
    !isMedical && reference ? `Referência: ${reference.replace(/\p{P}+$/u, "")}.` : "",
    !isMedical && amounts.length === 1 ? `Valor informado: ${amounts[0]}.` : "",
    deadline ? `Data indicada no documento: ${deadline.label}.` : "",
  ].filter(Boolean).join(" "));
  const extra = maskTaxIds(details.trim(), { preserveBarePhone: true });
  const contest = isMedical
    ? "Gostaria de solicitar a revisão de uma informação do laudo. Podem me informar o canal seguro para solicitar a correção e os próximos passos?"
    : "Gostaria de registrar minha contestação. Podem informar o motivo e o detalhamento, o canal oficial para revisão e o prazo para enviar os comprovantes? Peço também o número do protocolo.";
  const reply = isMedical
    ? "Podem confirmar se preciso agendar um retorno e como devo proceder? Se for necessário compartilhar o laudo, por favor indiquem um canal seguro."
    : "Podem confirmar o que preciso fazer, por qual canal e em que prazo? Se for necessário enviar documentos, por favor me digam quais.";
  return [contest, reply].map((message) => [opening, subject, extra, message, "Agradeço pela ajuda."].filter(Boolean).join("\n\n"));
}
