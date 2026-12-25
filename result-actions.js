import { formatDeadline, isOverdueDeadline, maskTaxIds } from "./analysis.js";

const appUrl = "https://descomplica-app.netlify.app";
const appFooter = `Explicado pelo Descomplica: ${appUrl}`;
const encoder = new TextEncoder();

function parseDeadline(deadline) {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(deadline?.label ?? "");
  if (!match || match[3] === "0000") return null;
  const [, day, month, year] = match;
  const iso = `${year}-${month}-${day}`;
  const date = new Date(`${iso}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(iso) ? date : null;
}

const documentName = (result) => result?.doc?.name?.trim() || "Documento";
const deadlineType = (deadline) => deadline.isDueDate ? "Vencimento" : "Prazo indicado";

function calendarText(text) {
  return maskTaxIds(text)
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, "")
    .replace(/([\\;,])/g, "\\$1")
    .replace(/\r\n|\r|\n/g, "\\n");
}

function foldCalendarLine(line) {
  let folded = "";
  let bytes = 0;
  for (const character of line) {
    const size = encoder.encode(character).length;
    if (bytes + size > 75) {
      folded += "\r\n ";
      bytes = 1;
    }
    folded += character;
    bytes += size;
  }
  return folded;
}

export function buildCalendarIcs(result, now = new Date()) {
  const deadline = result?.deadline;
  const date = parseDeadline(deadline);
  if (!date) return null;

  const start = date.toISOString().slice(0, 10).replaceAll("-", "");
  date.setUTCDate(date.getUTCDate() + 1);
  const end = date.toISOString().split("T")[0].replaceAll("-", "");
  if (end.length !== 8) return null;

  const purpose = deadline.purpose ? formatDeadline(deadline) : deadlineType(deadline);
  const description = [result.doc?.summary?.trim(), appFooter].filter(Boolean).join("\n\n");
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Descomplica//Agenda de prazos//PT-BR",
    "BEGIN:VEVENT",
    `UID:${now.getTime()}-${start}@descomplica-app.netlify.app`,
    `DTSTAMP:${now.toISOString().replace(/[-:]|\.\d{3}/g, "")}`,
    `DTSTART;VALUE=DATE:${start}`,
    `DTEND;VALUE=DATE:${end}`,
    `SUMMARY:${calendarText(`${documentName(result)} — ${purpose}`)}`,
    `DESCRIPTION:${calendarText(description)}`,
    "BEGIN:VALARM",
    "TRIGGER:-P1D",
    "ACTION:DISPLAY",
    "DESCRIPTION:Confira o prazo no documento original.",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].map(foldCalendarLine).join("\r\n");
}

export function buildWhatsAppSummary(result) {
  const deadline = result?.deadline;
  const dateLine = parseDeadline(deadline) && (deadline.purpose
    ? formatDeadline(deadline)
    : `${deadlineType(deadline)}: ${formatDeadline(deadline)}`);
  const summary = result?.doc?.summary?.trim() ?? "";
  const hasOverdueDeadline = result?.doc?.medicalSubject && deadline
    && [deadline, ...(result.otherDeadlines ?? [])].some(isOverdueDeadline);
  return maskTaxIds([
    documentName(result),
    hasOverdueDeadline ? `${summary} Atenção: há um prazo vencido no documento.`.trim() : summary,
    dateLine,
    appFooter,
  ].filter(Boolean).join("\n\n"));
}

export function buildWhatsAppShareUrl(result) {
  const text = buildWhatsAppSummary(result).replace(/\p{Surrogate}/gu, "\uFFFD");
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
