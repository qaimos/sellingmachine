import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";

const SALT = "sellingmachine.quick-setup.v1";
const derived = new Map<string, Buffer>();

export function encryptionSecret(env: NodeJS.ProcessEnv): string {
  return (env.SECRET_ENCRYPTION_KEY || env.ADMIN_PASSWORD || "").trim();
}

function keyFor(env: NodeJS.ProcessEnv): Buffer {
  const secret = encryptionSecret(env);
  if (secret.length < 8) {
    throw new Error("Set SECRET_ENCRYPTION_KEY or ADMIN_PASSWORD before saving an AI key.");
  }
  const cached = derived.get(secret);
  if (cached) return cached;
  const key = scryptSync(secret, SALT, 32);
  derived.set(secret, key);
  return key;
}

/** AES-256-GCM payload. The plaintext is not recoverable from logs of this string. */
export function encryptSecret(plain: string, env: NodeJS.ProcessEnv): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFor(env), iv);
  const ciphertext = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v1", iv.toString("base64url"), tag.toString("base64url"), ciphertext.toString("base64url")].join(".");
}

export function decryptSecret(payload: string, env: NodeJS.ProcessEnv): string {
  const [version, ivText, tagText, dataText] = payload.split(".");
  if (version !== "v1" || !ivText || !tagText || !dataText) {
    throw new Error("Could not read the saved AI key.");
  }
  try {
    const decipher = createDecipheriv("aes-256-gcm", keyFor(env), Buffer.from(ivText, "base64url"));
    decipher.setAuthTag(Buffer.from(tagText, "base64url"));
    const plain = Buffer.concat([decipher.update(Buffer.from(dataText, "base64url")), decipher.final()]);
    return plain.toString("utf8");
  } catch {
    throw new Error("Could not read the saved AI key.");
  }
}
