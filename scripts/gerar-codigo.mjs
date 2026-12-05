import { createHash, randomBytes } from "node:crypto";

const code = randomBytes(16).toString("hex");
const hash = createHash("sha256").update(code).digest("hex");
console.log(`Código de acesso: ${code}\nHash SHA-256: ${hash}`);
