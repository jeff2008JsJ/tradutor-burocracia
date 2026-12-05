const maxPdfBytes = 25 * 1024 * 1024;
const maxPdfPages = 10;
const minTextCharacters = 20;
const lowConfidenceThreshold = 70;

export function isPdf(file) {
  return file.type === "application/pdf" || /\.pdf$/i.test(file.name ?? "");
}

function textLength(text) {
  return (text.match(/[\p{L}\p{N}]/gu) ?? []).length;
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
      let text = items.filter(({ str }) => typeof str === "string")
        .map(({ str, hasEOL }) => str + (hasEOL ? "\n" : "")).join("").trim();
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
