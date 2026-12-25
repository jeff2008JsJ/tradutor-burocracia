import { formalLetter, formatDeadline, maskTaxIds, whatsappMessages } from "./analysis.js";

export const historyKey = "descomplica:history";
export const maxHistoryItems = 20;

const mask = (value) => (typeof value === "string" ? maskTaxIds(value, { preserveBarePhone: true }) : "");

function defaultStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function sanitizeDate(date) {
  if (!date || typeof date !== "object" || typeof date.label !== "string") return null;
  const clean = {
    label: date.label,
    days: Number.isFinite(date.days) ? date.days : 0,
    explicit: Boolean(date.explicit),
    isDueDate: Boolean(date.isDueDate),
    historical: Boolean(date.historical),
  };
  if (typeof date.purpose === "string" && date.purpose) clean.purpose = date.purpose;
  if (typeof date.kind === "string" && date.kind) clean.kind = date.kind;
  return clean;
}

function refreshDate(date, now) {
  const clean = sanitizeDate(date);
  if (!clean) return null;
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(clean.label);
  if (!match) return clean;
  const [, day, month, year] = match;
  const d = Number(day);
  const m = Number(month);
  const y = Number(year);
  const check = new Date(Date.UTC(y, m - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() + 1 !== m || check.getUTCDate() !== d) return clean;
  const target = Date.UTC(y, m - 1, d) / 86_400_000;
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86_400_000;
  return { ...clean, days: Math.round(target - today) };
}

const messageFields = ["name", "details", "letter", "contest", "reply"];

function sanitizeMessages(messages = {}) {
  return {
    name: mask(messages.name ?? ""),
    details: mask(messages.details ?? ""),
    letter: mask(messages.letter ?? ""),
    contest: mask(messages.contest ?? ""),
    reply: mask(messages.reply ?? ""),
  };
}

function mergeMessages(current = {}, patch = {}) {
  const merged = sanitizeMessages(current);
  for (const field of messageFields) {
    if (Object.hasOwn(patch, field) && patch[field] !== undefined) {
      merged[field] = mask(patch[field]);
    }
  }
  return merged;
}

export function sanitizeResult(result) {
  const doc = result?.doc ?? {};
  const cleanDoc = {
    name: typeof doc.name === "string" && doc.name.trim() ? doc.name.trim() : "Documento",
    summary: mask(doc.summary ?? ""),
    steps: Array.isArray(doc.steps) ? doc.steps.map((step) => mask(String(step))) : [],
  };
  if (typeof doc.medicalSubject === "string" && doc.medicalSubject) {
    cleanDoc.medicalSubject = doc.medicalSubject;
  }
  const otherDeadlines = Array.isArray(result?.otherDeadlines)
    ? result.otherDeadlines.map(sanitizeDate).filter(Boolean)
    : [];
  const earlierDeadlines = Array.isArray(result?.earlierDeadlines)
    ? result.earlierDeadlines.map(sanitizeDate).filter(Boolean)
    : otherDeadlines;

  return {
    doc: cleanDoc,
    alerts: Array.isArray(result?.alerts) ? result.alerts.map((alert) => mask(String(alert))) : [],
    fields: Array.isArray(result?.fields)
      ? result.fields
        .filter((pair) => Array.isArray(pair) && pair.length >= 2)
        .map(([key, value]) => {
          const label = String(key);
          return [label, label === "Linha digitável" ? String(value) : mask(String(value))];
        })
      : [],
    terms: Array.isArray(result?.terms)
      ? result.terms
        .filter((pair) => Array.isArray(pair) && pair.length >= 2)
        .map(([term, meaning]) => [String(term), String(meaning)])
      : [],
    deadline: sanitizeDate(result?.deadline),
    otherDeadlines,
    earlierDeadlines,
    medicalInstructions: Array.isArray(result?.medicalInstructions)
      ? result.medicalInstructions.map((item) => mask(String(item)))
      : [],
    candidate: sanitizeDate(result?.candidate),
    ambiguousDeadlines: Array.isArray(result?.ambiguousDeadlines)
      ? result.ambiguousDeadlines.map((item) => String(item))
      : [],
    relativeDeadlines: Array.isArray(result?.relativeDeadlines)
      ? result.relativeDeadlines.map((item) => mask(String(item)))
      : [],
    relativeAnchors: Array.isArray(result?.relativeAnchors)
      ? result.relativeAnchors.map((item) => String(item))
      : [],
    issuer: result?.issuer ? mask(String(result.issuer)) : undefined,
    reference: result?.reference ? mask(String(result.reference)) : undefined,
    amounts: Array.isArray(result?.amounts) ? result.amounts.map((item) => String(item)) : [],
    primaryAmount: typeof result?.primaryAmount === "string" ? result.primaryAmount : undefined,
    flags: result?.flags && typeof result.flags === "object" ? { ...result.flags } : {},
  };
}

function isValidEntry(entry) {
  return Boolean(
    entry
    && typeof entry === "object"
    && typeof entry.id === "string"
    && entry.id
    && typeof entry.savedAt === "string"
    && entry.result
    && typeof entry.result === "object"
    && entry.result.doc
    && typeof entry.result.doc === "object",
  );
}

function normalizeEntry(entry) {
  const result = sanitizeResult(entry.result);
  const deadlineLabel = typeof entry.deadlineLabel === "string"
    ? entry.deadlineLabel
    : result.deadline
      ? formatDeadline(result.deadline)
      : "";
  return {
    id: entry.id,
    savedAt: entry.savedAt,
    source: entry.source === "gemini" ? "gemini" : "local",
    localOnly: Boolean(entry.localOnly),
    docType: typeof entry.docType === "string" && entry.docType ? entry.docType : result.doc.name,
    issuer: typeof entry.issuer === "string" ? mask(entry.issuer) : (result.issuer ?? ""),
    deadlineLabel,
    summary: typeof entry.summary === "string" ? mask(entry.summary) : result.doc.summary,
    result,
    messages: sanitizeMessages(entry.messages),
  };
}

export function loadHistory(storage = defaultStorage()) {
  if (!storage) return [];
  try {
    const raw = storage.getItem(historyKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidEntry).map(normalizeEntry);
  } catch {
    return [];
  }
}

export function saveHistory(entries, storage = defaultStorage(), { protectedId } = {}) {
  if (!storage) return { saved: false, entries };
  if (entries.length === 0) {
    try {
      storage.setItem(historyKey, "[]");
      return { saved: true, entries: [] };
    } catch {
      return { saved: false, entries: [] };
    }
  }
  let next = entries.slice();
  while (next.length > 0) {
    try {
      storage.setItem(historyKey, JSON.stringify(next));
      return { saved: true, entries: next };
    } catch {
      let dropIndex = next.length - 1;
      if (protectedId) {
        while (dropIndex >= 0 && next[dropIndex].id === protectedId) dropIndex -= 1;
        if (dropIndex < 0) return { saved: false, entries: loadHistory(storage) };
      }
      next = [...next.slice(0, dropIndex), ...next.slice(dropIndex + 1)];
    }
  }
  return { saved: false, entries: loadHistory(storage) };
}

function createId(now) {
  const random = typeof globalThis.crypto?.randomUUID === "function"
    ? globalThis.crypto.randomUUID().slice(0, 8)
    : Math.random().toString(36).slice(2, 10);
  return `${now.getTime()}-${random}`;
}

export function addHistoryEntry(
  { result, source = "local", localOnly = false, messages = {} },
  { storage = defaultStorage(), now = new Date(), maxItems = maxHistoryItems } = {},
) {
  const cleanResult = sanitizeResult(result);
  const entry = {
    id: createId(now),
    savedAt: now.toISOString(),
    source: source === "gemini" ? "gemini" : "local",
    localOnly: Boolean(localOnly),
    docType: cleanResult.doc.name,
    issuer: cleanResult.issuer ?? "",
    deadlineLabel: cleanResult.deadline ? formatDeadline(cleanResult.deadline) : "",
    summary: cleanResult.doc.summary,
    result: cleanResult,
    messages: sanitizeMessages(messages),
  };
  const existing = loadHistory(storage);
  const combined = [entry, ...existing].slice(0, Math.max(1, maxItems));
  const { saved, entries } = saveHistory(combined, storage);
  return { entry: saved && entries.some((item) => item.id === entry.id) ? entry : null, entries, saved };
}

export function updateHistoryEntry(
  id,
  { messages = {} },
  { storage = defaultStorage() } = {},
) {
  if (!id) return { entry: null, entries: loadHistory(storage), saved: false };
  const existing = loadHistory(storage);
  const index = existing.findIndex((item) => item.id === id);
  if (index === -1) return { entry: null, entries: existing, saved: false };
  const updated = {
    ...existing[index],
    messages: mergeMessages(existing[index].messages, messages),
  };
  const next = existing.slice();
  next[index] = updated;
  const { saved, entries } = saveHistory(next, storage, { protectedId: id });
  const persisted = saved && entries.some((item) => item.id === id);
  return { entry: persisted ? updated : null, entries, saved: persisted };
}

export function deleteHistoryEntry(id, { storage = defaultStorage() } = {}) {
  const existing = loadHistory(storage);
  const next = existing.filter((item) => item.id !== id);
  if (next.length === existing.length) return { entries: existing, removed: false, saved: true };
  const { saved, entries } = saveHistory(next, storage);
  return { entries, removed: true, saved };
}

export function clearHistory({ storage = defaultStorage() } = {}) {
  if (!storage) return { entries: [], saved: false };
  try {
    if (typeof storage.removeItem === "function") storage.removeItem(historyKey);
    else storage.setItem(historyKey, "[]");
    return { entries: [], saved: true };
  } catch {
    return { entries: [], saved: false };
  }
}

export function hydrateHistoryEntry(entry, now = new Date()) {
  const normalized = normalizeEntry(entry);
  const isMedical = Boolean(normalized.result.doc.medicalSubject);
  const allDeadlines = [
    ...(normalized.result.deadline ? [normalized.result.deadline] : []),
    ...normalized.result.otherDeadlines,
  ]
    .map((date) => refreshDate(date, now))
    .filter(Boolean);
  let ordered;
  if (isMedical) {
    ordered = allDeadlines.sort((a, b) => Number(a.purpose === "Retorno em") - Number(b.purpose === "Retorno em") || a.days - b.days);
  } else {
    const upcoming = allDeadlines.filter((date) => date.days >= 0).sort((a, b) => a.days - b.days);
    const past = allDeadlines.filter((date) => date.days < 0).sort((a, b) => b.days - a.days);
    ordered = [...upcoming, ...past];
  }
  const [deadline = null, ...otherDeadlines] = ordered;
  const refreshedResult = {
    ...normalized.result,
    deadline,
    otherDeadlines,
    earlierDeadlines: otherDeadlines,
    candidate: refreshDate(normalized.result.candidate, now),
  };
  const messages = { ...normalized.messages };
  if (normalized.result.deadline?.label !== refreshedResult.deadline?.label) {
    const { name, details } = normalized.messages;
    const oldLetter = formalLetter(normalized.result, name, details);
    const [oldContest, oldReply] = whatsappMessages(normalized.result, name, details);
    const newLetter = formalLetter(refreshedResult, name, details);
    const [newContest, newReply] = whatsappMessages(refreshedResult, name, details);
    if (!messages.letter || messages.letter === oldLetter) messages.letter = newLetter;
    if (!messages.contest || messages.contest === oldContest) messages.contest = newContest;
    if (!messages.reply || messages.reply === oldReply) messages.reply = newReply;
  }
  return {
    id: normalized.id,
    source: normalized.source,
    localOnly: normalized.localOnly,
    result: refreshedResult,
    messages,
  };
}

export function shouldAutoSaveHistory({ result, localOnly = false } = {}) {
  if (localOnly) return false;
  if (result?.doc?.medicalSubject) return false;
  return Boolean(result?.doc);
}

export function formatSavedAt(isoString) {
  const date = new Date(isoString);
  if (!Number.isFinite(date.getTime())) return "";
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}
