import { describe, expect, it } from "vitest";
import {
  DEFAULT_THEME_ID,
  STOREFRONT_THEMES,
  isThemeChoice,
  parseStoredTheme,
  resolveThemeId,
  themeById,
  themeClass,
  themeStyle,
} from "./themes";
import { LOOKS, lookById } from "../quick-setup/presets";

const HEX = /^#[0-9a-f]{6}$/;

function luminance(hex: string): number {
  const channel = (value: number) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const r = channel(parseInt(hex.slice(1, 3), 16));
  const g = channel(parseInt(hex.slice(3, 5), 16));
  const b = channel(parseInt(hex.slice(5, 7), 16));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe("storefront design presets", () => {
  it("ships six distinct designs with valid palettes", () => {
    expect(STOREFRONT_THEMES.map((theme) => theme.id)).toEqual(["atelier", "harbor", "orchard", "gallery", "bloom", "studio"]);
    expect(new Set(STOREFRONT_THEMES.map((theme) => theme.id)).size).toBe(STOREFRONT_THEMES.length);
    for (const theme of STOREFRONT_THEMES) {
      for (const colour of [theme.background, theme.ink, theme.accent, theme.accentInk, theme.card, theme.soft, theme.line, theme.muted]) {
        expect(colour).toMatch(HEX);
      }
      expect(theme.id).not.toBe(DEFAULT_THEME_ID);
    }
  });

  it("keeps text readable on every design", () => {
    for (const theme of STOREFRONT_THEMES) {
      expect(contrast(theme.ink, theme.background), theme.id).toBeGreaterThanOrEqual(7);
      expect(contrast(theme.muted, theme.background), theme.id).toBeGreaterThanOrEqual(4.5);
      expect(contrast(theme.accentInk, theme.accent), theme.id).toBeGreaterThanOrEqual(4.5);
      expect(contrast(theme.accent, theme.background), theme.id).toBeGreaterThanOrEqual(3);
    }
  });

  it("does not reuse the classic Quick setup look ids", () => {
    for (const id of ["linen", "grove", "ink", "night"]) {
      expect(themeById(id)).toBeNull();
      expect(lookById(id)?.design).toBeUndefined();
    }
  });

  it("offers the designs in Quick setup after the classic looks", () => {
    expect(LOOKS.slice(0, 4).map((look) => look.id)).toEqual(["linen", "grove", "ink", "night"]);
    expect(LOOKS.slice(4).map((look) => look.id)).toEqual(STOREFRONT_THEMES.map((theme) => theme.id));
    expect(lookById("gallery")?.design).toBe(true);
  });

  it("accepts only known choices", () => {
    expect(isThemeChoice("default")).toBe(true);
    expect(isThemeChoice("bloom")).toBe(true);
    expect(isThemeChoice("linen")).toBe(false);
    expect(isThemeChoice("<script>")).toBe(false);
    expect(themeById(undefined)).toBeNull();
  });

  it("parses stored choices and ignores junk", () => {
    expect(parseStoredTheme(null)).toBeNull();
    expect(parseStoredTheme("not json")).toBeNull();
    expect(parseStoredTheme(JSON.stringify({ theme: "unknown" }))).toBeNull();
    expect(parseStoredTheme(JSON.stringify({ theme: "harbor" }))).toEqual({ theme: "harbor" });
    expect(
      parseStoredTheme(JSON.stringify({ theme: "default", previous: { background: "#f4efe6", ink: "#1c1915", accent: "#e24a1b" } })),
    ).toEqual({ theme: "default", previous: { background: "#f4efe6", ink: "#1c1915", accent: "#e24a1b" } });
    expect(parseStoredTheme(JSON.stringify({ theme: "bloom", previous: { background: "red" } }))).toEqual({ theme: "bloom" });
  });

  it("leaves stores without a saved choice unchanged", () => {
    expect(resolveThemeId({ stored: null })).toBeNull();
    expect(resolveThemeId({ stored: null, quickLook: "linen" })).toBeNull();
    expect(resolveThemeId({ stored: null, quickLook: "night" })).toBeNull();
    expect(resolveThemeId({ stored: { theme: "default" }, quickLook: "bloom" })).toBeNull();
  });

  it("uses a saved design, or a design look picked in Quick setup", () => {
    expect(resolveThemeId({ stored: { theme: "atelier" } })).toBe("atelier");
    expect(resolveThemeId({ stored: { theme: "studio" }, quickLook: "bloom" })).toBe("studio");
    expect(resolveThemeId({ stored: null, quickLook: "orchard" })).toBe("orchard");
  });

  it("builds scoped classes and CSS variables", () => {
    const gallery = themeById("gallery")!;
    expect(themeClass(gallery)).toBe("sf-theme sf-theme-gallery");
    expect(themeClass(null)).toBeUndefined();
    const style = themeStyle(gallery);
    expect(style["--paper"]).toBe(gallery.background);
    expect(style["--btn-radius"]).toBe("2px");
    expect(style["--display"]).toContain("--font-libre-baskerville");
  });
});
