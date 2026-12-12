import { z } from "zod";
import { defineModule } from "../types";

export const suppliersConfigSchema = z.object({
  activeAdapter: z.enum(["cj", "manual", "aliexpress"]).default("cj"),
  manualNotifyEmail: z.string().trim().max(200).default(""),
  aliexpressAppKey: z.string().trim().max(200).default(""),
  aliexpressAppSecret: z.string().max(500).default(""),
});

export type SuppliersConfig = z.infer<typeof suppliersConfigSchema>;

export const suppliersModule = defineModule({
  id: "suppliers",
  name: "Supplier adapters",
  category: "suppliers",
  description: "CJ Dropshipping, manual fulfillment, and an AliExpress adapter. Checkout keeps using the connector stored on each product.",
  defaultEnabled: true,
  configSchema: suppliersConfigSchema,
  secretFields: ["aliexpressAppSecret"],
  hooks: { routes: [] },
});
