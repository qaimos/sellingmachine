/**
 * Storefront design presets.
 *
 * A design combines a colour palette, a typography pairing and surface styling
 * (corner radius, button shape). The choice is stored per store in the existing
 * StoreModule table (moduleId "storefront-theme"), so no schema change is needed.
 * A store with no saved choice renders exactly as before.
 */

export const STOREFRONT_THEME_MODULE = "storefront-theme";
export const DEFAULT_THEME_ID = "default";

export type ThemeFont = "outfit" | "fraunces" | "dm-sans" | "space-grotesk" | "libre-baskerville" | "lora";

export type StorefrontTheme = {
  id: string;
  name: string;
  note: string;
  background: string;
  ink: string;
  accent: string;
  /** Text on accent surfaces (announcement bar, primary button). */
  accentInk: string;
  card: string;
  soft: string;
  line: string;
  muted: string;
  display: ThemeFont;
  body: ThemeFont;
  headingWeight: number;
  radius: string;
  buttonRadius: string;
};

export const FONT_STACKS: Record<ThemeFont, string> = {
  outfit: 'var(--font-body), "Avenir Next", system-ui, sans-serif',
  fraunces: 'var(--font-display), Georgia, serif',
  "dm-sans": 'var(--font-dm-sans), "Avenir Next", system-ui, sans-serif',
  "space-grotesk": 'var(--font-space-grotesk), "Avenir Next", system-ui, sans-serif',
  "libre-baskerville": 'var(--font-libre-baskerville), Georgia, "Times New Roman", serif',
  lora: 'var(--font-lora), Georgia, serif',
};

export const STOREFRONT_THEMES: StorefrontTheme[] = [
  {
    id: "atelier",
    name: "Atelier",
    note: "Editorial serif on warm cream with burgundy",
    background: "#f6f1e8",
    ink: "#241c18",
    accent: "#7a2e3a",
    accentInk: "#ffffff",
    card: "#fffdf9",
    soft: "#ece3d4",
    line: "#e0d5c3",
    muted: "#6d6157",
    display: "fraunces",
    body: "outfit",
    headingWeight: 520,
    radius: "14px",
    buttonRadius: "999px",
  },
  {
    id: "harbor",
    name: "Harbor",
    note: "Clean geometric sans, cool grey and deep teal",
    background: "#f3f6f6",
    ink: "#1b2a2e",
    accent: "#0f5f66",
    accentInk: "#ffffff",
    card: "#ffffff",
    soft: "#e4ecec",
    line: "#d5e0e0",
    muted: "#56686c",
    display: "space-grotesk",
    body: "dm-sans",
    headingWeight: 600,
    radius: "8px",
    buttonRadius: "8px",
  },
  {
    id: "orchard",
    name: "Orchard",
    note: "Soft sage, rounded cards, friendly serif headings",
    background: "#f3f6ef",
    ink: "#1e2a1c",
    accent: "#3d6b3a",
    accentInk: "#ffffff",
    card: "#ffffff",
    soft: "#e5ecdd",
    line: "#d6e0cc",
    muted: "#5b6856",
    display: "lora",
    body: "dm-sans",
    headingWeight: 600,
    radius: "20px",
    buttonRadius: "999px",
  },
  {
    id: "gallery",
    name: "Gallery",
    note: "Sharp corners, monochrome, classic Baskerville",
    background: "#f7f7f5",
    ink: "#141414",
    accent: "#1f1f1f",
    accentInk: "#ffffff",
    card: "#ffffff",
    soft: "#ececea",
    line: "#dcdcd8",
    muted: "#5f5f5c",
    display: "libre-baskerville",
    body: "outfit",
    headingWeight: 400,
    radius: "2px",
    buttonRadius: "2px",
  },
  {
    id: "bloom",
    name: "Bloom",
    note: "Blush paper, plum accent, soft rounded serif",
    background: "#fbf4f2",
    ink: "#2a1c22",
    accent: "#8d3d5b",
    accentInk: "#ffffff",
    card: "#ffffff",
    soft: "#f3e3e0",
    line: "#ead6d3",
    muted: "#755f67",
    display: "fraunces",
    body: "outfit",
    headingWeight: 500,
    radius: "18px",
    buttonRadius: "999px",
  },
  {
    id: "studio",
    name: "Studio",
    note: "Warm stone, compact sans, squared buttons",
    background: "#f3efe8",
    ink: "#1c1917",
    accent: "#9a3412",
    accentInk: "#ffffff",
    card: "#fffdfa",
    soft: "#e8e1d5",
    line: "#dcd3c4",
    muted: "#665e54",
    display: "space-grotesk",
    body: "dm-sans",
    headingWeight: 600,
    radius: "6px",
    buttonRadius: "6px",
  },
];

export function themeById(id: unknown): StorefrontTheme | null {
  if (typeof id !== "string") return null;
  return STOREFRONT_THEMES.find((theme) => theme.id === id) ?? null;
}

export function isThemeChoice(id: unknown): id is string {
  return id === DEFAULT_THEME_ID || themeById(id) !== null;
}

export type ThemeColours = { background: string; ink: string; accent: string };

export type StoredThemeChoice = {
  /** A design id, or "default" for the original styling. */
  theme: string;
  /** Colours from before the first design was applied, restored by "Store default". */
  previous?: ThemeColours;
};

const HEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

function colours(value: unknown): ThemeColours | undefined {
  if (!value || typeof value !== "object") return undefined;
  const source = value as Record<string, unknown>;
  const { background, ink, accent } = source;
  if (typeof background !== "string" || typeof ink !== "string" || typeof accent !== "string") return undefined;
  if (!HEX.test(background) || !HEX.test(ink) || !HEX.test(accent)) return undefined;
  return { background, ink, accent };
}

export function parseStoredTheme(raw: string | null | undefined): StoredThemeChoice | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object" || !isThemeChoice(parsed.theme)) return null;
    const previous = colours(parsed.previous);
    return previous ? { theme: parsed.theme, previous } : { theme: parsed.theme };
  } catch {
    return null;
  }
}

/**
 * Which design a store renders with.
 * - A saved "storefront-theme" choice wins. "default" means the original styling.
 * - Otherwise a Quick setup shop that picked a design look gets that design.
 * - Otherwise none, and the storefront is unchanged.
 */
export function resolveThemeId(input: { stored: StoredThemeChoice | null; quickLook?: string | null }): string | null {
  if (input.stored) return themeById(input.stored.theme)?.id ?? null;
  return themeById(input.quickLook)?.id ?? null;
}

/** CSS variables for a design, applied on the storefront wrapper. */
export function themeStyle(theme: StorefrontTheme): Record<string, string> {
  return {
    "--paper": theme.background,
    "--ink": theme.ink,
    "--accent": theme.accent,
    "--accent-ink": theme.accentInk,
    "--card": theme.card,
    "--soft": theme.soft,
    "--line": theme.line,
    "--muted": theme.muted,
    "--display": FONT_STACKS[theme.display],
    "--sf-body": FONT_STACKS[theme.body],
    "--sf-heading-weight": String(theme.headingWeight),
    "--radius": theme.radius,
    "--btn-radius": theme.buttonRadius,
  };
}

export function themeClass(theme: StorefrontTheme | null): string | undefined {
  return theme ? `sf-theme sf-theme-${theme.id}` : undefined;
}
