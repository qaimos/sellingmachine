import { z } from "zod";
import { defineModule } from "../types";

export const analyticsConfigSchema = z.object({
  ga4MeasurementId: z.string().trim().max(40).default(""),
  metaPixelId: z.string().trim().max(32).default(""),
  tiktokPixelId: z.string().trim().max(40).default(""),
  privacyPolicyPath: z.string().trim().max(200).default("/policies/privacy"),
  requireConsentForAnalytics: z.boolean().default(true),
  bannerText: z
    .string()
    .trim()
    .max(400)
    .default("We use optional analytics and marketing cookies only if you accept."),
});

export type AnalyticsConfig = z.infer<typeof analyticsConfigSchema>;

export const analyticsModule = defineModule({
  id: "analytics-compliance",
  name: "Analytics and consent",
  category: "analytics",
  description: "Per-store GA4, Meta Pixel, and TikTok Pixel. Marketing pixels load only after the shopper accepts the cookie banner.",
  defaultEnabled: false,
  configSchema: analyticsConfigSchema,
  secretFields: [],
  hooks: { routes: [] },
});
