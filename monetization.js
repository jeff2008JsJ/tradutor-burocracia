export const usageKey = "descomplica:translations";
export const unlockedKey = "descomplica:unlocked";

export function remainingTranslations(used, limit) {
  const count = Number(used);
  return Math.max(0, limit - (Number.isSafeInteger(count) && count >= 0 ? count : 0));
}

export function canTranslate({ remaining, unlocked, example }) {
  return unlocked || example || remaining > 0;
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
