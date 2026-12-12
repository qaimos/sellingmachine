import type { ZodTypeAny } from "zod";

export type ModuleCategory = "feeds" | "conversion" | "analytics" | "suppliers";

export type ModuleRoute = {
  method: "GET" | "POST";
  path: string;
  description: string;
};

export type ModuleHooks = {
  routes: ModuleRoute[];
  cron?: { path: string; description: string };
};

export type ModuleDefinition = {
  id: string;
  name: string;
  category: ModuleCategory;
  description: string;
  defaultEnabled: boolean;
  configSchema: ZodTypeAny;
  secretFields: string[];
  hooks: ModuleHooks;
};

export function defineModule(definition: ModuleDefinition): ModuleDefinition {
  return definition;
}
