import { conversionConfigSchema, type ConversionConfig } from "./conversion/config";
import { extractServiceAccount, googleMerchantConfigSchema, type GoogleMerchantConfig } from "./google-merchant/config";
import { analyticsConfigSchema, type AnalyticsConfig } from "./analytics/config";
import { socialFeedsConfigSchema, type SocialFeedsConfig } from "./social-feeds/config";
import { suppliersConfigSchema, type SuppliersConfig } from "./suppliers/config";
import {
  aliexpressModuleConfigSchema,
  gelatoModuleConfigSchema,
  printfulModuleConfigSchema,
  printifyModuleConfigSchema,
  type AliExpressModuleConfig,
  type GelatoModuleConfig,
  type PrintfulModuleConfig,
  type PrintifyModuleConfig,
} from "./suppliers/connectors";

export type FormResult<T> = { ok: true; config: T } | { ok: false; error: string };

function flag(formData: FormData, name: string): boolean {
  return formData.get(name) === "on";
}

function text(formData: FormData, name: string): string {
  return String(formData.get(name) || "");
}

export function googleConfigFromForm(formData: FormData): FormResult<GoogleMerchantConfig> {
  const json = text(formData, "serviceAccountJson").trim();
  let email = text(formData, "serviceAccountEmail").trim();
  let privateKey = text(formData, "serviceAccountPrivateKey");
  if (json) {
    const extracted = extractServiceAccount(json);
    if ("error" in extracted) return { ok: false, error: extracted.error };
    email = extracted.email;
    privateKey = extracted.privateKey;
  }
  const parsed = googleMerchantConfigSchema.safeParse({
    merchantId: text(formData, "merchantId"),
    serviceAccountEmail: email,
    serviceAccountPrivateKey: privateKey,
  });
  if (!parsed.success) return { ok: false, error: "Check the Merchant Center id and service account email." };
  return { ok: true, config: parsed.data };
}

export function socialConfigFromForm(formData: FormData): FormResult<SocialFeedsConfig> {
  return { ok: true, config: socialFeedsConfigSchema.parse({ pinterest: flag(formData, "pinterest"), meta: flag(formData, "meta"), tiktok: flag(formData, "tiktok") }) };
}

export function conversionConfigFromForm(formData: FormData): FormResult<ConversionConfig> {
  const tiers = parseTiers(text(formData, "tiers"));
  if (!tiers.ok) return tiers;
  const bundles = parseBundles(text(formData, "bundles"));
  if (!bundles.ok) return bundles;
  const upsells = parseUpsells(text(formData, "upsells"));
  if (!upsells.ok) return upsells;
  const parsed = conversionConfigSchema.safeParse({
    quantityBreaks: { enabled: flag(formData, "quantityBreaksEnabled"), tiers: tiers.config },
    bundles: { enabled: flag(formData, "bundlesEnabled"), offers: bundles.config },
    upsells: { enabled: flag(formData, "upsellsEnabled"), offers: upsells.config },
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message || "Those conversion rules are not valid." };
  return { ok: true, config: parsed.data };
}

export function analyticsConfigFromForm(formData: FormData): FormResult<AnalyticsConfig> {
  const parsed = analyticsConfigSchema.safeParse({
    ga4MeasurementId: text(formData, "ga4MeasurementId"),
    metaPixelId: text(formData, "metaPixelId"),
    tiktokPixelId: text(formData, "tiktokPixelId"),
    privacyPolicyPath: text(formData, "privacyPolicyPath") || "/policies/privacy",
    requireConsentForAnalytics: flag(formData, "requireConsentForAnalytics"),
    bannerText: text(formData, "bannerText"),
  });
  if (!parsed.success) return { ok: false, error: "Check the measurement ids and privacy policy link." };
  return { ok: true, config: parsed.data };
}

export function suppliersConfigFromForm(formData: FormData): FormResult<SuppliersConfig> {
  const parsed = suppliersConfigSchema.safeParse({
    activeAdapter: text(formData, "activeAdapter") || "cj",
    manualNotifyEmail: text(formData, "manualNotifyEmail"),
    aliexpressAppKey: text(formData, "aliexpressAppKey"),
    aliexpressAppSecret: text(formData, "aliexpressAppSecret"),
  });
  if (!parsed.success) return { ok: false, error: "Choose a supported supplier adapter." };
  return { ok: true, config: parsed.data };
}

export function aliexpressConfigFromForm(formData: FormData): FormResult<AliExpressModuleConfig> {
  const parsed = aliexpressModuleConfigSchema.safeParse({
    appKey: text(formData, "appKey"),
    appSecret: text(formData, "appSecret"),
    accessToken: text(formData, "accessToken"),
    refreshToken: text(formData, "refreshToken"),
    targetCurrency: (text(formData, "targetCurrency") || "USD").toUpperCase(),
    targetLanguage: (text(formData, "targetLanguage") || "EN").toUpperCase(),
  });
  if (!parsed.success) return { ok: false, error: "Check the AliExpress currency (3-letter code) and language." };
  return { ok: true, config: parsed.data };
}

export function printfulConfigFromForm(formData: FormData): FormResult<PrintfulModuleConfig> {
  const parsed = printfulModuleConfigSchema.safeParse({
    apiToken: text(formData, "apiToken"),
    storeId: text(formData, "storeId"),
    autoConfirm: flag(formData, "autoConfirm"),
    defaultPrintFileUrl: text(formData, "defaultPrintFileUrl"),
  });
  if (!parsed.success) return { ok: false, error: "Check the Printful settings." };
  return { ok: true, config: parsed.data };
}

export function printifyConfigFromForm(formData: FormData): FormResult<PrintifyModuleConfig> {
  const parsed = printifyModuleConfigSchema.safeParse({
    apiToken: text(formData, "apiToken"),
    shopId: text(formData, "shopId"),
    sendToProduction: flag(formData, "sendToProduction"),
    defaultPrintFileUrl: text(formData, "defaultPrintFileUrl"),
  });
  if (!parsed.success) return { ok: false, error: "Check the Printify settings." };
  return { ok: true, config: parsed.data };
}

export function gelatoConfigFromForm(formData: FormData): FormResult<GelatoModuleConfig> {
  const parsed = gelatoModuleConfigSchema.safeParse({
    apiKey: text(formData, "apiKey"),
    orderType: text(formData, "orderType") === "order" ? "order" : "draft",
    shipmentMethodUid: text(formData, "shipmentMethodUid") || "normal",
    defaultPrintFileUrl: text(formData, "defaultPrintFileUrl"),
  });
  if (!parsed.success) return { ok: false, error: "Check the Gelato settings." };
  return { ok: true, config: parsed.data };
}

export function configFromForm(moduleId: string, formData: FormData): FormResult<Record<string, unknown>> {
  const parsed =
    moduleId === "google-merchant" ? googleConfigFromForm(formData)
    : moduleId === "social-feeds" ? socialConfigFromForm(formData)
    : moduleId === "conversion" ? conversionConfigFromForm(formData)
    : moduleId === "analytics-compliance" ? analyticsConfigFromForm(formData)
    : moduleId === "suppliers" ? suppliersConfigFromForm(formData)
    : moduleId === "supplier-aliexpress" ? aliexpressConfigFromForm(formData)
    : moduleId === "supplier-printful" ? printfulConfigFromForm(formData)
    : moduleId === "supplier-printify" ? printifyConfigFromForm(formData)
    : moduleId === "supplier-gelato" ? gelatoConfigFromForm(formData)
    : { ok: false as const, error: "Unknown module." };
  if (!parsed.ok) return parsed;
  return { ok: true, config: parsed.config as Record<string, unknown> };
}

function parseTiers(value: string): FormResult<{ minQuantity: number; percentOff: number }[]> {
  const tiers = value.split(",").map((part) => part.trim()).filter(Boolean).map((part) => {
    const [qty, percent] = part.split(":").map((piece) => piece.trim());
    return { minQuantity: Number(qty), percentOff: Number(percent) };
  });
  if (tiers.some((tier) => !Number.isInteger(tier.minQuantity) || !Number.isFinite(tier.percentOff))) {
    return { ok: false, error: "Quantity breaks use pairs like 2:10, 3:15." };
  }
  return { ok: true, config: tiers };
}

function parseBundles(value: string): FormResult<{ id: string; title: string; variantIds: string[]; percentOff: number }[]> {
  const lines = value.split("\n").map((line) => line.trim()).filter(Boolean);
  const offers = [];
  for (const line of lines) {
    const [id, title, variants, percent] = line.split("|").map((part) => part.trim());
    if (!id || !title || !variants || percent == null) return { ok: false, error: "Bundles use id|title|variant-a,variant-b|10 on each line." };
    offers.push({ id, title, variantIds: variants.split(",").map((id) => id.trim()).filter(Boolean), percentOff: Number(percent) });
  }
  return { ok: true, config: offers };
}

function parseUpsells(value: string): FormResult<{ id: string; variantId: string; headline: string; percentOff: number }[]> {
  const lines = value.split("\n").map((line) => line.trim()).filter(Boolean);
  const offers = [];
  for (const line of lines) {
    const [id, variantId, headline, percent] = line.split("|").map((part) => part.trim());
    if (!id || !variantId || !headline || percent == null) return { ok: false, error: "Upsells use id|variantId|headline|5 on each line." };
    offers.push({ id, variantId, headline, percentOff: Number(percent) });
  }
  return { ok: true, config: offers };
}

export function tiersToField(tiers: { minQuantity: number; percentOff: number }[]): string {
  return tiers.map((tier) => `${tier.minQuantity}:${tier.percentOff}`).join(", ");
}

export function bundlesToField(offers: { id: string; title: string; variantIds: string[]; percentOff: number }[]): string {
  return offers.map((offer) => `${offer.id}|${offer.title}|${offer.variantIds.join(",")}|${offer.percentOff}`).join("\n");
}

export function upsellsToField(offers: { id: string; variantId: string; headline: string; percentOff: number }[]): string {
  return offers.map((offer) => `${offer.id}|${offer.variantId}|${offer.headline}|${offer.percentOff}`).join("\n");
}
