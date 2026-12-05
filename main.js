import { analyze, exampleText, maskTaxIds, whatsappMessages } from "./analysis.js";
import "./style.css";

const byId = (id) => document.getElementById(id);
const documentText = byId("document-text");
const translate = byId("translate");
const example = byId("example");
const results = byId("results");
const photoStatus = byId("photo-status");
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
  if (busy) return;
  if (!documentText.value.trim()) {
    inputHint.textContent = "Primeiro tire ou escolha uma foto, ou cole o texto do documento no campo acima.";
    documentText.focus();
    return;
  }
  result = analyze(documentText.value);
  const { doc, deadline, candidate, earlierDeadlines, fields, terms } = result;
  byId("doc-type").textContent = doc.name;
  byId("summary").textContent = doc.summary;
  renderList("steps", doc.steps);
  byId("deadline-card").classList.toggle("neutral", !deadline);
  byId("deadline-title").textContent = deadline
    ? "Prazo que você não pode perder"
    : candidate ? "Data citada no documento" : "Nenhum prazo encontrado";
  byId("deadline-date").textContent = (deadline ?? candidate)?.label ?? "";
  byId("deadline-date").hidden = !deadline && !candidate;
  byId("deadline-note").textContent = deadline
    ? `${remaining(deadline.days)} Confirme o prazo no documento original.`
    : candidate
      ? `Não reconheci esta data como prazo. ${remaining(candidate.days)} Confira no original se ela é uma data-limite.`
      : "Não encontrei uma data-limite no texto. Confira o original ou pergunte a quem enviou.";
  renderList("other-deadlines", earlierDeadlines.map(({ label, days }) => `Prazo anterior: ${label}. ${remaining(days)}`));
  renderDefinitions("fields", fields);
  renderDefinitions("terms", terms);
  generateMessages();
  results.hidden = false;
  results.scrollIntoView({ block: "start" });
  byId("results-title").focus({ preventScroll: true });
}

async function photoChanged(event) {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file || busy) return;
  if (file.size > 25 * 1024 * 1024 || (file.type && !file.type.startsWith("image/"))) {
    photoStatus.textContent = "Escolha uma imagem de até 25 MB ou cole o texto ao lado.";
    return;
  }
  setBusy(true);
  photoStatus.textContent = "Preparando a leitura da foto…";
  try {
    const { readPhoto } = await import("./ocr.js");
    const text = await readPhoto(file, (fraction) => {
      photoStatus.textContent = `Lendo a foto… ${Math.round(fraction * 100)}%`;
    });
    if (!text) {
      photoStatus.textContent = "Não encontrei texto. Tente outra foto ou cole o texto manualmente.";
      return;
    }
    documentText.value = text;
    documentChanged();
    photoStatus.textContent = "Foto lida. Confira o texto e toque em Traduzir documento.";
    setBusy(false);
    documentText.focus({ preventScroll: true });
  } catch {
    photoStatus.textContent = "Não consegui ler a foto. Tente uma imagem JPG ou PNG ou cole o texto manualmente.";
  } finally {
    setBusy(false);
  }
}

documentText.addEventListener("input", documentChanged);
translate.addEventListener("click", translateDocument);
example.addEventListener("click", () => {
  photoStatus.textContent = "";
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
