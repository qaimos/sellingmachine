import { Prisma, type PrismaClient } from "@prisma/client";
import { db } from "../db";
import { getModule } from "./registry";
import { mergeSecretConfig, readConfigJson } from "./secrets";
import { projectModule, projectOne, projectStoreModules, type ProjectedModule, type StoredModuleRow } from "./present";

type ModuleRow = StoredModuleRow & { moduleId: string; configJson: string };

function table() {
  const client = db() as PrismaClient & { storeModule?: PrismaClient["storeModule"] };
  return client.storeModule ?? null;
}

function missingTable(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && (error.code === "P2021" || error.code === "P2022");
}

async function readRows(storeId: string): Promise<ModuleRow[]> {
  const storeModule = table();
  if (!storeModule) return [];
  try {
    return await storeModule.findMany({ where: { storeId } });
  } catch (error) {
    if (missingTable(error)) return [];
    throw error;
  }
}

export async function listModuleSnapshots(storeId: string): Promise<ProjectedModule[]> {
  return projectStoreModules(await readRows(storeId));
}

export async function getModuleSnapshot(storeId: string, moduleId: string): Promise<ProjectedModule | null> {
  const module = getModule(moduleId);
  if (!module) return null;
  const row = (await readRows(storeId)).find((item) => item.moduleId === moduleId) ?? null;
  return projectOne(moduleId, row);
}

/** Server-only config, including saved secrets. Do not send this to the browser. */
export async function readModuleConfig(storeId: string, moduleId: string): Promise<{ enabled: boolean; config: Record<string, unknown> } | null> {
  const module = getModule(moduleId);
  if (!module) return null;
  const row = (await readRows(storeId)).find((item) => item.moduleId === moduleId) ?? null;
  const parsed = module.configSchema.safeParse(row ? readConfigJson(row.configJson) : {});
  return {
    enabled: row ? row.enabled : module.defaultEnabled,
    config: (parsed.success ? parsed.data : module.configSchema.parse({})) as Record<string, unknown>,
  };
}

export async function saveModuleSettings(
  storeId: string,
  moduleId: string,
  input: { enabled: boolean; config: Record<string, unknown> },
): Promise<ProjectedModule> {
  const module = getModule(moduleId);
  if (!module) throw new Error(`Unknown module "${moduleId}".`);
  const storeModule = table();
  if (!storeModule) throw new Error("Module storage is not available. Run prisma db push.");
  const existing = (await readRows(storeId)).find((item) => item.moduleId === moduleId);
  const merged = mergeSecretConfig(readConfigJson(existing?.configJson), input.config, module.secretFields);
  const parsed = module.configSchema.safeParse(merged);
  if (!parsed.success) {
    const path = parsed.error.issues[0]?.path.join(".") ?? "";
    if (module.secretFields.some((field) => path.includes(field))) throw new Error("A secret field is invalid.");
    throw new Error(parsed.error.issues[0]?.message || "Invalid module settings.");
  }
  const row = await storeModule.upsert({
    where: { storeId_moduleId: { storeId, moduleId } },
    create: { storeId, moduleId, enabled: input.enabled, configJson: JSON.stringify(parsed.data) },
    update: { enabled: input.enabled, configJson: JSON.stringify(parsed.data) },
  });
  return projectModule(module, row);
}

export async function setModuleEnabled(storeId: string, moduleId: string, enabled: boolean): Promise<ProjectedModule> {
  const module = getModule(moduleId);
  if (!module) throw new Error(`Unknown module "${moduleId}".`);
  const existing = (await readRows(storeId)).find((item) => item.moduleId === moduleId);
  return saveModuleSettings(storeId, moduleId, {
    enabled,
    config: readConfigJson(existing?.configJson),
  });
}

export async function recordModuleSync(storeId: string, moduleId: string, input: { at: Date; status: string }): Promise<void> {
  const module = getModule(moduleId);
  if (!module) return;
  const storeModule = table();
  if (!storeModule) return;
  const status = input.status.slice(0, 4000);
  try {
    await storeModule.upsert({
      where: { storeId_moduleId: { storeId, moduleId } },
      create: { storeId, moduleId, enabled: module.defaultEnabled, configJson: "{}", lastSyncAt: input.at, lastStatus: status },
      update: { lastSyncAt: input.at, lastStatus: status },
    });
  } catch (error) {
    if (missingTable(error)) return;
    throw error;
  }
}
