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
const ID_INLINE_SPACE = String.raw`[^\S\r\n\u2028\u2029]*`;
const ID_WRAPPED_LINE = String.raw`(?:\r\n|[\r\n\u2028\u2029])${ID_INLINE_SPACE}`;
const ID_SEPARATOR_SPACE = `${ID_INLINE_SPACE}(?:${ID_WRAPPED_LINE})?`;
const idSeparator = (separator) => `${ID_SEPARATOR_SPACE}${separator}${ID_SEPARATOR_SPACE}`;
const ID_DOT = idSeparator(String.raw`\.`);
const ID_SLASH = idSeparator("/");
const ID_HYPHEN = idSeparator("-");
const CPF_WITH_SEPARATORS = String.raw`\d{3}${ID_DOT}\d{3}${ID_DOT}\d{3}${ID_HYPHEN}\d{2}|\d{3}[ \t\u00a0]+\d{3}[ \t\u00a0]+\d{3}[ \t\u00a0]+\d{2}`;
const CNPJ_WITH_SEPARATORS = String.raw`\d{2}${ID_DOT}\d{3}${ID_DOT}\d{3}${ID_SLASH}\d{4}${ID_HYPHEN}\d{2}`;
const FORMATTED_CPF = new RegExp(String.raw`(?<!\d)(?:${CPF_WITH_SEPARATORS})(?!\d|\.\d|${ID_SLASH}\d)`);
const FORMATTED_CNPJ = new RegExp(String.raw`(?<!\d)${CNPJ_WITH_SEPARATORS}(?!\d)`);
const NUMBER_MARKER = String.raw`n(?:[º°]|o\.|[úu]mero)`;
const LABEL_GAP = `(?:${ID_INLINE_SPACE}[:-])?${ID_INLINE_SPACE}`;
const LABEL_DOT = String.raw`${ID_INLINE_SPACE}\.`;
const WRAPPED_LABEL_GAP = `${ID_INLINE_SPACE}(?:(?::${ID_INLINE_SPACE})?(?:${ID_WRAPPED_LINE})?|${ID_WRAPPED_LINE}:${ID_INLINE_SPACE})`;
const BARE_CPF_WITH_EXPLICIT_LABEL = new RegExp(String.raw`(\bcpf(?:${ID_INLINE_SPACE}:${ID_WRAPPED_LINE}|${ID_WRAPPED_LINE}:${ID_INLINE_SPACE}|${WRAPPED_LABEL_GAP}${NUMBER_MARKER}${WRAPPED_LABEL_GAP}))\d{11}(?!\d)`, "i");

function labeledTaxId(label, formatted, digits) {
  const dottedLabel = [...label].join(LABEL_DOT + ID_INLINE_SPACE) + `(?:${LABEL_DOT})?`;
  return new RegExp(String.raw`(\b(?:${label}|${dottedLabel})${LABEL_GAP}(?:(?:${NUMBER_MARKER}|n\.)${LABEL_GAP})?)(?:${formatted}|\d{${digits}})(?!\d)`, "i");
}
const LABELED_CPF = labeledTaxId("cpf", CPF_WITH_SEPARATORS, 11);
const LABELED_CNPJ = labeledTaxId("cnpj", CNPJ_WITH_SEPARATORS, 14);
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
    pattern: /\b(multa de transito|auto de infracao|notificacao de autuacao|notificacao de penalidade|orgao autuador|defesa previa|infracao de transito|renainf|detran|denatran|senatran|ctb|jari|cetran|fici|ait|renavam|policia rodoviaria)\b/,
    summary: "Este documento parece informar uma infração de trânsito. Uma autuação não é necessariamente uma multa definitiva.",
    steps: ["Confira o auto (AIT), a placa e o motivo da infração no site oficial do órgão autuador ou no app Carteira Digital de Trânsito (CDT).", "Se houver erro, apresente defesa prévia ou recurso à JARI dentro do prazo e guarde o comprovante do envio."],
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
    pattern: /\b(kwh|bandeira tarifaria|energia eletrica|abastecimento de agua|conta de agua|conta de luz|unidade consumidora|fatura de energia|telefonia|banda larga|operadora|anatel|aneel|gas encanado|saneamento|plano pos[- ]pago|plano controle|fatura mensal|servicos digitais|sva)\b/,
    summary: "Este documento parece cobrar um serviço contínuo, como energia, água, internet ou telefonia. O total pode incluir consumo, tarifas e cobranças extras.",
    steps: ["Compare o consumo e cada item da fatura com o mês anterior no canal oficial da empresa.", "Se houver cobrança que você não reconhece, peça a revisão e o estorno em fatura corrigida e anote o protocolo."],
  },
  {
    name: "Boleto ou cobrança",
    pattern: /\b(boleto|linha digitavel|cobranca|inadimplencia|negativacao|nosso numero|fatura\s+(?:(?:de|do)\s+)?cartao)\b/,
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
  ["AIT", "Sigla de Auto de Infração de Trânsito — o número que identifica a autuação."],
  ["Notificação de autuação", "Aviso de que uma infração foi registrada. Ainda pode haver oportunidade de apresentar defesa."],
  ["Notificação de penalidade", "Aviso de que a multa foi aplicada. Ainda é possível recorrer à JARI ou pagar com desconto dentro do prazo."],
  ["Defesa prévia", "Primeira chance de explicar ao órgão por que você discorda da autuação."],
  ["FICI", "Formulário de Identificação do Condutor Infrator, usado para indicar quem dirigia o veículo na data da infração."],
  ["JARI", "Junta Administrativa de Recursos de Infrações — órgão que analisa o recurso contra uma multa de trânsito."],
  ["SNE", "Sistema de Notificação Eletrônica. Permite até 40% de desconto na multa, mas costuma exigir abrir mão de apresentar defesa ou recurso."],
  ["Recurso", "Pedido para que uma decisão seja revista."],
  ["Penalidade", "Consequência aplicada pelo descumprimento de uma regra."],
  ["Vencimento", "Data limite indicada para pagar ou cumprir uma obrigação."],
  ["Inadimplência", "Situação em que um pagamento não foi feito no prazo."],
  ["Juros de mora", "Valor extra que aumenta com o atraso."],
  ["Multa moratória", "Valor extra cobrado por atraso. Em relações de consumo, o Código de Defesa do Consumidor limita a 2%."],
  ["Protesto", "Registro formal em cartório de uma dívida não paga."],
  ["Negativação", "Registro do débito em uma lista de restrição ao crédito."],
  ["Linha digitável", "Sequência de números usada para pagar um boleto."],
  ["Nosso número", "Código usado pelo banco ou emissor para identificar um boleto específico."],
  ["Beneficiário", "Pessoa ou empresa que recebe o pagamento ou benefício."],
  ["Sacado", "Pessoa ou empresa indicada para fazer o pagamento."],
  ["Segunda via", "Outra cópia de um documento."],
  ["Bandeira tarifária", "Sinal da tarifa de energia que pode acrescentar um custo na conta."],
  ["kWh", "Unidade usada para medir a energia consumida."],
  ["Unidade consumidora", "Cadastro do imóvel ou local atendido pela empresa de energia."],
  ["CIP", "Contribuição de Iluminação Pública, taxa municipal cobrada junto com a conta de luz."],
  ["SVA", "Serviço de Valor Adicionado (como apps, antivírus ou clubes digitais) cobrado à parte na fatura de telefonia ou internet."],
  ["Suspensão do fornecimento", "Aviso de que o serviço pode ser cortado se o débito não for quitado ou contestado no prazo."],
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

const MEDICAL_ONLY_TERMS = new Set(["Valor de referência", "Alterado"]);

const MONTHS = ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const DATE = /\b(\d{1,2})(?:[/.\-](\d{1,2})[/.\-]|\s+de\s+(janeiro|fevereiro|mar[cç]o|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\s+de\s+)(\d{4})\b/gi;
const CLAUSE_BOUNDARY = /[;!?]|\.(?=\s|$)/;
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
const COUNT_WORD = "(?:um|uma|dois|duas|tr[eê]s|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze|catorze|quatorze|quinze|dezesseis|dezessete|dezoito|dezenove|vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa|cem|cento)";
const DURATION = String.raw`(?:\d+(?:\s*\(\s*\p{L}+(?:\s+\p{L}+)*\s*\))?|${COUNT_WORD}(?:\s+e\s+${COUNT_WORD})*)\s+(?:horas?|dias?|semanas?|m[eê]s(?:es)?)\b`;
const RELATIVE_RETURN = new RegExp(String.raw`\b(?<negated>${NEGATION})?(?:${RETURN_ACTION}|${SCHEDULE_ACTION})\s+(?:em|at[eé]|dentro de)\s+${DURATION}(?:\s+(?:[uú]til|[uú]teis|corrid[oa]s?)\b)?(?:\s+(?:(?:a contar|a partir)\s+d[aeo]|ap[oó]s\s+[ao])\s+(?:alta|consulta|emiss[aã]o|exame)\b(?:\s*\(\s*${DATE.source}\s*\)|\s+em\s+${DATE.source})?)?`, "giu");
const NEGATED_FIXED_RETURN = new RegExp(String.raw`\b${NEGATION}(?:${RETURN_ACTION}|${SCHEDULE_ACTION})\s+at[eé]${DATE_QUALIFIER}${DATE.source}`, "gi");
const DEADLINE = /\b(prazo|data limite|vencimento|vence(?: em)?|pagar ate|defesa ate|recurso(?:\s+(?:a|na|para(?:\s+a)?))?\s+jari|recurso ate|responder ate|entregar ate|comparecer ate|cancelar ate|cancelamento ate|validade|vigencia ate|retorno ate|nao receber apos|indicacao do condutor|fici ate|jari ate)\b/;
const VENCIMENTO = /\b(vencimento|vence(?: em)?)\b/;
const PAYMENT_DEADLINE = /\b(?:pagar ate|pagamento ate|(?:prazo|data limite) (?:de|para) (?:o )?pagamento)\b/;
const CONTEST_DEADLINE = /\b(?:contestar|contestacao|recorrer|recurso|defesa|impugnar|impugnacao|jari)\b/;
const UNTIL_DATE = /\bate(?:\s+(?:o\s+)?dia)?\s*$/;
const MEDICAL_LEAVE_END = new RegExp(String.raw`\b(?:afastamento|licenca|atestado)(?:\s+(?:medic[oa]|laboral|do trabalho|valid[oa]|vigente|prorrogad[oa]))*\s+${UNTIL_DATE.source}`);
const DIRECT_DEADLINE = /(?:\bvence(?:\s+em)?|:)\s*$/;
const EXTENSION = /\b(?:prorrogad[oa]s?|prorrogacao)(?:\s+do\s+prazo)?\s+ate\b/;
const DATE_ALTERNATIVE = /^(?:[,/]\s*|(?:,\s*)?(?:ou|e)\s*)$/;
const DATE_REFERENCE = /\b(?:conforme|referente a|fatura de|cobranca de)\b/;
const NON_DEADLINE = /\b(?:(?:emissao|emitid[oa] em|data do documento|coleta|nascimento|realizacao|autuacao em|publicacao|assinatura|infracao em|data da infracao|leitura anterior|leitura atual|proxima leitura|periodo de referencia|referencia|atendimento (?:em|para)|agendad[oa] (?:em|para)|fatura (?:de|do dia))\b|(?:atendimento|fatura)\s*:)/;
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

function datesFrom(text, now, isMedical, excludedDates) {
  const today = dayNumber(now.getFullYear(), now.getMonth() + 1, now.getDate());
  const dates = new Map();
  const ambiguousDeadlines = new Set();
  const lines = text.split("\n");
  let offset = 0;
  for (const [index, line] of lines.entries()) {
    const lineOffset = offset;
    offset += line.length + 1;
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
      const dateOffset = lineOffset + match.index;
      if (excludedDates.has(dateOffset)) {
        if (excludedDates.get(dateOffset)) hasRelativeDuration = true;
        continue;
      }
      const context = clauses.at(-1);
      const next = matches[position + 1];
      const startsValidity = Boolean(next) && VALIDITY_START.test(normalize(context)) && RANGE_SEPARATOR.test(normalize(line.slice(lastEnd, next.index)));
      if (startsValidity) validityEnd = next.index;
      if (+y < 1900 || valid.getUTCMonth() + 1 !== m || valid.getUTCDate() !== +d) continue;
      const normalizedContext = normalize(context);
      const purpose = isMedical ? MEDICAL_DATE_ACTIONS.find(([, pattern]) => pattern.test(normalizedContext))?.[0] : undefined;
      if (isMedical && HISTORICAL_RETURN.test(normalizedContext)) continue;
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
      const isLeaveEnd = isMedical && MEDICAL_LEAVE_END.test(dateContext);
      const historical = startsValidity || Boolean(anchorsDuration) || isLeaveEnd || NON_DEADLINE.test(normalizedContext);
      const endsValidity = match.index === validityEnd;
      const moveDeadline = pendingDeadline && hasDirectMarker && !hasDeadlineLabel && !historical && !lastRelative && !endsValidity;
      const explicit = !startsValidity && !anchorsDuration && !isLeaveEnd && Boolean(endsValidity || hasDeadlineLabel || purpose || moveDeadline || extendsDeadline);
      const isDueDate = explicit && Boolean(VENCIMENTO.test(dateContext) || (moveDeadline && pendingDeadline.isDueDate) || (extendsDeadline && clauseDeadline?.isDueDate));
      if (moveDeadline) pendingDeadline.explicit = false;
      if (explicit && extendsDeadline && clauseDeadline) clauseDeadline.explicit = false;
      const date = { label: `${d.padStart(2, "0")}/${String(m).padStart(2, "0")}/${y}`, days: epoch - today, explicit, isDueDate, historical: !explicit && historical };
      if (explicit && purpose) date.purpose = purpose;
      if (explicit && !isDueDate && !purpose) {
        const previousDeadline = moveDeadline ? pendingDeadline : extendsDeadline ? clauseDeadline : undefined;
        const kind = PAYMENT_DEADLINE.test(dateContext) ? "payment"
          : CONTEST_DEADLINE.test(dateContext) ? "contest"
            : previousDeadline?.kind;
        if (kind) date.kind = kind;
      }
      if (explicit && (moveDeadline || extendsDeadline)) alternatives.clear();
      else if (explicit) collectAmbiguity();
      else if (clauseDeadline && date.label !== clauseDeadline.label && !historical && !lastRelative && !isReference && (pendingDeadline || DATE_ALTERNATIVE.test(dateContext))) alternatives.add(date.label);
      if (explicit || historical || lastRelative) pendingDeadline = explicit && !endsValidity && !hasDirectMarker && !purpose ? date : undefined;
      if (explicit) clauseDeadline = date;
      lineDates.push(date);
    }
    collectAmbiguity();
    for (const date of lineDates) {
      const key = formatDeadline(date);
      const existing = dates.get(key);
      if (!existing || date.explicit || (existing.historical && !date.historical)) dates.set(key, date);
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
  const labeled = text.match(/^[ \t]*(?:empresa|concession[aá]ria|operadora|[oó]rg[aã]o(?: autuador)?|emissor|emitente|laborat[oó]rio)[ \t]*:[ \t]*([^\r\n]{2,100})/im)?.[1].trim();
  if (labeled) return labeled;
  if (doc.name === "Carta ou notificação") {
    const headers = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).slice(0, 3);
    if (headers.some((header) => INSS_HEADER.test(normalize(header)))) return "INSS";
  }
}

function primaryAmountFrom(text, amounts) {
  const primaryPatterns = [
    /(?:total a pagar|valor cobrado(?: atualizado)?|valor atualizado|total da fatura)\s*(?:\([^)]*\))?(?:\s*(?::|-[ \t\u00a0]+)\s*|\s+)(-|−[ \t\u00a0]*)?R\$(?:[ \t\u00a0]*([-−])[ \t\u00a0]*|\s*)(\d+(?:\.\d{3})*(?:,\d{2})?)(?!\d)/i,
    /(?:valor total|valor do documento|valor(?: original)? da multa|valor da penalidade)\s*(?:\([^)]*\))?(?:\s*(?::|-[ \t\u00a0]+)\s*|\s+)(-|−[ \t\u00a0]*)?R\$(?:[ \t\u00a0]*([-−])[ \t\u00a0]*|\s*)(\d+(?:\.\d{3})*(?:,\d{2})?)(?!\d)/i,
  ];
  for (const pattern of primaryPatterns) {
    const match = text.match(pattern);
    if (match) return `${match[1] || match[2] ? "-" : ""}R$ ${match[3]}`;
  }
  return amounts.length === 1 ? amounts[0] : null;
}

function lateFeePercentFrom(plain) {
  const match = plain.match(/\bmulta\b[^.\n]{0,40}?(\d+(?:[.,]\d+)?)\s*%/);
  if (!match) return null;
  const value = Number.parseFloat(match[1].replace(",", "."));
  return Number.isFinite(value) && value > 2 && value <= 100 ? match[1] : null;
}

function contextualGuidance(doc, plain, isOverdue) {
  const alerts = [];
  const steps = [...doc.steps];
  const isBill = doc.name === "Boleto ou cobrança" || doc.name === "Conta de consumo";

  if (isBill && isOverdue) {
    alerts.push("Esta cobrança já está vencida. Peça a 2ª via atualizada pelo canal oficial e confira os encargos antes de pagar.");
  }
  if (isBill) {
    const lateFeePercent = lateFeePercentFrom(plain);
    if (lateFeePercent) {
      alerts.push(`A multa por atraso informada (${lateFeePercent}%) está acima do limite de 2% previsto no Código de Defesa do Consumidor para relações de consumo. Peça o recálculo antes de pagar.`);
    }
    if (/\b(sva|servicos? digitais?|servicos? de terceiros|seguro|assistencia residencial|protecao digital|clube|cobranca avulsa|multa de fidelidade|nao contratad[oa])\b/.test(plain)) {
      alerts.push("O documento lista cobranças extras ou de terceiros (como SVA, seguro ou taxa avulsa). Se você não contratou, peça o cancelamento imediato e o estorno em fatura corrigida.");
    }
    if (/\b(negativacao|spc|serasa|protesto|suspensao do fornecimento|aviso de corte|corte de energia|corte de agua)\b/.test(plain)) {
      alerts.push("Há aviso de restrição de crédito (SPC/Serasa/protesto) ou suspensão do serviço. Registre sua contestação o quanto antes e guarde o protocolo.");
    }
  }

  if (doc.name === "Multa de trânsito") {
    if (/\b(notificacao de penalidade|jari)\b/.test(plain)) {
      steps.push("Na notificação de penalidade, você pode recorrer à JARI dentro do prazo ou pagar com 20% de desconto até o vencimento (o desconto de 40% via SNE costuma exigir abrir mão do recurso).");
    } else if (/\b(indicacao do condutor|fici|defesa previa|notificacao de autuacao)\b/.test(plain)) {
      steps.push("Se outra pessoa estava dirigindo, faça a indicação do real infrator (FICI) antes do prazo final.");
    }
  } else if (doc.name === "Conta de consumo") {
    if (/\b(telefonia|banda larga|operadora|anatel|plano pos[- ]pago|plano controle|celular)\b/.test(plain)) {
      steps.push("Se a operadora não resolver no SAC, registre reclamação na Ouvidoria, na Anatel (1331 / app Anatel Consumidor) ou no Consumidor.gov.br com o protocolo.");
    } else if (/\b(energia|kwh|aneel|conta de luz|bandeira tarifaria)\b/.test(plain)) {
      steps.push("Se a concessionária não resolver, leve o protocolo à Ouvidoria, à ANEEL ou ao Procon / Consumidor.gov.br.");
    } else {
      steps.push("Se a empresa não resolver no atendimento inicial, registre reclamação na Ouvidoria ou no Procon / Consumidor.gov.br com o protocolo.");
    }
  } else if (doc.name === "Boleto ou cobrança") {
    steps.push("Se a cobrança tiver encargos abusivos ou não for resolvida, registre reclamação no Procon ou no Consumidor.gov.br guardando o boleto e o protocolo.");
  }

  return { alerts, steps };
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
  const medicalRelativeDeadlines = [...new Set(relativeMatches.filter(({ groups }) => !groups.negated).map(([label]) => label.replace(/\s+/g, " ")))];
  const negated = [...negatedFixed, ...relativeMatches.filter(({ groups }) => groups.negated)].sort((a, b) => a.index - b.index);
  const medicalInstructions = [...new Set(negated.map((match) => {
    const tail = text.slice(match.index + match[0].length).match(/^[^.!?;\r\n]*(?:[.!?])?/)[0];
    return (match[0] + tail).replace(/\s+/g, " ").trim();
  }))];
  const excludedDates = new Map([...relativeMatches, ...negatedFixed].flatMap((instruction) => {
    const anchorsDuration = Boolean(instruction.groups && !instruction.groups.negated);
    return [...instruction[0].matchAll(DATE)].map((date) => [instruction.index + date.index, anchorsDuration]);
  }));
  const { dates, ambiguousDeadlines } = datesFrom(text, now, isMedical, excludedDates);
  const relative = isMedical
    ? { relativeDeadlines: medicalRelativeDeadlines, relativeAnchors: [] }
    : relativeDeadlinesFrom(text);
  const explicit = dates.filter((date) => date.explicit);
  let ordered;
  if (isMedical) {
    ordered = explicit.sort((a, b) => Number(isReturnAppointment(a)) - Number(isReturnAppointment(b)) || a.days - b.days);
  } else {
    const upcoming = explicit.filter((date) => date.days >= 0).sort((a, b) => a.days - b.days);
    const past = explicit.filter((date) => date.days < 0).sort((a, b) => b.days - a.days);
    ordered = [...upcoming, ...past];
  }
  const [deadline = null, ...otherDeadlines] = ordered;
  const earlierDeadlines = otherDeadlines;
  const candidate = dates.find((date) => !date.historical) ?? null;
  const issuer = issuerFrom(text, doc);
  const reference = text.match(/\b(?:protocolo|auto de infra[çc][ãa]o|ait|nosso n[úu]mero|n[º°.]?\s*da fatura|fatura\s+n[.º°o]+|unidade consumidora|instala[çc][ãa]o)(?:[ \t]+(?:n[úu]mero|n[.º°o]+))?[ \t]*[:#-]?[ \t]*([a-z0-9./-]*\d[a-z0-9./-]*)/i)?.[1];
  const amountMatches = text.matchAll(/(-|−[ \t\u00a0]*)?R\$(?:[ \t\u00a0]*([-−])[ \t\u00a0]*|\s*)(\d+(?:\.\d{3})*(?:,\d{2})?)(?!\d)/g);
  const amounts = [...new Set([...amountMatches].map(([, before, after, value]) => `${before || after ? "-" : ""}R$ ${value}`))];
  const primaryAmount = primaryAmountFrom(text, amounts);
  const cpf = FORMATTED_CPF.test(text) || LABELED_CPF.test(text) || BARE_CPF_WITH_EXPLICIT_LABEL.test(text);
  const cnpj = FORMATTED_CNPJ.test(text) || LABELED_CNPJ.test(text);
  const barcode = text.match(/\b\d{5}\.\d{5}\s+\d{5}\.\d{6}\s+\d{5}\.\d{6}\s+\d\s+\d{14}\b|\b(?:\d{11}[- ]?\d\s+){3}\d{11}[- ]?\d\b|\b\d{47,48}\b/)?.[0]?.replace(/\s+/g, " ");
  const fields = [
    ["Emissor", issuer], ["Protocolo, auto ou referência", reference],
    ["Valor principal", primaryAmount && amounts.length > 1 ? primaryAmount : ""],
    ["Valores no texto", amounts.join(" · ")],
    ["Linha digitável", barcode], ["CPF", cpf ? "***.***.***-**" : ""], ["CNPJ", cnpj ? "**.***.***/****-**" : ""],
  ].filter(([, value]) => value);
  const terms = glossary.filter(([term]) => {
    if (MEDICAL_ONLY_TERMS.has(term) && !isMedical) return false;
    const normalized = normalize(term);
    const expression = normalized === "valor de referencia"
      ? (isMedical ? "referencias?|valores? de referencia" : "valores? de referencia")
      : normalized === "alterado"
        ? "alterad[oa]s?"
        : normalized;
    return new RegExp(`\\b(?:${expression})\\b`).test(plain);
  });
  const dueDates = explicit.filter((date) => date.isDueDate);
  const isOverdue = dueDates.length > 0 && dueDates[0].days < 0;
  const { alerts, steps } = contextualGuidance(doc, plain, isOverdue);
  const lateFeePercent = (doc.name === "Boleto ou cobrança" || doc.name === "Conta de consumo") ? lateFeePercentFrom(plain) : null;
  const hasSuspiciousCharges = (doc.name === "Boleto ou cobrança" || doc.name === "Conta de consumo")
    && /\b(sva|servicos? digitais?|servicos? de terceiros|seguro|assistencia residencial|protecao digital|clube|cobranca avulsa|multa de fidelidade|nao contratad[oa])\b/.test(plain);
  const hasPressureWarning = /\b(negativacao|spc|serasa|protesto|suspensao do fornecimento|aviso de corte|corte de energia|corte de agua)\b/.test(plain);
  return {
    doc: { ...doc, steps },
    alerts,
    fields,
    terms,
    deadline,
    otherDeadlines,
    earlierDeadlines,
    medicalInstructions,
    candidate,
    ambiguousDeadlines,
    ...relative,
    issuer,
    reference,
    amounts,
    primaryAmount,
    flags: { lateFeePercent, hasSuspiciousCharges, hasPressureWarning, isOverdue },
  };
}

export function maskTaxIds(text, { preserveBarePhone = false, compact = false } = {}) {
  const placeholder = compact ? "[oculto]" : HIDDEN_TAX_ID;
  const masked = text
    .replaceAll(new RegExp(LABELED_CNPJ, "gi"), `$1${placeholder}`)
    .replaceAll(new RegExp(FORMATTED_CNPJ, "g"), placeholder)
    .replace(/(?<!\d)\d{14}(?!\d)/g, placeholder)
    .replaceAll(new RegExp(LABELED_CPF, "gi"), `$1${placeholder}`)
    .replaceAll(new RegExp(BARE_CPF_WITH_EXPLICIT_LABEL, "gi"), `$1${placeholder}`)
    .replaceAll(new RegExp(FORMATTED_CPF, "g"), placeholder);
  return preserveBarePhone ? masked : masked.replace(/(?<!\d)\d{11}(?!\d)/g, placeholder);
}

export function formatDeadline({ purpose, label }) {
  return purpose ? `${purpose} ${label}` : label;
}

const isReturnAppointment = ({ purpose }) => purpose === "Retorno em";

export function isOverdueDeadline(date) {
  return date.days < 0 && !isReturnAppointment(date);
}

export function formalLetter(result, name, details) {
  const { doc, issuer, reference, primaryAmount, deadline, otherDeadlines, relativeDeadlines } = result;
  const isMedical = Boolean(doc.medicalSubject);
  const subject = isMedical ? "Pedido formal de correção" : "Carta de contestação ou recurso";
  const dates = deadline ? [deadline, ...otherDeadlines].map((date) => {
    if (date.purpose) return formatDeadline(date);
    const label = date.isDueDate ? "Vencimento"
      : date.kind === "payment" ? "Prazo para pagamento"
        : date.kind === "contest" ? "Prazo para contestar ou recorrer"
          : "Prazo indicado";
    return `${label}: ${date.label}`;
  }).join("; ") : "";
  const context = [
    `Documento: ${doc.name}.`,
    !isMedical && reference ? `Referência: ${reference}` : "",
    !isMedical && primaryAmount ? `Valor informado: ${primaryAmount}` : "",
    dates ? `Prazo(s) indicado(s) no documento: ${dates}` : "",
    relativeDeadlines.length ? `Prazos relativos a confirmar: ${relativeDeadlines.join("; ")}` : "",
  ].filter(Boolean);
  const sender = name.trim() || "[seu nome completo]";
  return maskTaxIds([
    `${isMedical ? "À unidade de saúde responsável" : `A: ${issuer || "[órgão ou empresa responsável]"}`}\nAssunto: ${subject}`,
    `Eu, ${maskTaxIds(sender)}, apresento este pedido de revisão do documento identificado abaixo.\n${context.join("\n")}`,
    `Fundamentos do pedido\n${details.trim() || "[Descreva o que está incorreto, quando aconteceu e por que o documento deve ser revisto. Cite os comprovantes disponíveis.]"}`,
    `Pedidos\n1. ${isMedical ? "Conferir a informação apontada e informar o procedimento para corrigi-la por um canal seguro." : "Revisar os fatos e documentos apresentados e corrigir ou cancelar o item contestado, se o pedido for acolhido."}\n2. Informar o número do protocolo e enviar a decisão fundamentada por um canal oficial.`,
    "Anexos: [liste os comprovantes, se houver]\n[Local e data]\nAtenciosamente,\n" + maskTaxIds(sender),
  ].join("\n\n"), { preserveBarePhone: true });
}

export function whatsappMessages(result, name, details) {
  const { doc, issuer, reference, primaryAmount, deadline, otherDeadlines, relativeDeadlines, medicalInstructions, flags = {} } = result;
  const isMedical = Boolean(doc.medicalSubject);
  const isTraffic = doc.name === "Multa de trânsito";
  const isUtility = doc.name === "Conta de consumo";
  const isBoleto = doc.name === "Boleto ou cobrança";
  const opening = name.trim() ? `Olá, meu nome é ${maskTaxIds(name.trim())}.` : "Olá!";
  const dates = deadline && isMedical ? [deadline, ...otherDeadlines] : [];
  const docLabel = isMedical
    ? doc.medicalSubject
    : isTraffic
      ? "uma notificação de trânsito"
      : isUtility
        ? "uma fatura"
        : isBoleto
          ? "um boleto/cobrança"
          : "um documento que recebi";
  const dateLabel = deadline
    ? `${deadline.isDueDate ? "Vencimento" : "Prazo indicado"}: ${deadline.label}.`
    : "";
  const subject = maskTaxIds([
    `Escrevo sobre ${docLabel}.`,
    !isMedical && issuer ? `Emissor: ${issuer}.` : "",
    !isMedical && reference ? `Referência: ${reference.replace(/\p{P}+$/u, "")}.` : "",
    !isMedical && primaryAmount ? `Valor informado: ${primaryAmount}.` : "",
    !isMedical ? dateLabel : "",
    ...dates.map((date) => {
      const instruction = date.purpose ? formatDeadline(date) : `Data indicada no documento: ${date.label}`;
      return `${instruction}.${isMedical && isOverdueDeadline(date) ? " Prazo vencido." : ""}`;
    }),
    ...(isMedical ? relativeDeadlines : []).map((label) => `Orientação de prazo: ${label}.`),
  ].filter(Boolean).join(" "));
  const extra = maskTaxIds(details.trim(), { preserveBarePhone: true });

  let contest;
  if (isMedical) {
    contest = "Gostaria de pedir a revisão de uma informação do documento. Podem indicar um canal seguro e explicar como solicitar a correção?";
  } else if (isTraffic) {
    contest = "Gostaria de contestar esta autuação/penalidade. Podem confirmar o canal oficial para protocolo de defesa prévia ou recurso à JARI, a lista de documentos exigidos e o prazo limite? Peço também o número do protocolo deste atendimento.";
  } else if (isUtility) {
    const parts = ["Gostaria de contestar esta fatura e solicitar a revisão detalhada dos itens cobrados."];
    if (flags.hasSuspiciousCharges) {
      parts.push("Peço o cancelamento imediato e o estorno de serviços extras ou de terceiros que não contratei, com emissão de fatura corrigida e novo vencimento.");
    } else {
      parts.push("Peço o detalhamento da cobrança e a emissão de fatura corrigida com novo vencimento, se houver erro.");
    }
    if (flags.hasPressureWarning) {
      parts.push("Solicito também que não haja suspensão do serviço ou negativação enquanto a contestação estiver em análise.");
    }
    parts.push("Por favor, informem o número do protocolo.");
    contest = parts.join(" ");
  } else if (isBoleto) {
    const parts = ["Gostaria de contestar esta cobrança e solicitar o detalhamento (memória de cálculo) do valor principal, multa e juros."];
    if (flags.lateFeePercent) {
      parts.push(`A multa informada (${flags.lateFeePercent}%) ultrapassa o limite de 2% do Código de Defesa do Consumidor; peço a revisão dos encargos e a emissão de 2ª via corrigida.`);
    } else if (flags.isOverdue) {
      parts.push("Como o boleto está vencido, peço a conferência dos encargos e a emissão de 2ª via atualizada pelo canal oficial.");
    }
    if (flags.hasPressureWarning) {
      parts.push("Solicito a suspensão de qualquer negativação ou protesto enquanto a revisão estiver em andamento.");
    }
    parts.push("Por favor, informem o número do protocolo.");
    contest = parts.join(" ");
  } else {
    contest = "Gostaria de registrar minha contestação. Podem informar o motivo e o detalhamento, o canal oficial para revisão e o prazo para enviar os comprovantes? Peço também o número do protocolo.";
  }
  const returnQuestion = medicalInstructions.length
    ? "Podem confirmar a orientação sobre quando devo marcar o retorno?"
    : deadline || relativeDeadlines.length || doc.name === "Pedido de retorno"
      ? "Podem confirmar o prazo e como agendar o retorno?"
      : "Podem confirmar como posso conversar com a equipe sobre o resultado e se preciso agendar um retorno?";
  const reply = isMedical
    ? `${returnQuestion} Se for necessário compartilhar o documento, por favor indiquem um canal seguro.`
    : isTraffic
      ? "Podem confirmar qual é o canal oficial para consultar os detalhes desta notificação, verificar descontos ou indicar condutor e qual é o prazo exato?"
      : isUtility || isBoleto
        ? "Podem confirmar os detalhes desta cobrança, enviar a 2ª via oficial atualizada (se aplicável) e informar o número do protocolo de atendimento?"
        : "Podem confirmar o que preciso fazer, por qual canal e em que prazo? Se for necessário enviar documentos, por favor me digam quais.";
  return [contest, reply].map((message) => [opening, subject, extra, message, "Agradeço pela ajuda."].filter(Boolean).join("\n\n"));
}
