import { analyze, exampleText, formatDeadline, isOverdueDeadline, maskTaxIds, whatsappMessages } from "./analysis.js";
import { processPhoto } from "./photo.js";
import "./style.css";

const byId = (id) => document.getElementById(id);
const documentText = byId("document-text");
const translate = byId("translate");
const example = byId("example");
const results = byId("results");
const photoStatus = byId("photo-status");
const ocrProgress = byId("ocr-progress");
const name = byId("name");
const details = byId("details");
const takePhoto = byId("take-photo");
const choosePhoto = byId("choose-photo");
const inputHint = byId("input-hint");
const messages = ["contest", "reply"].map((kind) => ({
  text: byId(`${kind}-text`),
  link: byId(`${kind}-link`),
  copy: byId(`${kind}-copy`),
  status: byId(`${kind}-status`),
}));
let busy = false;
let result;

function setBusy(value) {
  busy = value;
  for (const control of [takePhoto, choosePhoto, example, documentText]) control.disabled = value;
  translate.disabled = value;
}

function documentChanged() {
  inputHint.textContent = "";
  if (result) {
    results.hidden = true;
    result = undefined;
    name.value = "";
    details.value = "";
  }
}

function element(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function renderList(id, values) {
  const list = byId(id);
  list.replaceChildren(...values.map((value) => element("li", value)));
  list.hidden = !values.length;
}

function renderDefinitions(id, entries) {
  byId(`${id}-card`).hidden = !entries.length;
  byId(id).replaceChildren(...entries.map(([key, value]) => {
    const pair = document.createElement("div");
    pair.append(element("dt", key), element("dd", value));
    return pair;
  }));
}

function remaining(days) {
  if (days < 0) return `A data passou há ${-days} ${days === -1 ? "dia" : "dias"}.`;
  if (days === 0) return "Essa data é hoje.";
  return `Falta${days === 1 ? " 1 dia" : `m ${days} dias`} corrido${days === 1 ? "" : "s"}.`;
}

function resetCopyButton(message) {
  if (message.copyTimer) clearTimeout(message.copyTimer);
  message.copyTimer = undefined;
  message.copy.textContent = "Copiar";
  message.copy.classList.remove("copied");
}

function updateMessage(message) {
  const { text, link, status, copy } = message;
  const value = maskTaxIds(text.value.trim(), { preserveBarePhone: true });
  if (value) link.href = `https://wa.me/?text=${encodeURIComponent(value)}`;
  else link.removeAttribute("href");
  copy.disabled = !value;
  resetCopyButton(message);
  status.textContent = "";
}

function generateMessages() {
  if (!result) return;
  whatsappMessages(result, name.value, details.value).forEach((value, index) => {
    messages[index].text.value = value;
    updateMessage(messages[index]);
  });
}

function translateDocument() {
  if (busy) return;
  if (!documentText.value.trim()) {
    inputHint.textContent = "Primeiro tire ou escolha uma foto, ou cole o texto do documento no campo acima.";
    documentText.focus();
    return;
  }
  result = analyze(documentText.value);
  const { doc, alerts, deadline, candidate, otherDeadlines, relativeDeadlines, relativeAnchors, ambiguousDeadlines, medicalInstructions, fields, terms } = result;
  const isMedical = Boolean(doc.medicalSubject);
  const firstRelative = isMedical ? relativeDeadlines[0] : undefined;
  const overdue = (date) => isMedical && isOverdueDeadline(date) ? "Prazo vencido. " : "";
  byId("doc-type").textContent = doc.name;
  const hasOverdueDeadline = isMedical && deadline && [deadline, ...otherDeadlines].some(isOverdueDeadline);
  byId("summary").textContent = hasOverdueDeadline ? `${doc.summary} Atenção: há um prazo vencido no documento.` : doc.summary;
  byId("alerts-card").hidden = !alerts.length;
  renderList("alerts", alerts);
  renderList("steps", medicalInstructions.length
    ? [...medicalInstructions.map((instruction) => `O documento diz: “${instruction}”`), "Se tiver dúvida, confirme a orientação pelo canal oficial da unidade de saúde."]
    : doc.steps);
  const hasAmbiguous = ambiguousDeadlines.length > 0;
  const hasRelative = relativeDeadlines.length > 0;
  byId("deadline-card").classList.toggle("overdue", Boolean(deadline && (isMedical ? isOverdueDeadline(deadline) : deadline.days < 0)));
  byId("deadline-card").classList.toggle("neutral", !deadline && !firstRelative);
  byId("deadline-title").textContent = isMedical && (deadline || firstRelative)
    ? "Prazo ou retorno indicado"
    : deadline
      ? "Prazo que você não pode perder"
      : hasAmbiguous ? "Datas a confirmar" : hasRelative ? "Prazos relativos no documento" : candidate ? "Data citada no documento" : "Nenhum prazo encontrado";
  byId("deadline-date").textContent = deadline ? formatDeadline(deadline) : firstRelative ?? (isMedical && !hasAmbiguous ? candidate?.label : undefined) ?? "";
  byId("deadline-date").hidden = !deadline && !firstRelative && !(isMedical && candidate && !hasAmbiguous);
  byId("deadline-note").textContent = deadline
    ? `${overdue(deadline)}${remaining(deadline.days)} Confirme ${isMedical ? "a data" : "o prazo"} no documento original.`
    : firstRelative
      ? "Esse prazo está escrito como intervalo. Confirme a data com a equipe de saúde."
      : hasRelative
        ? "Confira no original a partir de quando contar e qual regra se aplica."
        : hasAmbiguous ? "Não consegui confirmar uma data-limite."
          : candidate ? `${candidate.label} aparece no texto, mas não foi identificada como prazo.`
            : "Não encontrei uma data-limite no texto. Confira o original ou pergunte a quem enviou.";
  renderList("other-deadlines", [
    ...otherDeadlines.map((date) => {
      const prefix = date.purpose ? "" : isMedical ? "Outra data indicada" : date.days < 0 ? "Prazo anterior" : "Outro prazo";
      return `${prefix ? `${prefix}: ` : ""}${formatDeadline(date)}. ${overdue(date)}${remaining(date.days)}`;
    }),
    ...(isMedical ? relativeDeadlines.slice(deadline ? 0 : 1) : []),
  ]);
  renderList("ambiguous-deadlines", hasAmbiguous
    ? [`Datas a confirmar: ${ambiguousDeadlines.join(" ou ")}. Confira no original qual delas é o prazo.`]
    : []);
  renderList("relative-deadlines", [
    ...(isMedical ? [] : relativeDeadlines).map((excerpt) => `Trecho: ${excerpt}`),
    ...relativeAnchors.map((date) => `Possível início da contagem: ${date}. Confira no original quando a contagem começa.`),
  ]);
  renderDefinitions("fields", fields);
  renderDefinitions("terms", terms);
  byId("message-help").textContent = isMedical
    ? "Revise a mensagem e use o contato oficial da unidade de saúde. Peça um canal seguro antes de enviar o laudo."
    : "Personalize e revise antes de enviar ao contato oficial. Isso não substitui um recurso formal.";
  byId("contest-label").textContent = isMedical ? "Pedido de correção" : "Para contestar";
  byId("contest-hint").textContent = isMedical
    ? "Use se precisar pedir a correção de uma informação do documento."
    : "Use se você discorda do documento ou acha que há um erro.";
  details.placeholder = isMedical ? "Ex.: Gostaria de confirmar o horário" : "Ex.: Não reconheço este valor";
  generateMessages();
  results.hidden = false;
  results.scrollIntoView({ block: "start" });
  byId("results-title").focus({ preventScroll: true });
}

function showPhotoFeedback(message, { error = false, progress } = {}) {
  if (photoStatus.textContent !== message) photoStatus.textContent = message;
  photoStatus.classList.toggle("status-error", error);
  if (progress == null) ocrProgress.removeAttribute("value");
  else ocrProgress.value = progress;
  ocrProgress.hidden = progress === undefined;
}

const photoView = {
  async readPhoto(file, progress) {
    const { readPhoto } = await import("./ocr.js");
    return readPhoto(file, progress);
  },
  setBusy,
  showFeedback: showPhotoFeedback,
  getText: () => documentText.value,
  setText(text) {
    documentText.value = text;
    documentChanged();
  },
};

async function photoChanged(event) {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file || busy) return;
  if (await processPhoto(file, photoView)) {
    documentText.scrollIntoView({ block: "nearest" });
    documentText.focus({ preventScroll: true });
  }
}

documentText.addEventListener("input", documentChanged);
translate.addEventListener("click", translateDocument);
example.addEventListener("click", () => {
  showPhotoFeedback("");
  documentText.value = exampleText();
  documentChanged();
  translateDocument();
});
byId("restart").addEventListener("click", () => {
  photoStatus.textContent = "";
  documentText.value = "";
  documentChanged();
  byId("input-title").scrollIntoView({ block: "start" });
  documentText.focus({ preventScroll: true });
});
takePhoto.addEventListener("click", () => byId("camera").click());
choosePhoto.addEventListener("click", () => byId("file").click());
byId("camera").addEventListener("change", photoChanged);
byId("file").addEventListener("change", photoChanged);
name.addEventListener("input", generateMessages);
details.addEventListener("input", generateMessages);

async function copyText(message) {
  const value = message.text.value;
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      // Fall through to legacy copy fallback.
    }
  }
  message.text.focus();
  message.text.select();
  try {
    return document.execCommand("copy");
  } catch {
    return false;
  }
}

for (const message of messages) {
  message.text.addEventListener("input", () => updateMessage(message));
  message.copy.addEventListener("click", async () => {
    message.text.value = maskTaxIds(message.text.value, { preserveBarePhone: true });
    const copied = await copyText(message);
    if (copied) {
      resetCopyButton(message);
      message.copy.textContent = "Copiado!";
      message.copy.classList.add("copied");
      message.status.textContent = "Mensagem copiada! Cole no WhatsApp oficial.";
      message.copyTimer = setTimeout(() => resetCopyButton(message), 2500);
    } else {
      message.status.textContent = "Texto selecionado. Use a opção de copiar do seu aparelho.";
    }
  });
}
