export const usageKey = "descomplica:translations";
export const unlockedKey = "descomplica:unlocked";
export const pendingPixKey = "descomplica:pending-pix";

export function readPendingPix(stored, now = Date.now()) {
  if (!stored) return null;
  try {
    const payment = JSON.parse(stored);
    if (
      typeof payment?.id !== "string" || !/^\d{1,20}$/.test(payment.id) ||
      typeof payment.token !== "string" || !/^[a-f0-9]{64}$/i.test(payment.token) ||
      typeof payment.qrCode !== "string" || !payment.qrCode ||
      typeof payment.qrCodeBase64 !== "string" ||
      !Number.isSafeInteger(payment.pollUntil) || payment.pollUntil <= now ||
      typeof payment.waitingMessage !== "string"
    ) return null;
    return payment;
  } catch {
    return null;
  }
}

export function translationsUsed(used) {
  const count = Number(used);
  return Number.isSafeInteger(count) && count >= 0 ? count : 0;
}

export function remainingTranslations(used, limit) {
  return Math.max(0, limit - translationsUsed(used));
}

export function canTranslate({ remaining, unlocked, example }) {
  return unlocked || example || remaining > 0;
}

export async function requestQuota(method, fetchQuota = fetch) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5_000);
  try {
    const response = await fetchQuota("/.netlify/functions/quota", {
      method,
      cache: "no-store",
      redirect: "error",
      signal: controller.signal,
    });
    const consume = method === "POST";
    if (consume && response.status === 429) return { allowed: false };
    if (!response.ok) {
      return consume && response.status !== 404 && response.status < 500 ? { unavailable: true } : null;
    }
    const quota = await response.json();
    if (consume && quota?.allowed === false) return { allowed: false };
    if (!Number.isSafeInteger(quota?.used) || quota.used < 0) return null;
    if (!consume) return { used: quota.used };
    return quota.allowed === true ? { allowed: true, used: quota.used } : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

const pixEndpoint = "/.netlify/functions/pix";

async function requestAutoPix(path, method, fetchPix) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetchPix(path, {
      method,
      cache: "no-store",
      redirect: "error",
      signal: controller.signal,
    });
    if (response.status === 404 || response.status === 503) return { unavailable: true };
    if (!response.ok) return { error: true };
    return await response.json();
  } catch {
    return { unavailable: true };
  } finally {
    clearTimeout(timeout);
  }
}

export function createAutoPix(fetchPix = fetch) {
  return requestAutoPix(pixEndpoint, "POST", fetchPix);
}

export function checkAutoPix(paymentId, paymentToken, fetchPix = fetch) {
  return requestAutoPix(`${pixEndpoint}?id=${encodeURIComponent(paymentId)}&token=${encodeURIComponent(paymentToken)}`, "GET", fetchPix);
}

export function receiptWhatsAppUrl(phone) {
  const number = phone.replace(/\D/g, "");
  const message = "Olá! Fiz o Pix do Descomplica, segue o comprovante.";
  return number ? `https://wa.me/${number}?text=${encodeURIComponent(message)}` : "";
}

export async function matchesUnlockCode(code, hashes) {
  const trimmed = code.trim();
  if (!trimmed || !hashes.length) return false;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(trimmed));
  const hex = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return hashes.some((hash) => hash.toLowerCase() === hex);
}
