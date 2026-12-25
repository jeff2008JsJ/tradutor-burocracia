import { exampleText, formalLetter, formatDeadline, isOverdueDeadline, maskTaxIds, whatsappMessages } from "./analysis.js";
import { createAnalytics } from "./analytics.js";
import { setupCookieConsent } from "./cookie-consent.js";
import {
  addHistoryEntry,
  clearHistory,
  deleteHistoryEntry,
  formatSavedAt,
  hydrateHistoryEntry,
  loadHistory,
  shouldAutoSaveHistory,
  updateHistoryEntry,
} from "./history.js";
import { monetization } from "./monetization.config.js";
import { canTranslate, checkAutoPix, createAutoPix, matchesUnlockCode, pendingPixKey, readPendingPix, receiptWhatsAppUrl, remainingTranslations, requestQuota, translationsUsed, unlockedKey, usageKey } from "./monetization.js";
import { isPdf, processPdf } from "./pdf.js";
import { processPhoto } from "./photo.js";
import { registerAppShell, setupInstall } from "./pwa-install.js";
import { buildCalendarIcs, buildWhatsAppShareUrl } from "./result-actions.js";
import { translateText } from "./translate.js";
import "./style.css";

const byId = (id) => document.getElementById(id);
const analytics = createAnalytics(window, import.meta.env.VITE_GA_MEASUREMENT_ID);
setupCookieConsent(window, analytics);
setupInstall(window, byId("install-action"), byId("install-app"), byId("install-instructions"));
if (import.meta.env.PROD) registerAppShell(import.meta.env.BASE_URL);

const documentText = byId("document-text");
const translate = byId("translate");
const example = byId("example");
const localOnly = byId("local-only");
const results = byId("results");
const saveCalendar = byId("save-calendar");
const shareWhatsApp = byId("share-whatsapp");
const photoStatus = byId("photo-status");
const ocrProgress = byId("ocr-progress");
const name = byId("name");
const details = byId("details");
const takePhoto = byId("take-photo");
const chooseFile = byId("choose-file");
const inputHint = byId("input-hint");
const messages = ["letter", "contest", "reply"].map((kind) => ({
  kind,
  text: byId(`${kind}-text`),
  link: byId(`${kind}-link`),
  copy: byId(`${kind}-copy`),
  status: byId(`${kind}-status`),
  copyLabel: kind === "letter" ? "Copiar carta" : "Copiar",
}));
const paywall = byId("paywall");
const historySection = byId("history-section");
const historyList = byId("history-list");
const historyEmpty = byId("history-empty");
const historyStatus = byId("history-status");
const clearHistoryBtn = byId("clear-history");
const clearHistoryConfirm = byId("clear-history-confirm");
const confirmClearHistory = byId("confirm-clear-history");
const cancelClearHistory = byId("cancel-clear-history");
const sessionStorageFallback = new Map();
let busy = false;
let result;
let currentSource = "local";
let currentLocalOnly = false;
let activeHistoryId = null;

function readAccess(key) {
  if (sessionStorageFallback.has(key)) return sessionStorageFallback.get(key);
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function saveAccess(key, value) {
  try {
    localStorage.setItem(key, value);
    sessionStorageFallback.delete(key);
  } catch {
    sessionStorageFallback.set(key, value);
  }
}

const isUnlocked = () => readAccess(unlockedKey) === "true";
const freeRemaining = () => remainingTranslations(readAccess(usageKey), monetization.freeTranslations);

function syncUsage(used) {
  saveAccess(usageKey, String(Math.max(translationsUsed(readAccess(usageKey)), used)));
  renderAccess();
}

function renderAccess() {
  const unlocked = isUnlocked();
  const remaining = freeRemaining();
  byId("translation-quota").textContent = unlocked
    ? "Acesso ilimitado ativo neste navegador."
    : remaining === 0
      ? "Você já usou as traduções gratuitas."
      : remaining === 1
        ? "Resta 1 tradução gratuita."
        : `Restam ${remaining} traduções gratuitas.`;
  byId("pack-preview").hidden = unlocked;
  byId("paid-pack").hidden = !unlocked;
  renderHistory();
}

function unlockAccess({ automatic = false } = {}) {
  saveAccess(unlockedKey, "true");
  clearPendingPix();
  if (paywall.open) paywall.close();
  renderAccess();
  if (automatic) byId("translation-quota").textContent = "Pagamento confirmado! Acesso ilimitado ativo neste navegador.";
  generateMessages();
  if (result && !activeHistoryId) saveCurrentToHistory();
  if (result && document.activeElement === document.body) byId("letter-text").focus();
}

function openPaywall() {
  if (paywall.open) return;
  paywall.showModal();
  if (!byId("pix-payment").hidden) analytics.track("pix_opened");
  if (pendingPix) {
    startPixPolling();
    void verifyPix();
  }
}

function setBusy(value) {
  busy = value;
  for (const control of [takePhoto, chooseFile, example, documentText, localOnly]) {
    if (control) control.disabled = value;
  }
  translate.disabled = value;
}

function documentChanged() {
  inputHint.textContent = "";
  if (result) {
    results.hidden = true;
    result = undefined;
    currentSource = "local";
    currentLocalOnly = false;
    activeHistoryId = null;
    saveCalendar.hidden = true;
    shareWhatsApp.removeAttribute("href");
    name.value = "";
    details.value = "";
    renderHistory();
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
  message.copy.textContent = message.copyLabel;
  message.copy.classList.remove("copied");
}

function updateMessage(message) {
  const { text, link, status, copy } = message;
  const value = maskTaxIds(text.value.trim(), { preserveBarePhone: true });
  if (link) {
    if (value) link.href = `https://wa.me/?text=${encodeURIComponent(value)}`;
    else link.removeAttribute("href");
  }
  copy.disabled = !value;
  resetCopyButton(message);
  status.textContent = "";
}

function currentMessages() {
  return {
    name: name.value,
    details: details.value,
    letter: messages[0].text.value,
    contest: messages[1].text.value,
    reply: messages[2].text.value,
  };
}

function persistActiveHistory(patch = currentMessages()) {
  if (!isUnlocked() || !activeHistoryId || !result) return;
  const { saved } = updateHistoryEntry(activeHistoryId, { messages: patch });
  if (!saved) historyStatus.textContent = "Não foi possível atualizar o histórico neste navegador.";
}

function saveCurrentToHistory() {
  if (!isUnlocked() || !result) return;
  if (!shouldAutoSaveHistory({ result, localOnly: currentLocalOnly })) {
    activeHistoryId = null;
    historyStatus.textContent = "Exames e traduções no modo só no navegador não são salvos no histórico por privacidade.";
    renderHistory();
    return;
  }
  const { entry, saved } = addHistoryEntry({
    result,
    source: currentSource,
    localOnly: currentLocalOnly,
    messages: currentMessages(),
  });
  activeHistoryId = entry?.id ?? null;
  historyStatus.textContent = saved ? "" : "Não foi possível salvar no histórico deste navegador.";
  renderHistory();
}

function generateMessages() {
  if (!result || !isUnlocked()) return;
  const texts = [formalLetter(result, name.value, details.value), ...whatsappMessages(result, name.value, details.value)];
  texts.forEach((value, index) => {
    messages[index].text.value = value;
    updateMessage(messages[index]);
  });
  persistActiveHistory();
}

function renderResult({ nextResult, source, useLocalOnly, savedMessages } = {}) {
  result = nextResult;
  currentSource = source;
  currentLocalOnly = Boolean(useLocalOnly);
  const { doc, alerts, deadline, candidate, otherDeadlines, relativeDeadlines, relativeAnchors, ambiguousDeadlines, medicalInstructions, fields, terms } = result;
  const isMedical = Boolean(doc.medicalSubject);
  const firstRelative = isMedical ? relativeDeadlines[0] : undefined;
  const overdue = (date) => isMedical && isOverdueDeadline(date) ? "Prazo vencido. " : "";
  byId("doc-type").textContent = doc.name;
  byId("analysis-source").textContent = source === "gemini"
    ? "Explicado por IA (Gemini) · Dados e prazos identificados por regras locais"
    : currentLocalOnly
      ? "Regras locais (sem envio para IA)"
      : "Regras locais";
  const hasOverdueDeadline = isMedical && deadline && [deadline, ...otherDeadlines].some(isOverdueDeadline);
  byId("summary").textContent = hasOverdueDeadline ? `${doc.summary} Atenção: há um prazo vencido no documento.` : doc.summary;
  shareWhatsApp.href = buildWhatsAppShareUrl(result);
  saveCalendar.hidden = !buildCalendarIcs(result);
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
  byId("letter-label").textContent = isMedical ? "Pedido formal de correção" : "Carta formal de contestação ou recurso";
  byId("contest-hint").textContent = isMedical
    ? "Use se precisar pedir a correção de uma informação do documento."
    : "Use se você discorda do documento ou acha que há um erro.";
  details.placeholder = isMedical ? "Ex.: Gostaria de confirmar o horário" : "Ex.: Não reconheço este valor";
  if (savedMessages && isUnlocked()) {
    name.value = savedMessages.name ?? "";
    details.value = savedMessages.details ?? "";
    const fallbackTexts = [formalLetter(result, name.value, details.value), ...whatsappMessages(result, name.value, details.value)];
    const restoredTexts = [savedMessages.letter, savedMessages.contest, savedMessages.reply];
    messages.forEach((message, index) => {
      message.text.value = restoredTexts[index] || fallbackTexts[index];
      updateMessage(message);
    });
  } else {
    generateMessages();
  }
  results.hidden = false;
  results.scrollIntoView({ block: "start" });
  byId("results-title").focus({ preventScroll: true });
}

function renderHistory() {
  if (!isUnlocked()) {
    historySection.hidden = true;
    clearHistoryConfirm.hidden = true;
    return;
  }
  historySection.hidden = false;
  const entries = loadHistory();
  historyEmpty.hidden = entries.length > 0;
  historyList.hidden = entries.length === 0;
  if (!entries.length) {
    clearHistoryBtn.hidden = true;
    clearHistoryConfirm.hidden = true;
  } else {
    clearHistoryBtn.hidden = !clearHistoryConfirm.hidden;
  }
  historyList.replaceChildren(...entries.map((entry) => {
    const item = document.createElement("li");
    item.className = "history-item";
    item.classList.toggle("active", entry.id === activeHistoryId);

    const body = document.createElement("div");
    body.className = "history-body";

    const meta = document.createElement("div");
    meta.className = "history-meta";
    const type = element("span", entry.docType);
    type.className = "type";
    meta.append(type);

    const savedLabel = formatSavedAt(entry.savedAt);
    if (savedLabel) {
      const time = element("time", savedLabel);
      time.className = "history-date";
      time.dateTime = entry.savedAt;
      meta.append(time);
    }

    const extraParts = [
      entry.issuer,
      entry.deadlineLabel ? `Prazo: ${entry.deadlineLabel}` : "",
      entry.messages?.letter ? "Carta salva" : "",
    ].filter(Boolean);
    if (extraParts.length) {
      const extra = element("span", extraParts.join(" · "));
      extra.className = "history-extra";
      meta.append(extra);
    }

    const summary = element("p", entry.summary);
    summary.className = "history-summary";
    body.append(meta, summary);

    const actions = document.createElement("div");
    actions.className = "history-actions";

    const reopenBtn = element("button", "Reabrir");
    reopenBtn.type = "button";
    reopenBtn.className = "button secondary";
    reopenBtn.setAttribute("aria-label", `Reabrir ${entry.docType}`);
    reopenBtn.addEventListener("click", () => {
      if (busy) return;
      const hydrated = hydrateHistoryEntry(entry);
      activeHistoryId = hydrated.id;
      clearHistoryConfirm.hidden = true;
      renderResult({
        nextResult: hydrated.result,
        source: hydrated.source,
        useLocalOnly: hydrated.localOnly,
        savedMessages: hydrated.messages,
      });
      historyStatus.textContent = "Documento reaberto do histórico.";
      renderHistory();
    });

    const deleteBtn = element("button", "Apagar");
    deleteBtn.type = "button";
    deleteBtn.className = "button secondary danger";
    deleteBtn.setAttribute("aria-label", `Apagar ${entry.docType} do histórico`);
    deleteBtn.addEventListener("click", () => {
      if (busy) return;
      deleteHistoryEntry(entry.id);
      if (activeHistoryId === entry.id) activeHistoryId = null;
      clearHistoryConfirm.hidden = true;
      historyStatus.textContent = "Item removido do histórico.";
      renderHistory();
    });

    actions.append(reopenBtn, deleteBtn);
    item.append(body, actions);
    return item;
  }));
}

async function translateDocument({ isExample = false } = {}) {
  if (busy) return;
  if (!documentText.value.trim()) {
    inputHint.textContent = "Primeiro tire uma foto, escolha uma foto ou PDF, ou cole o texto do documento no campo acima.";
    documentText.focus();
    return;
  }
  const unlocked = isUnlocked();
  const creditsRemaining = freeRemaining();
  if (!canTranslate({ remaining: creditsRemaining, unlocked, example: isExample })) {
    openPaywall();
    return;
  }
  const useLocalOnly = Boolean(localOnly?.checked);
  const needsQuota = !unlocked && !isExample;
  setBusy(true);
  let source;
  let nextResult;
  let quotaError = "";
  let quota;
  try {
    if (needsQuota) {
      quota = await requestQuota("POST");
      if (quota?.unavailable) {
        quotaError = "Não foi possível verificar as traduções gratuitas. Tente novamente.";
        return;
      }
      if (quota?.allowed === false) {
        syncUsage(monetization.freeTranslations);
        openPaywall();
        return;
      }
      if (quota?.allowed) syncUsage(quota.used);
    }
    inputHint.textContent = "Traduzindo o documento…";
    ({ source, result: nextResult } = await translateText(documentText.value, undefined, { localOnly: useLocalOnly }));
  } finally {
    setBusy(false);
    inputHint.textContent = quotaError;
  }
  activeHistoryId = null;
  renderResult({ nextResult, source, useLocalOnly });
  if (needsQuota && !quota) saveAccess(usageKey, String(translationsUsed(readAccess(usageKey)) + 1));
  if (unlocked) saveCurrentToHistory();
  renderAccess();
  analytics.track("translation_completed");
}

function showFileFeedback(message, { error = false, progress } = {}) {
  if (photoStatus.textContent !== message) photoStatus.textContent = message;
  photoStatus.classList.toggle("status-error", error);
  if (progress == null) ocrProgress.removeAttribute("value");
  else ocrProgress.value = progress;
  ocrProgress.hidden = progress === undefined;
}

const fileView = {
  setBusy,
  showFeedback: showFileFeedback,
  getText: () => documentText.value,
  setText(text) {
    documentText.value = text;
    documentChanged();
  },
};

const photoView = {
  ...fileView,
  async readPhoto(file, progress) {
    const { readPhoto } = await import("./ocr.js");
    return readPhoto(file, progress);
  },
};

const pdfView = {
  ...fileView,
  async readPdf(file, progress) {
    const { readPdf } = await import("./pdf-reader.js");
    return readPdf(file, progress);
  },
};

async function fileChanged(event) {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file || busy) return;
  const loaded = isPdf(file) ? await processPdf(file, pdfView) : await processPhoto(file, photoView);
  if (loaded) {
    documentText.scrollIntoView({ block: "nearest" });
    documentText.focus({ preventScroll: true });
  }
}

documentText.addEventListener("input", documentChanged);
translate.addEventListener("click", () => translateDocument());
example.addEventListener("click", () => {
  showFileFeedback("");
  documentText.value = exampleText();
  documentChanged();
  translateDocument({ isExample: true });
});
byId("restart").addEventListener("click", () => {
  if (busy) return;
  showFileFeedback("");
  documentText.value = "";
  documentChanged();
  byId("input-title").scrollIntoView({ block: "start" });
  documentText.focus({ preventScroll: true });
});
takePhoto.addEventListener("click", () => byId("camera").click());
chooseFile.addEventListener("click", () => byId("file").click());
byId("camera").addEventListener("change", fileChanged);
byId("file").addEventListener("change", fileChanged);
name.addEventListener("input", generateMessages);
details.addEventListener("input", generateMessages);
shareWhatsApp.addEventListener("click", () => {
  if (shareWhatsApp.hasAttribute("href")) analytics.track("whatsapp_click");
});
saveCalendar.addEventListener("click", () => {
  const ics = buildCalendarIcs(result);
  if (!ics) return;
  const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "descomplica-prazo.ics";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

async function copyText(field) {
  const value = field.value;
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      // Fall through to legacy copy fallback.
    }
  }
  field.focus();
  field.select();
  try {
    return document.execCommand("copy");
  } catch {
    return false;
  }
}

for (const message of messages) {
  message.link?.addEventListener("click", () => {
    if (message.link.hasAttribute("href")) analytics.track("whatsapp_click");
  });
  message.text.addEventListener("input", () => {
    updateMessage(message);
    persistActiveHistory({ [message.kind]: message.text.value });
  });
  message.copy.addEventListener("click", async () => {
    message.text.value = maskTaxIds(message.text.value, { preserveBarePhone: true });
    const copied = await copyText(message.text);
    if (copied) {
      resetCopyButton(message);
      message.copy.textContent = "Copiado!";
      message.copy.classList.add("copied");
      message.status.textContent = message.link ? "Mensagem copiada! Cole no WhatsApp oficial." : "Carta copiada!";
      message.copyTimer = setTimeout(() => resetCopyButton(message), 2500);
    } else {
      message.status.textContent = "Texto selecionado. Use a opção de copiar do seu aparelho.";
    }
  });
}

const { priceLabel, checkoutUrl, pixKey, pixName, contactWhatsApp, unlockCodeHashes } = monetization;
const checkout = byId("checkout");
const pix = byId("pix-key");
const contact = byId("payment-contact");
const autoPixGenerate = byId("auto-pix-generate");
const autoPixPrice = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(monetization.priceAmount);
autoPixGenerate.textContent = `Gerar Pix automático (${autoPixPrice})`;
const autoPixDetails = byId("auto-pix-details");
const autoPixQr = byId("auto-pix-qr");
const autoPixCode = byId("auto-pix-code");
const autoPixCheck = byId("auto-pix-check");
const autoPixStatus = byId("auto-pix-status");
const pixFallback = "Use o Pix manual abaixo e envie o comprovante para receber seu código de acesso.";
const terminalPixStatuses = new Set(["rejected", "cancelled", "expired"]);
let pendingPix;
let pixInterval;
let pixExpiryTimer;

function stopPixPolling() {
  clearInterval(pixInterval);
}

function clearStoredPix() {
  try {
    localStorage.removeItem(pendingPixKey);
    sessionStorageFallback.delete(pendingPixKey);
  } catch {
    sessionStorageFallback.set(pendingPixKey, null);
  }
}

function clearPendingPix() {
  stopPixPolling();
  clearTimeout(pixExpiryTimer);
  clearStoredPix();
  pendingPix = undefined;
}

function showPendingPix(payment) {
  pendingPix = payment;
  autoPixGenerate.disabled = true;
  autoPixQr.hidden = !payment.qrCodeBase64;
  if (payment.qrCodeBase64) autoPixQr.src = `data:image/png;base64,${payment.qrCodeBase64}`;
  else autoPixQr.removeAttribute("src");
  autoPixCode.value = payment.qrCode;
  autoPixDetails.hidden = false;
  autoPixStatus.textContent = payment.waitingMessage;
  pixExpiryTimer = setTimeout(() => {
    stopPixPolling();
    clearStoredPix();
    autoPixStatus.textContent = "A verificação automática terminou. Se já pagou, clique em “Já paguei, verificar agora”.";
  }, Math.max(0, payment.pollUntil - Date.now()));
}

function startPixPolling() {
  stopPixPolling();
  const remaining = pendingPix.pollUntil - Date.now();
  if (remaining <= 0) return;
  pixInterval = setInterval(() => {
    if (Date.now() < pendingPix?.pollUntil) void verifyPix();
  }, 4_000);
}

async function verifyPix({ background = false } = {}) {
  const payment = pendingPix;
  if (!payment || (!background && !paywall.open) || autoPixCheck.disabled) return;
  autoPixCheck.disabled = true;
  try {
    const status = await checkAutoPix(payment.id, payment.token);
    if ((!background && !paywall.open) || pendingPix !== payment || isUnlocked()) return;
    if (status?.id === payment.id && status.approved === true) {
      autoPixStatus.textContent = "Pagamento confirmado!";
      unlockAccess({ automatic: true });
    } else if (status?.id === payment.id && terminalPixStatuses.has(status.status)) {
      clearPendingPix();
      autoPixDetails.hidden = true;
      autoPixGenerate.disabled = false;
      autoPixStatus.textContent = "Este Pix não foi concluído. Gere um novo Pix ou use o Pix manual abaixo.";
    } else if (status?.id !== payment.id) {
      autoPixStatus.textContent = "Não foi possível verificar o Pix agora. Se já pagou, tente verificar novamente sem pagar outra vez.";
    } else if (Date.now() < payment.pollUntil) {
      autoPixStatus.textContent = payment.waitingMessage;
    } else {
      autoPixStatus.textContent = "O pagamento ainda não foi confirmado. Se já pagou, aguarde e verifique novamente.";
    }
  } finally {
    autoPixCheck.disabled = false;
  }
}

byId("price-label").textContent = priceLabel;
byId("price-label").parentElement.hidden = !priceLabel || (!checkoutUrl && !pixKey);
if (checkoutUrl) {
  checkout.href = checkoutUrl;
  checkout.hidden = false;
}
if (pixKey) {
  pix.value = pixKey;
  byId("pix-payment").hidden = false;
  byId("pix-name").textContent = pixName ? `Recebedor: ${pixName}` : "";
  byId("pix-name").hidden = !pixName;
}
const contactUrl = receiptWhatsAppUrl(contactWhatsApp);
if (contactUrl) {
  contact.href = contactUrl;
  contact.hidden = false;
  byId("payment-contact-fallback").hidden = true;
  contact.addEventListener("click", () => analytics.track("whatsapp_click"));
}
byId("payment-soon").hidden = Boolean(checkoutUrl || pixKey);
byId("payment-instructions").hidden = !checkoutUrl && !pixKey;
checkout.addEventListener("click", () => { byId("redemption").open = true; });
byId("unlock-pack").addEventListener("click", openPaywall);
autoPixGenerate.addEventListener("click", async () => {
  autoPixGenerate.disabled = true;
  autoPixStatus.textContent = "Gerando Pix...";
  const payment = await createAutoPix();
  if (isUnlocked()) return;
  if (!payment?.id || !payment.token || !payment.qrCode) {
    autoPixGenerate.disabled = false;
    autoPixStatus.textContent = payment?.unavailable
      ? `O Pix automático está indisponível no momento. ${pixFallback}`
      : "Não foi possível gerar o Pix automático. Tente novamente ou use o Pix manual abaixo.";
    return;
  }
  const newPix = {
    id: payment.id,
    token: payment.token,
    qrCode: payment.qrCode,
    qrCodeBase64: payment.qrCodeBase64 || "",
    pollUntil: Date.now() + 15 * 60_000,
    waitingMessage: payment.qrCodeBase64
      ? "Escaneie o QR Code ou copie o código Pix. Mantenha esta janela aberta até a confirmação."
      : "Copie o código Pix para pagar. Mantenha esta janela aberta até a confirmação.",
  };
  saveAccess(pendingPixKey, JSON.stringify(newPix));
  showPendingPix(newPix);
  if (paywall.open) startPixPolling();
});
autoPixCheck.addEventListener("click", () => void verifyPix());
byId("auto-pix-copy").addEventListener("click", async () => {
  const payment = pendingPix;
  const copied = await copyText(autoPixCode);
  if (pendingPix !== payment || !paywall.open) return;
  autoPixStatus.textContent = copied
    ? "Código Pix copiado!"
    : "Código selecionado. Use a opção de copiar do seu aparelho.";
});
paywall.addEventListener("close", () => {
  if (!paywall.open) stopPixPolling();
});
byId("pix-copy").addEventListener("click", async () => {
  byId("pix-status").textContent = await copyText(pix)
    ? "Chave Pix copiada!"
    : "Chave selecionada. Use a opção de copiar do seu aparelho.";
});
clearHistoryBtn.addEventListener("click", () => {
  if (busy) return;
  clearHistoryBtn.hidden = true;
  clearHistoryConfirm.hidden = false;
  confirmClearHistory.focus();
});
cancelClearHistory.addEventListener("click", () => {
  clearHistoryConfirm.hidden = true;
  clearHistoryBtn.hidden = false;
  clearHistoryBtn.focus();
});
confirmClearHistory.addEventListener("click", () => {
  if (busy) return;
  clearHistory();
  activeHistoryId = null;
  clearHistoryConfirm.hidden = true;
  historyStatus.textContent = "Histórico apagado deste aparelho.";
  renderHistory();
});

byId("unlock-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const input = byId("unlock-code");
  const status = byId("unlock-status");
  const redeem = byId("redeem");
  status.textContent = "";
  redeem.disabled = true;
  try {
    if (!await matchesUnlockCode(input.value, unlockCodeHashes)) {
      status.textContent = unlockCodeHashes.length ? "Código inválido. Confira e tente de novo." : "Ainda não há códigos de acesso disponíveis.";
      return;
    }
    input.value = "";
    unlockAccess();
  } catch {
    status.textContent = "Não foi possível validar o código. Tente novamente em uma conexão segura.";
  } finally {
    redeem.disabled = false;
  }
});
renderAccess();
if (!isUnlocked()) {
  const storedPix = readAccess(pendingPixKey);
  const restoredPix = readPendingPix(storedPix);
  if (restoredPix) {
    showPendingPix(restoredPix);
    void verifyPix({ background: true });
  } else if (storedPix !== null) {
    clearStoredPix();
  }
  requestQuota("GET").then((quota) => {
    if (quota && !isUnlocked()) syncUsage(quota.used);
  });
} else if (readAccess(pendingPixKey) !== null) {
  clearStoredPix();
}
