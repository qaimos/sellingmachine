import { readModuleConfig } from "../modules/state";
import {
  aliexpressModuleConfigSchema,
  gelatoModuleConfigSchema,
  printfulModuleConfigSchema,
  printifyModuleConfigSchema,
} from "../modules/suppliers/connectors";
import { suppliersConfigSchema } from "../modules/suppliers/config";

const CONNECTOR_MODULE_IDS: Record<string, string> = {
  aliexpress: "supplier-aliexpress",
  printful: "supplier-printful",
  printify: "supplier-printify",
  gelato: "supplier-gelato",
};

/**
 * Merges a store's saved module credentials (when the module is enabled) on top of
 * environment variables so every connector can be configured either in Admin -> Modules
 * or via environment variables.
 */
export async function supplierEnvForStore(
  storeId: string,
  connectorId: string,
  baseEnv: Record<string, string | undefined> = process.env,
): Promise<Record<string, string | undefined>> {
  const env: Record<string, string | undefined> = { ...baseEnv };
  const moduleId = CONNECTOR_MODULE_IDS[connectorId];
  if (!moduleId) return env;

  const state = await readModuleConfig(storeId, moduleId).catch(() => null);
  const raw = state?.enabled ? state.config : null;

  if (connectorId === "aliexpress") {
    if (raw) {
      const cfg = aliexpressModuleConfigSchema.parse(raw);
      if (cfg.appKey) env.ALIEXPRESS_APP_KEY = cfg.appKey;
      if (cfg.appSecret) env.ALIEXPRESS_APP_SECRET = cfg.appSecret;
      if (cfg.accessToken) env.ALIEXPRESS_ACCESS_TOKEN = cfg.accessToken;
      if (cfg.refreshToken) env.ALIEXPRESS_REFRESH_TOKEN = cfg.refreshToken;
      if (cfg.targetCurrency) env.ALIEXPRESS_TARGET_CURRENCY = cfg.targetCurrency;
      if (cfg.targetLanguage) env.ALIEXPRESS_TARGET_LANGUAGE = cfg.targetLanguage;
    }
    if (!env.ALIEXPRESS_APP_KEY || !env.ALIEXPRESS_APP_SECRET) {
      const legacyState = await readModuleConfig(storeId, "suppliers").catch(() => null);
      if (legacyState?.enabled) {
        const legacy = suppliersConfigSchema.parse(legacyState.config);
        if (!env.ALIEXPRESS_APP_KEY && legacy.aliexpressAppKey) env.ALIEXPRESS_APP_KEY = legacy.aliexpressAppKey;
        if (!env.ALIEXPRESS_APP_SECRET && legacy.aliexpressAppSecret) env.ALIEXPRESS_APP_SECRET = legacy.aliexpressAppSecret;
      }
    }
    return env;
  }

  if (connectorId === "printful" && raw) {
    const cfg = printfulModuleConfigSchema.parse(raw);
    if (cfg.apiToken) env.PRINTFUL_API_TOKEN = cfg.apiToken;
    if (cfg.storeId) env.PRINTFUL_STORE_ID = cfg.storeId;
    env.PRINTFUL_AUTO_CONFIRM = cfg.autoConfirm ? "true" : "false";
    if (cfg.defaultPrintFileUrl) env.PRINTFUL_DEFAULT_PRINT_FILE_URL = cfg.defaultPrintFileUrl;
    return env;
  }

  if (connectorId === "printify" && raw) {
    const cfg = printifyModuleConfigSchema.parse(raw);
    if (cfg.apiToken) env.PRINTIFY_API_TOKEN = cfg.apiToken;
    if (cfg.shopId) env.PRINTIFY_SHOP_ID = cfg.shopId;
    env.PRINTIFY_SEND_TO_PRODUCTION = cfg.sendToProduction ? "true" : "false";
    if (cfg.defaultPrintFileUrl) env.PRINTIFY_DEFAULT_PRINT_FILE_URL = cfg.defaultPrintFileUrl;
    return env;
  }

  if (connectorId === "gelato" && raw) {
    const cfg = gelatoModuleConfigSchema.parse(raw);
    if (cfg.apiKey) env.GELATO_API_KEY = cfg.apiKey;
    env.GELATO_ORDER_TYPE = cfg.orderType;
    if (cfg.shipmentMethodUid) env.GELATO_SHIPMENT_METHOD_UID = cfg.shipmentMethodUid;
    if (cfg.defaultPrintFileUrl) env.GELATO_DEFAULT_PRINT_FILE_URL = cfg.defaultPrintFileUrl;
    return env;
  }

  return env;
}
