import { analyze, exampleText, maskTaxIds, whatsappMessages } from "./analysis.js";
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
  translate.disabled = value || !documentText.value.trim();
}

function documentChanged() {
  translate.disabled = busy || !documentText.value.trim();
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

function updateMessage({ text, link, status, copy }) {
  const value = maskTaxIds(text.value.trim(), { preserveBarePhone: true });
  if (value) link.href = `https://wa.me/?text=${encodeURIComponent(value)}`;
  else link.removeAttribute("href");
  copy.disabled = !value;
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
  if (!documentText.value.trim() || busy) return;
  result = analyze(documentText.value);
  const { doc, deadline, earlierDeadlines, ambiguousDeadlines, relativeDeadlines, relativeAnchors, fields, terms } = result;
  byId("doc-type").textContent = doc.name;
  byId("summary").textContent = doc.summary;
  renderList("steps", doc.steps);
  byId("deadline-date").textContent = deadline?.label ?? "Sem data-limite confirmada";
  byId("deadline-note").textContent = deadline
    ? `${remaining(deadline.days)} Confirme o prazo no documento original.`
    : relativeDeadlines.length
      ? "Encontrei trechos com prazos relativos. Confira no original a partir de quando contar e qual regra se aplica."
      : "Não encontrei uma data-limite clara. Confira o original ou fale com quem o enviou.";
  renderList("other-deadlines", earlierDeadlines.map(({ label, days }) => `Prazo anterior: ${label}. ${remaining(days)}`));
  renderList("ambiguous-deadlines", ambiguousDeadlines.length
    ? [`Datas a confirmar: ${ambiguousDeadlines.join(" ou ")}. Confira no original qual delas é o prazo.`]
    : []);
  renderList("relative-deadlines", [
    ...relativeDeadlines.map((excerpt) => `Trecho: ${excerpt}`),
    ...relativeAnchors.map((date) => `Possível início da contagem: ${date}. Confira no original quando a contagem começa.`),
  ]);
  renderDefinitions("fields", fields);
  renderDefinitions("terms", terms);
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
takePhoto.addEventListener("click", () => byId("camera").click());
choosePhoto.addEventListener("click", () => byId("file").click());
byId("camera").addEventListener("change", photoChanged);
byId("file").addEventListener("change", photoChanged);
name.addEventListener("input", generateMessages);
details.addEventListener("input", generateMessages);

for (const message of messages) {
  message.text.addEventListener("input", () => updateMessage(message));
  message.copy.addEventListener("click", async () => {
    message.text.value = maskTaxIds(message.text.value, { preserveBarePhone: true });
    try {
      await navigator.clipboard.writeText(message.text.value);
      message.status.textContent = "Mensagem copiada!";
    } catch {
      message.text.focus();
      message.text.select();
      message.status.textContent = "Texto selecionado. Use a opção de copiar do seu aparelho.";
    }
  });
}
