import { z } from "zod";
import { PROVIDER_IDS, type ProviderId } from "./providers";

export const QUICK_SETUP_MODULE = "quick-setup";
export const QUICK_SETUP_COOKIE = "sm_quick_setup";

export const quickConfigSchema = z.object({
  origin: z.literal("quick-setup"),
  provider: z.enum(PROVIDER_IDS),
  model: z.string().max(120),
  keyCipher: z.string().max(8000).default(""),
  description: z.string().max(600).default(""),
  shopName: z.string().max(80).default(""),
  country: z.string().max(2).default(""),
  currency: z.string().max(3).default("USD"),
  look: z.string().max(40).default("linen"),
  heroHeadline: z.string().max(140).default(""),
  heroSub: z.string().max(400).default(""),
  about: z.string().max(1000).default(""),
  generatedAt: z.string().max(40).default(""),
  bound: z.boolean().default(false),
});

export type QuickConfig = z.infer<typeof quickConfigSchema>;

export function emptyConfig(provider: ProviderId, model: string, keyCipher: string): QuickConfig {
  return quickConfigSchema.parse({
    origin: "quick-setup",
    provider,
    model,
    keyCipher,
  });
}

export function parseQuickConfig(raw: unknown): QuickConfig | null {
  const parsed = quickConfigSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/** Fields that are safe to send to the browser. The cipher is omitted. */
export type QuickPublicState = {
  configured: boolean;
  provider: ProviderId | null;
  model: string | null;
  description: string;
  shopName: string;
  country: string;
  currency: string;
  look: string;
  generated: boolean;
  previewHref: string | null;
  bound: boolean;
};

export function publicState(config: QuickConfig | null, previewHref: string | null): QuickPublicState {
  if (!config || !config.keyCipher) {
    return {
      configured: false,
      provider: config?.provider ?? null,
      model: config?.model ?? null,
      description: config?.description ?? "",
      shopName: config?.shopName ?? "",
      country: config?.country ?? "",
      currency: config?.currency || "USD",
      look: config?.look || "linen",
      generated: Boolean(config?.generatedAt),
      previewHref,
      bound: Boolean(config?.bound),
    };
  }
  return {
    configured: true,
    provider: config.provider,
    model: config.model,
    description: config.description,
    shopName: config.shopName,
    country: config.country,
    currency: config.currency,
    look: config.look,
    generated: Boolean(config.generatedAt && config.heroHeadline),
    previewHref,
    bound: config.bound,
  };
}
