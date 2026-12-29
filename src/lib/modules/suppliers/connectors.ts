import { z } from "zod";
import { defineModule } from "../types";

export const aliexpressModuleConfigSchema = z.object({
  appKey: z.string().trim().max(200).default(""),
  appSecret: z.string().max(500).default(""),
  accessToken: z.string().max(1000).default(""),
  refreshToken: z.string().max(1000).default(""),
  targetCurrency: z.string().trim().min(3).max(3).default("USD"),
  targetLanguage: z.string().trim().min(2).max(5).default("EN"),
});

export type AliExpressModuleConfig = z.infer<typeof aliexpressModuleConfigSchema>;

export const supplierAliExpressModule = defineModule({
  id: "supplier-aliexpress",
  name: "AliExpress Dropshipping",
  category: "suppliers",
  description: "AliExpress Open Platform dropshipping API (signed HMAC-SHA256 requests, product search/import, freight quotes, orders, and tracking). Free once your Drop Shipping app is approved.",
  defaultEnabled: false,
  configSchema: aliexpressModuleConfigSchema,
  secretFields: ["appSecret", "accessToken", "refreshToken"],
  hooks: { routes: [] },
});

export const printfulModuleConfigSchema = z.object({
  apiToken: z.string().max(1000).default(""),
  storeId: z.string().trim().max(100).default(""),
  autoConfirm: z.boolean().default(false),
  defaultPrintFileUrl: z.string().trim().max(1000).default(""),
});

export type PrintfulModuleConfig = z.infer<typeof printfulModuleConfigSchema>;

export const supplierPrintfulModule = defineModule({
  id: "supplier-printful",
  name: "Printful (Print-on-Demand)",
  category: "suppliers",
  description: "Printful API v1 catalog, shipping rates, order creation/confirmation, and shipment tracking. Free with no monthly fee; pay per fulfilled order.",
  defaultEnabled: false,
  configSchema: printfulModuleConfigSchema,
  secretFields: ["apiToken"],
  hooks: { routes: [] },
});

export const printifyModuleConfigSchema = z.object({
  apiToken: z.string().max(1000).default(""),
  shopId: z.string().trim().max(100).default(""),
  sendToProduction: z.boolean().default(false),
  defaultPrintFileUrl: z.string().trim().max(1000).default(""),
});

export type PrintifyModuleConfig = z.infer<typeof printifyModuleConfigSchema>;

export const supplierPrintifyModule = defineModule({
  id: "supplier-printify",
  name: "Printify (Print-on-Demand)",
  category: "suppliers",
  description: "Printify API v1 blueprints, print providers, shipping profiles, shop products, orders, and tracking. Free for up to 5 stores.",
  defaultEnabled: false,
  configSchema: printifyModuleConfigSchema,
  secretFields: ["apiToken"],
  hooks: { routes: [] },
});

export const gelatoModuleConfigSchema = z.object({
  apiKey: z.string().max(1000).default(""),
  orderType: z.enum(["draft", "order"]).default("draft"),
  shipmentMethodUid: z.string().trim().max(100).default("normal"),
  defaultPrintFileUrl: z.string().trim().max(1000).default(""),
});

export type GelatoModuleConfig = z.infer<typeof gelatoModuleConfigSchema>;

export const supplierGelatoModule = defineModule({
  id: "supplier-gelato",
  name: "Gelato (Print-on-Demand)",
  category: "suppliers",
  description: "Gelato Product API v3 and Order API v4 for global print-on-demand catalog, quotes, orders, and shipment tracking. Free to connect; pay only per order.",
  defaultEnabled: false,
  configSchema: gelatoModuleConfigSchema,
  secretFields: ["apiKey"],
  hooks: { routes: [] },
});
