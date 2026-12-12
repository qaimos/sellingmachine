import { getModule, listModules } from "./registry";
import { publicConfig, readConfigJson, scrubSecrets } from "./secrets";
import type { ModuleDefinition } from "./types";

export type StoredModuleRow = {
  enabled: boolean;
  configJson: string;
  updatedAt: Date;
  lastSyncAt: Date | null;
  lastStatus: string | null;
};

export type ProjectedModule = {
  id: string;
  name: string;
  category: ModuleDefinition["category"];
  description: string;
  defaultEnabled: boolean;
  enabled: boolean;
  config: Record<string, unknown>;
  secretsConfigured: Record<string, boolean>;
  updatedAt: string | null;
  lastSyncAt: string | null;
  lastStatus: string | null;
  hooks: ModuleDefinition["hooks"];
};

export function projectModule(module: ModuleDefinition, row: StoredModuleRow | null): ProjectedModule {
  const stored = row ? readConfigJson(row.configJson) : {};
  const parsed = module.configSchema.safeParse(stored);
  const config = (parsed.success ? parsed.data : module.configSchema.parse({})) as Record<string, unknown>;
  const redacted = publicConfig(config, module.secretFields);
  return {
    id: module.id,
    name: module.name,
    category: module.category,
    description: module.description,
    defaultEnabled: module.defaultEnabled,
    enabled: row ? row.enabled : module.defaultEnabled,
    config: scrubSecrets(redacted.config) as Record<string, unknown>,
    secretsConfigured: redacted.secretsConfigured,
    updatedAt: row ? row.updatedAt.toISOString() : null,
    lastSyncAt: row?.lastSyncAt ? row.lastSyncAt.toISOString() : null,
    lastStatus: row?.lastStatus ?? null,
    hooks: module.hooks,
  };
}

export function projectStoreModules(rows: ({ moduleId: string } & StoredModuleRow)[]): ProjectedModule[] {
  return listModules().map((module) => projectModule(module, rows.find((row) => row.moduleId === module.id) ?? null));
}

export function projectOne(moduleId: string, row: StoredModuleRow | null): ProjectedModule | null {
  const module = getModule(moduleId);
  if (!module) return null;
  return projectModule(module, row);
}
