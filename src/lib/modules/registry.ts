import { analyticsModule } from "./analytics/config";
import { conversionModule } from "./conversion/config";
import { googleMerchantModule } from "./google-merchant/config";
import { socialFeedsModule } from "./social-feeds/config";
import { suppliersModule } from "./suppliers/config";
import {
  supplierAliExpressModule,
  supplierGelatoModule,
  supplierPrintfulModule,
  supplierPrintifyModule,
} from "./suppliers/connectors";
import type { ModuleDefinition } from "./types";

const MODULES: ModuleDefinition[] = [
  googleMerchantModule,
  socialFeedsModule,
  conversionModule,
  analyticsModule,
  suppliersModule,
  supplierAliExpressModule,
  supplierPrintfulModule,
  supplierPrintifyModule,
  supplierGelatoModule,
];

export function listModules(): ModuleDefinition[] {
  return MODULES;
}

export function getModule(id: string): ModuleDefinition | null {
  return MODULES.find((module) => module.id === id) ?? null;
}

export function defaultModuleConfig(id: string): Record<string, unknown> {
  const module = getModule(id);
  if (!module) throw new Error(`Unknown module "${id}".`);
  return module.configSchema.parse({}) as Record<string, unknown>;
}
