import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { monetization } from "../../monetization.config.js";
import { clientIp, isAllowedOrigin } from "./gemini.mjs";

const paymentsUrl = "https://api.mercadopago.com/v1/payments";
const paymentId = /^\d{1,20}$/;

function json(data, status, headers = {}) {
  return Response.json(data, { status, headers: { ...headers, "Cache-Control": "no-store", Vary: "Origin" } });
}

function signPayment(id, token) {
  return createHmac("sha256", token).update(`pix:${id}`).digest("hex");
}

function validPaymentToken(provided, id, token) {
  if (!provided || !/^[a-f0-9]{64}$/i.test(provided)) return false;
  const actual = Buffer.from(provided, "hex");
  const expected = Buffer.from(signPayment(id, token), "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function createPixRateLimiter(now) {
  const attempts = new Map();
  const maxEntries = 1_000;
  return (ip) => {
    const time = now();
    let entry = attempts.get(ip);
    if (!entry || time >= entry.resetAt) {
      if (attempts.size >= maxEntries) {
        for (const [key, record] of attempts) {
          if (time >= record.resetAt) attempts.delete(key);
        }
        if (attempts.size >= maxEntries) return 600;
      }
      entry = { count: 0, resetAt: time + 600_000 };
      attempts.set(ip, entry);
    }
    if (entry.count >= 5) return Math.ceil((entry.resetAt - time) / 1_000);
    entry.count++;
    return 0;
  };
}

export function createPixHandler({
  fetchImpl = fetch,
  getToken = () => process.env.MERCADO_PAGO_ACCESS_TOKEN,
  now = Date.now,
} = {}) {
  const retryAfterSeconds = createPixRateLimiter(now);
  return async (request, context) => {
    const { method } = request;
    if (method !== "GET" && method !== "POST") {
      return json({ error: "method_not_allowed" }, 405, { Allow: "GET, POST" });
    }
    const origin = request.headers.get("origin")?.trim();
    const sameOriginRead = method === "GET" && !origin && request.headers.get("sec-fetch-site") === "same-origin";
    if (!sameOriginRead && !isAllowedOrigin(origin, request.url)) {
      return json({ error: "forbidden_origin" }, 403);
    }

    const token = getToken()?.trim();
    if (!token) return json({ error: "pix_not_configured" }, 503);
    const query = new URL(request.url).searchParams;
    const id = query.get("id");
    if (method === "GET") {
      if (!paymentId.test(id)) return json({ error: "invalid_payment_id" }, 400);
      if (!validPaymentToken(query.get("token"), id, token)) {
        return json({ error: "invalid_payment_token" }, 403);
      }
    } else {
      const retryAfter = retryAfterSeconds(clientIp(request, context));
      if (retryAfter) return json({ error: "rate_limited" }, 429, { "Retry-After": String(retryAfter) });
    }

    const unavailable = () => json({ error: "pix_unavailable" }, 502);
    const options = {
      method,
      headers: { Authorization: `Bearer ${token}` },
      redirect: "error",
      signal: AbortSignal.timeout(8_000),
    };
    if (method === "POST") {
      options.headers["Content-Type"] = "application/json";
      options.headers["X-Idempotency-Key"] = randomUUID();
      options.body = JSON.stringify({
        transaction_amount: monetization.priceAmount,
        description: "Descomplica - Acesso completo",
        payment_method_id: "pix",
        payer: { email: "pagador@descomplica-app.netlify.app" },
      });
    }

    try {
      const response = await fetchImpl(method === "POST" ? paymentsUrl : `${paymentsUrl}/${id}`, options);
      if (!response.ok) return unavailable();
      const data = await response.json();
      if (!paymentId.test(data?.id) || typeof data?.status !== "string") return unavailable();

      if (method === "GET") {
        if (String(data.id) !== id) return unavailable();
        return json({ id: String(data.id), status: data.status, approved: data.status === "approved" }, 200);
      }
      const transaction = data.point_of_interaction?.transaction_data;
      const qrCode = transaction?.qr_code;
      if (typeof qrCode !== "string" || !qrCode.trim()) return unavailable();
      return json({
        id: String(data.id),
        token: signPayment(data.id, token),
        status: data.status,
        qrCode,
        qrCodeBase64: transaction.qr_code_base64 || "",
        expiresAt: data.date_of_expiration || null,
      }, 200);
    } catch {
      return unavailable();
    }
  };
}

export default createPixHandler();
