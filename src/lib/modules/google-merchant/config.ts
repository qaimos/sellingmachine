import { z } from "zod";
import { defineModule } from "../types";

export const googleMerchantConfigSchema = z.object({
  merchantId: z.string().trim().max(40).default(""),
  serviceAccountEmail: z.string().trim().max(200).default(""),
  serviceAccountPrivateKey: z.string().max(8000).default(""),
});

export type GoogleMerchantConfig = z.infer<typeof googleMerchantConfigSchema>;

export const googleMerchantModule = defineModule({
  id: "google-merchant",
  name: "Google Merchant Center",
  category: "feeds",
  description: "Shows the live Google XML feed, checks catalog warnings, and pushes products to Merchant Center when you turn sync on.",
  defaultEnabled: false,
  configSchema: googleMerchantConfigSchema,
  secretFields: ["serviceAccountPrivateKey"],
  hooks: {
    routes: [
      { method: "GET", path: "/feeds/google.xml", description: "Public Google Merchant XML feed. Stays available when this module is off." },
      { method: "GET", path: "/feeds/google.tsv", description: "Public Google Merchant TSV feed." },
    ],
    cron: { path: "/api/cron/merchant", description: "Pushes catalogs for stores that have this module enabled. Requires CRON_SECRET." },
  },
});

export function extractServiceAccount(jsonText: string): { email: string; privateKey: string } | { error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return { error: "Service account JSON could not be parsed." };
  }
  const record = parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  const email = typeof record?.client_email === "string" ? record.client_email.trim() : "";
  const privateKey = typeof record?.private_key === "string" ? record.private_key : "";
  if (!email.includes("@")) return { error: "Service account JSON is missing client_email." };
  if (!privateKey.includes("PRIVATE KEY")) return { error: "Service account JSON is missing a private key." };
  return { email, privateKey };
}

export function resolveGoogleCredentials(
  config: GoogleMerchantConfig,
  env: NodeJS.ProcessEnv,
): { ok: true; merchantId: string; email: string; privateKey: string } | { ok: false; reason: string } {
  const merchantId = config.merchantId || env.GOOGLE_MERCHANT_ID || "";
  const email = config.serviceAccountEmail || env.GOOGLE_SERVICE_ACCOUNT_EMAIL || "";
  const privateKey = (config.serviceAccountPrivateKey || env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY || "").replace(/\\n/g, "\n");
  if (!merchantId || !email || !privateKey) {
    return { ok: false, reason: "Google Merchant credentials are not configured." };
  }
  return { ok: true, merchantId, email, privateKey };
}
