import { analyticsConfigSchema, type AnalyticsConfig } from "./config";

export const CONSENT_COOKIE = "sm_consent";
export const CONSENT_STORAGE_KEY = "sm_consent";

export type ConsentChoice = "accepted" | "declined" | "unknown";

const GA = /^[A-Za-z0-9_-]{2,40}$/;
const META = /^\d{5,20}$/;
const TIKTOK = /^[A-Za-z0-9]{8,40}$/;

export type PixelIds = { ga4?: string; meta?: string; tiktok?: string };

export function parseConsent(value: string | null | undefined): ConsentChoice {
  if (value === "accepted" || value === "declined") return value;
  return "unknown";
}

export function readStoredConsent(cookieHeader: string | null | undefined, localValue: string | null | undefined): ConsentChoice {
  const fromCookie = cookieHeader?.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${CONSENT_COOKIE}=`));
  const cookieChoice = parseConsent(fromCookie?.slice(CONSENT_COOKIE.length + 1));
  if (cookieChoice !== "unknown") return cookieChoice;
  return parseConsent(localValue);
}

export function consentCookie(choice: "accepted" | "declined"): string {
  return `${CONSENT_COOKIE}=${choice}; Path=/; Max-Age=15552000; SameSite=Lax`;
}

export function sanitizeMeasurementId(value: string): string | undefined {
  const id = value.trim();
  return GA.test(id) ? id : undefined;
}

export function sanitizeMetaPixelId(value: string): string | undefined {
  const id = value.trim();
  return META.test(id) ? id : undefined;
}

export function sanitizeTikTokPixelId(value: string): string | undefined {
  const id = value.trim();
  return TIKTOK.test(id) ? id : undefined;
}

export function pixelsToLoad(input: {
  moduleEnabled: boolean;
  consent: ConsentChoice;
  ga4?: string;
  meta?: string;
  tiktok?: string;
  requireConsentForAnalytics: boolean;
}): PixelIds {
  if (!input.moduleEnabled) return {};
  const ga4 = sanitizeMeasurementId(input.ga4 || "");
  const meta = sanitizeMetaPixelId(input.meta || "");
  const tiktok = sanitizeTikTokPixelId(input.tiktok || "");
  const analyticsAllowed = ga4 && (!input.requireConsentForAnalytics || input.consent === "accepted") ? ga4 : undefined;
  const marketingAllowed = input.consent === "accepted";
  return {
    ...(analyticsAllowed ? { ga4: analyticsAllowed } : {}),
    ...(marketingAllowed && meta ? { meta } : {}),
    ...(marketingAllowed && tiktok ? { tiktok } : {}),
  };
}

export function shouldShowConsentBanner(moduleEnabled: boolean, ids: { ga4?: string; meta?: string; tiktok?: string }): boolean {
  if (!moduleEnabled) return false;
  return Boolean(sanitizeMeasurementId(ids.ga4 || "") || sanitizeMetaPixelId(ids.meta || "") || sanitizeTikTokPixelId(ids.tiktok || ""));
}

export function resolveAnalyticsIds(config: AnalyticsConfig, fallbacks: { storeTag?: string | null; envTag?: string | null }): {
  ga4: string;
  meta: string;
  tiktok: string;
} {
  const parsed = analyticsConfigSchema.parse(config);
  const ga4 = parsed.ga4MeasurementId || fallbacks.storeTag || fallbacks.envTag || "";
  return { ga4, meta: parsed.metaPixelId, tiktok: parsed.tiktokPixelId };
}
