const maxPdfBytes = 25 * 1024 * 1024;
const maxPdfPages = 10;
const minTextCharacters = 20;
const lowConfidenceThreshold = 70;
const rowTolerance = 2;
const dateCell = /^\d{1,2}([/.-])\d{1,2}\1\d{4}$/;
const deadlineHeader = /\b(?:vencimento|vence|prazo|data limite|validade|vig[eê]ncia)\b/i;

export function isPdf(file) {
  return file.type === "application/pdf" || /\.pdf$/i.test(file.name ?? "");
}

function textLength(text) {
  return (text.match(/[\p{L}\p{N}]/gu) ?? []).length;
}

function positionedRows(items) {
  const positioned = items.flatMap(({ str, transform, width, height }, index) => {
    if (!str?.trim() || !transform || width <= 0 || height <= 0) return [];
    const [horizontal, skewY, skewX, vertical, x, y] = transform;
    if (skewY || skewX || horizontal <= 0 || vertical <= 0) return [];
    return [{ index, x, y, right: x + width, height, str: str.trim() }];
  }).sort((a, b) => b.y - a.y);
  const rows = [];
  for (const item of positioned) {
    let row = rows.at(-1);
    if (!row || row.y - item.y > rowTolerance) {
      row = { y: item.y, items: [] };
      rows.push(row);
    }
    row.items.push(item);
  }
  return rows;
}

function rowCells(row) {
  const cells = [];
  for (const item of row.items.sort((a, b) => a.x - b.x)) {
    const cell = cells.at(-1);
    const gap = item.x - (cell?.right ?? 0);
    if (!cell || gap > Math.max(cell.height, item.height)) {
      cells.push({ ...item, text: item.str });
    } else {
      cell.text += (gap > item.height * 0.15 ? " " : "") + item.str;
      cell.right = Math.max(cell.right, item.right);
      cell.height = Math.max(cell.height, item.height);
    }
  }
  return cells;
}

function nativeText(items) {
  const textItems = items.filter(({ str }) => typeof str === "string");
  const rows = positionedRows(textItems);
  const omit = new Set();
  const replacements = new Map();
  for (let i = 0; i < rows.length - 1; i++) {
    const headers = rowCells(rows[i]);
    if (headers.length < 2 || !headers.some(({ text }) => deadlineHeader.test(text))) continue;
    if (!headers.every(({ text }) => /\p{L}/u.test(text) && !/\d/.test(text))) continue;

    const values = rowCells(rows[i + 1]);
    if (headers.length !== values.length || !values.every(({ text }) => dateCell.test(text))) continue;
    if (!headers.every((header, j) => {
      const value = values[j];
      const height = Math.max(header.height, value.height);
      return rows[i].y - rows[i + 1].y <= height * 3
        && value.x <= header.right + height / 2 && header.x <= value.right + height / 2;
    })) continue;

    const indices = [...rows[i].items, ...rows[i + 1].items].map(({ index }) => index);
    const pairs = headers.map(({ text }, j) => `${text.replace(/[:|]+$/, "").trimEnd()}: ${values[j].text}`);
    let firstIndex = textItems.length;
    for (const index of indices) {
      firstIndex = Math.min(firstIndex, index);
      omit.add(index);
    }
    replacements.set(firstIndex, `\n${pairs.join("\n")}\n`);
    i++;
  }

  return textItems.map(({ str, hasEOL }, index) => replacements.get(index)
    ?? (omit.has(index) ? "" : str + (hasEOL ? "\n" : ""))).join("").trim();
}

function formLines(annotations) {
  const lines = new Set();
  for (const field of annotations) {
    if (field.subtype !== "Widget" || field.password) continue;
    if (field.fieldType === "Btn" && !(field.checkBox && field.fieldValue === field.exportValue
      || field.radioButton && field.fieldValue === field.buttonValue)) continue;
    const values = [field.fieldValue].flat().filter((value) => typeof value === "string" && value.trim())
      .map((value) => field.options?.find(({ exportValue }) => exportValue === value)?.displayValue ?? value.trim());
    if (!values.length) continue;
    const label = (field.alternativeText?.trim() || field.fieldName?.trim())?.replace(/:+$/, "");
    lines.add(label ? `${label}: ${values.join(", ")}` : values.join(", "));
  }
  return [...lines];
}

export async function extractPdfPages(pdf, readPageImage, onProgress) {
  const pages = [];
  const pageCount = Math.min(pdf.numPages, maxPdfPages);
  let lowConfidence = false;

  for (let number = 1; number <= pageCount; number++) {
    onProgress(number, pageCount, (number - 1) / pageCount);
    const page = await pdf.getPage(number);
    try {
      const { items } = await page.getTextContent();
      let text = nativeText(items);
      if (textLength(text) < minTextCharacters) {
        const ocr = await readPageImage(page, (progress) => {
          onProgress(number, pageCount, (number - 1 + progress) / pageCount);
        });
        if (textLength(ocr.text) > textLength(text)) {
          text = ocr.text;
          lowConfidence ||= ocr.confidence < lowConfidenceThreshold;
        }
      }
      const fields = formLines(await page.getAnnotations());
      const pageText = [text, ...fields].filter(Boolean).join("\n");
      if (pageText) pages.push(pageText);
    } finally {
      page.cleanup();
    }
  }

  return { text: pages.join("\n\n"), pageCount, totalPages: pdf.numPages, lowConfidence };
}

export async function processPdf(file, { readPdf, setBusy, showFeedback, getText, setText }) {
  const showError = (message) => {
    const fallback = getText().trim()
      ? "O campo “Texto do documento” ainda contém o texto anterior."
      : "Você também pode colar o texto no campo “Texto do documento”.";
    showFeedback(`${message} ${fallback}`, { error: true });
    return false;
  };

  if (file.size > maxPdfBytes) return showError("O PDF tem mais de 25 MB. Escolha um PDF menor.");

  setBusy(true);
  showFeedback("Preparando a leitura do PDF…", { progress: null });
  try {
    const { text, pageCount, totalPages, lowConfidence } = await readPdf(file, (page, total, progress) => {
      showFeedback(`Lendo o PDF: página ${page} de ${total}…`, { progress });
    });
    const limitNotice = totalPages > pageCount
      ? `O PDF tem ${totalPages} páginas. Apenas as primeiras ${pageCount} foram lidas. `
      : "";
    if (!text) return showError(`${limitNotice}Não encontrei texto nas páginas lidas. Tente um PDF mais nítido.`);

    setText(text);
    const warning = lowConfidence ? "A leitura pode ter erros. " : "";
    showFeedback(`${limitNotice}${warning}Confira nomes, valores e datas com o original antes de traduzir.`);
    return true;
  } catch (error) {
    return showError(error?.name === "PasswordException"
      ? "O PDF é protegido por senha. Escolha uma cópia sem senha."
      : "Não consegui ler o PDF. Confira se ele abre normalmente ou tente outro arquivo.");
  } finally {
    setBusy(false);
  }
}
