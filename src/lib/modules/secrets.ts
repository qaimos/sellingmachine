const SECRET_KEY = /privateKey|private_key|serviceAccountPrivateKey|aliexpressAppSecret|appSecret|accessToken|refreshToken|apiToken|apiKey/i;

export function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

export function readConfigJson(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {};
  try {
    return asRecord(JSON.parse(raw));
  } catch {
    return {};
  }
}

/** Keeps a stored secret when the form sends a blank or placeholder value. */
export function mergeSecretConfig(
  previous: Record<string, unknown>,
  incoming: Record<string, unknown>,
  secretFields: string[],
): Record<string, unknown> {
  const next = { ...incoming };
  for (const field of secretFields) {
    const value = next[field];
    const blank = typeof value !== "string" || value.trim() === "" || value === "********";
    if (blank && typeof previous[field] === "string" && previous[field].trim()) {
      next[field] = previous[field];
    }
  }
  return next;
}

export function publicConfig(
  config: Record<string, unknown>,
  secretFields: string[],
): { config: Record<string, unknown>; secretsConfigured: Record<string, boolean> } {
  const copy: Record<string, unknown> = { ...config };
  const secretsConfigured: Record<string, boolean> = {};
  for (const field of secretFields) {
    const value = copy[field];
    const configured = typeof value === "string" && value.trim().length > 0;
    secretsConfigured[field] = configured;
    if (configured) copy[field] = "";
  }
  return { config: copy, secretsConfigured };
}

/** Last-line scrub for MCP and logs. Secret values become empty strings. */
export function scrubSecrets(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((entry) => scrubSecrets(entry));
  if (!value || typeof value !== "object") return value;
  const out: Record<string, unknown> = {};
  for (const [key, inner] of Object.entries(value as Record<string, unknown>)) {
    if (SECRET_KEY.test(key) && typeof inner === "string") {
      out[key] = "";
      continue;
    }
    out[key] = scrubSecrets(inner);
  }
  return out;
}
