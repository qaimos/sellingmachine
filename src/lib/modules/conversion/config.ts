import { z } from "zod";
import { defineModule } from "../types";

const percent = z.number().min(0).max(90);
const idField = z.string().trim().min(1).max(40);

const tierSchema = z.object({
  minQuantity: z.number().int().min(2).max(100),
  percentOff: percent,
});

const bundleSchema = z.object({
  id: idField,
  title: z.string().trim().min(1).max(80),
  variantIds: z.array(z.string().trim().min(1)).min(2).max(8),
  percentOff: percent,
});

const upsellSchema = z.object({
  id: idField,
  variantId: z.string().trim().min(1).max(80),
  headline: z.string().trim().min(1).max(120),
  percentOff: percent.default(0),
});

export const conversionConfigSchema = z.object({
  quantityBreaks: z
    .object({
      enabled: z.boolean().default(false),
      tiers: z.array(tierSchema).max(5).default([]),
    })
    .default({ enabled: false, tiers: [] }),
  bundles: z
    .object({
      enabled: z.boolean().default(false),
      offers: z.array(bundleSchema).max(20).default([]),
    })
    .default({ enabled: false, offers: [] }),
  upsells: z
    .object({
      enabled: z.boolean().default(false),
      offers: z.array(upsellSchema).max(12).default([]),
    })
    .default({ enabled: false, offers: [] }),
});

export type ConversionConfig = z.infer<typeof conversionConfigSchema>;

export const conversionModule = defineModule({
  id: "conversion",
  name: "Quantity breaks, bundles, and upsells",
  category: "conversion",
  description: "Optional cart pricing. Quantity breaks, bundles, and upsells each stay off until you enable that rule. List prices are unchanged until then.",
  defaultEnabled: false,
  configSchema: conversionConfigSchema,
  secretFields: [],
  hooks: { routes: [] },
});

export function conversionRulesEnabled(config: ConversionConfig): boolean {
  return config.quantityBreaks.enabled || config.bundles.enabled || config.upsells.enabled;
}
