import { describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret } from "./crypto";

const env: NodeJS.ProcessEnv = { NODE_ENV: "test", SECRET_ENCRYPTION_KEY: "test-secret-key" };
const secret = "sk-or-v1-super-secret-api-key-xyz";

describe("quick setup key storage", () => {
  it("round-trips a key and keeps the plaintext out of the stored payload", () => {
    const cipher = encryptSecret(secret, env);
    expect(cipher.startsWith("v1.")).toBe(true);
    expect(cipher).not.toContain(secret);
    expect(decryptSecret(cipher, env)).toBe(secret);
  });

  it("rejects a tampered payload without echoing it", () => {
    const cipher = encryptSecret(secret, env);
    const broken = `${cipher.slice(0, -4)}aaaa`;
    expect(() => decryptSecret(broken, env)).toThrow(/Could not read the saved AI key/);
    try {
      decryptSecret(broken, env);
    } catch (error) {
      expect(error instanceof Error ? error.message : "").not.toContain(secret);
    }
  });

  it("refuses to encrypt when no server secret is configured", () => {
    expect(() => encryptSecret(secret, { NODE_ENV: "test" })).toThrow(/SECRET_ENCRYPTION_KEY or ADMIN_PASSWORD/);
  });
});
