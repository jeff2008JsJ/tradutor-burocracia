export const maxDocumentLength = 20_000;

export const explanationSchema = {
  type: "object",
  properties: {
    summary: { type: "string" },
    steps: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 5 },
    alerts: { type: "array", items: { type: "string" }, maxItems: 5 },
  },
  required: ["summary", "steps", "alerts"],
};

export function readExplanation(value) {
  const isText = (item, max) => typeof item === "string" && item.length <= max && item.trim() !== "";
  const isList = (items) => Array.isArray(items) && items.length <= 5 && items.every((item) => isText(item, 500));
  if (!isText(value?.summary, 1_000) || !isList(value.steps) || !value.steps.length || !isList(value.alerts)) return null;
  return { summary: value.summary.trim(), steps: value.steps.map((item) => item.trim()), alerts: value.alerts.map((item) => item.trim()) };
}
