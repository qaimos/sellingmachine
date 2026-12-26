import { Prisma } from "@prisma/client";
import { db } from "../db";
import { QUICK_SETUP_MODULE } from "../quick-setup/config";
import {
  DEFAULT_THEME_ID,
  STOREFRONT_THEME_MODULE,
  parseStoredTheme,
  resolveThemeId,
  themeById,
  type StoredThemeChoice,
  type StorefrontTheme,
  type ThemeColours,
} from "./themes";

function missingTable(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && (error.code === "P2021" || error.code === "P2022");
}

async function readChoiceRow(storeId: string): Promise<StoredThemeChoice | null> {
  const row = await db().storeModule.findUnique({
    where: { storeId_moduleId: { storeId, moduleId: STOREFRONT_THEME_MODULE } },
  });
  return row ? parseStoredTheme(row.configJson) : null;
}

async function readQuickLook(storeId: string): Promise<string | null> {
  const row = await db().storeModule.findUnique({
    where: { storeId_moduleId: { storeId, moduleId: QUICK_SETUP_MODULE } },
  });
  if (!row?.enabled) return null;
  try {
    const parsed = JSON.parse(row.configJson) as { origin?: unknown; look?: unknown };
    return parsed?.origin === "quick-setup" && typeof parsed.look === "string" ? parsed.look : null;
  } catch {
    return null;
  }
}

/** The design a store renders with, or null for the original styling. Never throws. */
export async function readStorefrontTheme(storeId: string): Promise<StorefrontTheme | null> {
  if (!process.env.DATABASE_URL) return null;
  try {
    const stored = await readChoiceRow(storeId);
    const quickLook = stored ? null : await readQuickLook(storeId);
    return themeById(resolveThemeId({ stored, quickLook }));
  } catch (error) {
    if (!missingTable(error)) console.error(error);
    return null;
  }
}

/** The saved choice id for the admin picker: a design id, or "default". */
export async function readThemeChoiceId(storeId: string): Promise<string> {
  try {
    const stored = await readChoiceRow(storeId);
    const quickLook = stored ? null : await readQuickLook(storeId);
    return resolveThemeId({ stored, quickLook }) ?? DEFAULT_THEME_ID;
  } catch {
    return DEFAULT_THEME_ID;
  }
}

async function writeChoice(storeId: string, choice: StoredThemeChoice): Promise<void> {
  const configJson = JSON.stringify(choice);
  await db().storeModule.upsert({
    where: { storeId_moduleId: { storeId, moduleId: STOREFRONT_THEME_MODULE } },
    create: { storeId, moduleId: STOREFRONT_THEME_MODULE, enabled: true, configJson },
    update: { enabled: true, configJson },
  });
}

/**
 * Apply a design from Admin Settings. Applying a design also sets the store's
 * three theme colours to the design palette. The colours from before the first
 * design are remembered, and "Store default" restores them and the original styling.
 */
export async function applyThemeChoice(
  store: { id: string; themeBackground: string; themeInk: string; themeAccent: string },
  choiceId: string,
): Promise<void> {
  const existing = await readChoiceRow(store.id).catch(() => null);
  const current: ThemeColours = { background: store.themeBackground, ink: store.themeInk, accent: store.themeAccent };
  const design = themeById(choiceId);
  if (design) {
    const activeDesign = existing ? themeById(existing.theme) : null;
    const previous = existing?.previous ?? (activeDesign ? undefined : current);
    await db().store.update({
      where: { id: store.id },
      data: { themeBackground: design.background, themeInk: design.ink, themeAccent: design.accent },
    });
    await writeChoice(store.id, previous ? { theme: design.id, previous } : { theme: design.id });
    return;
  }
  if (choiceId !== DEFAULT_THEME_ID) throw new Error("Unknown storefront theme.");
  if (existing?.previous && themeById(existing.theme)) {
    await db().store.update({
      where: { id: store.id },
      data: {
        themeBackground: existing.previous.background,
        themeInk: existing.previous.ink,
        themeAccent: existing.previous.accent,
      },
    });
  }
  await writeChoice(store.id, { theme: DEFAULT_THEME_ID });
}

/** Record the design chosen in Quick setup. Classic looks record "default". */
export async function saveQuickSetupTheme(storeId: string, look: string): Promise<void> {
  const design = themeById(look);
  try {
    await writeChoice(storeId, { theme: design ? design.id : DEFAULT_THEME_ID });
  } catch (error) {
    if (!missingTable(error)) throw error;
  }
}
