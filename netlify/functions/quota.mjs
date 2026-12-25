import { createHash } from "node:crypto";
import { getStore } from "@netlify/blobs";
import { monetization } from "../../monetization.config.js";
import { clientIp, isAllowedOrigin } from "./gemini.mjs";

const limit = monetization.freeTranslations;
const records = new Map();
const memoryStore = {
  getWithMetadata(key) {
    return records.get(key) ?? null;
  },
  setJSON(key, data, { onlyIfNew, onlyIfMatch }) {
    const current = records.get(key);
    if (onlyIfNew ? current : current?.etag !== onlyIfMatch) return { modified: false };
    records.set(key, { data, etag: String(data.used) });
    return { modified: true };
  },
};

function defaultStore() {
  try {
    return getStore({ name: "translation-quota", consistency: "strong" });
  } catch {
    return memoryStore;
  }
}

function json(data, status, headers = {}) {
  return Response.json(data, { status, headers: { ...headers, "Cache-Control": "no-store", Vary: "Origin" } });
}

function usage(used) {
  return { used, remaining: Math.max(0, limit - used), limit };
}

export function createQuotaHandler({ store } = {}) {
  return async (request, context) => {
    if (request.method !== "GET" && request.method !== "POST") {
      return json({ error: "method_not_allowed" }, 405, { Allow: "GET, POST" });
    }
    const origin = request.headers.get("origin")?.trim();
    const sameOriginRead = request.method === "GET" && !origin && request.headers.get("sec-fetch-site") === "same-origin";
    if (!sameOriginRead && !isAllowedOrigin(origin, request.url)) {
      return json({ error: "forbidden_origin" }, 403);
    }

    const key = `ip:${createHash("sha256").update(process.env.QUOTA_SALT || "").update(clientIp(request, context)).digest("hex")}`;
    try {
      const quota = store ?? defaultStore();
      for (let attempt = 0; attempt <= limit; attempt++) {
        const entry = await quota.getWithMetadata(key, { type: "json" });
        const used = entry ? entry.data?.used : 0;
        if (!Number.isSafeInteger(used) || used < 0) break;
        if (request.method === "GET") return json(usage(used), 200);
        if (used >= limit) return json({ allowed: false, ...usage(used), error: "quota_exceeded" }, 429);
        if (entry && !entry.etag) break;

        const nextUsed = used + 1;
        const condition = entry ? { onlyIfMatch: entry.etag } : { onlyIfNew: true };
        const { modified } = await quota.setJSON(key, { used: nextUsed, updatedAt: new Date().toISOString() }, condition);
        if (modified) return json({ allowed: true, ...usage(nextUsed) }, 200);
      }
    } catch {
      return json({ error: "quota_unavailable" }, 503);
    }
    return json({ error: "quota_unavailable" }, 503);
  };
}

export default createQuotaHandler();
