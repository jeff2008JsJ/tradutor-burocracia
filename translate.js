import { analyze, maskTaxIds } from "./analysis.js";
import { maxDocumentLength, readExplanation } from "./gemini-response.js";

export async function translateText(text, fetchExplanation = fetch, { localOnly = false } = {}) {
  let explanation;
  const trimmed = text.trim();
  if (!localOnly && trimmed && text.length <= maxDocumentLength) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);
    try {
      const response = await fetchExplanation("/.netlify/functions/gemini", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        redirect: "error",
        signal: controller.signal,
        body: JSON.stringify({ text: maskTaxIds(trimmed, { compact: true }) }),
      });
      if (response.ok) explanation = readExplanation(await response.json());
    } catch {
      explanation = null;
    } finally {
      clearTimeout(timeout);
    }
  }

  const local = analyze(text);
  if (!explanation) return { source: "local", result: local };

  return {
    source: "gemini",
    result: {
      ...local,
      doc: {
        ...local.doc,
        summary: local.doc.medicalSubject
          ? `${explanation.summary} Esta explicação não substitui a orientação da equipe de saúde.`
          : explanation.summary,
        steps: explanation.steps,
      },
      alerts: [...new Set([...local.alerts, ...explanation.alerts])],
    },
  };
}
