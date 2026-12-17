import type { Store } from "@prisma/client";
import { db } from "../db";
import { isProtectedStore } from "./access";
import { parseQuickConfig, QUICK_SETUP_MODULE } from "./config";
import { countryByCode } from "./countries";
import { readConfigJson } from "../modules/secrets";
import { productInclude } from "../store/current";

export type QuickPresentation = {
  heroHeadline: string;
  heroSub: string;
  about: string;
  look: string;
  country: string;
  countryName: string;
  currency: string;
};

/** Public copy only. The stored key never leaves this function. */
export function presentationFromConfig(raw: unknown): QuickPresentation | null {
  const config = parseQuickConfig(raw);
  if (!config || config.origin !== "quick-setup" || !config.generatedAt || !config.heroHeadline) return null;
  const country = countryByCode(config.country);
  return {
    heroHeadline: config.heroHeadline,
    heroSub: config.heroSub,
    about: config.about,
    look: config.look,
    country: config.country,
    countryName: country?.name ?? config.country,
    currency: config.currency,
  };
}

export async function readQuickSetupPresentation(storeId: string): Promise<QuickPresentation | null> {
  try {
    const row = await db().storeModule.findUnique({
      where: { storeId_moduleId: { storeId, moduleId: QUICK_SETUP_MODULE } },
    });
    if (!row?.enabled) return null;
    return presentationFromConfig(readConfigJson(row.configJson));
  } catch {
    return null;
  }
}

export async function quickSetupDraftOnly(storeId: string): Promise<boolean> {
  const presentation = await readQuickSetupPresentation(storeId);
  if (!presentation) return false;
  try {
    const active = await db().product.count({ where: { storeId, status: "active" } });
    return active === 0;
  } catch {
    return false;
  }
}

export async function findQuickDraft(storeId: string, slug: string) {
  const presentation = await readQuickSetupPresentation(storeId);
  if (!presentation) return null;
  try {
    return await db().product.findFirst({
      where: { storeId, slug, status: "draft", supplierConnector: "quick-setup" },
      include: productInclude,
    });
  } catch {
    return null;
  }
}

export async function listQuickDrafts(storeId: string, collectionSlug?: string) {
  const presentation = await readQuickSetupPresentation(storeId);
  if (!presentation) return [];
  try {
    return await db().product.findMany({
      where: {
        storeId,
        status: "draft",
        supplierConnector: "quick-setup",
        ...(collectionSlug ? { collections: { some: { collection: { slug: collectionSlug } } } } : {}),
      },
      include: productInclude,
      orderBy: { title: "asc" },
    });
  } catch {
    return [];
  }
}

export async function loadQuickStore(slug: string): Promise<{ store: Store; presentation: QuickPresentation } | null> {
  try {
    const store = await db().store.findUnique({ where: { slug } });
    if (!store || isProtectedStore(store)) return null;
    const presentation = await readQuickSetupPresentation(store.id);
    if (!presentation) return null;
    return { store, presentation };
  } catch {
    return null;
  }
}
