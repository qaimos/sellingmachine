const PRIVATE_KEY = /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g;

/** Removes private key material from text that might be stored or shown. */
export function redactMerchantText(value: string): string {
  return value
    .replace(PRIVATE_KEY, "[redacted]")
    .replace(/"private_key"\s*:\s*"[^"]*"/g, '"private_key":"[redacted]"')
    .replace(/\\n/g, " ")
    .slice(0, 240);
}
