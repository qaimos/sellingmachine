import { describe, expect, it } from "vitest";
import { countryFromHeaders, normalizeCountryCode, rankCountries } from "./country";

function headers(values: Record<string, string | undefined>): { get(name: string): string | null } {
  return {
    get(name) {
      return values[name] ?? null;
    },
  };
}

describe("normalizeCountryCode", () => {
  it("uppercases a two-letter code", () => {
    expect(normalizeCountryCode("us")).toBe("US");
    expect(normalizeCountryCode(" gb ")).toBe("GB");
  });

  it("returns null for missing, unknown, XX, and non-ISO values", () => {
    expect(normalizeCountryCode(null)).toBeNull();
    expect(normalizeCountryCode(undefined)).toBeNull();
    expect(normalizeCountryCode("")).toBeNull();
    expect(normalizeCountryCode("   ")).toBeNull();
    expect(normalizeCountryCode("XX")).toBeNull();
    expect(normalizeCountryCode("xx")).toBeNull();
    expect(normalizeCountryCode("unknown")).toBeNull();
    expect(normalizeCountryCode("USA")).toBeNull();
    expect(normalizeCountryCode("U1")).toBeNull();
    expect(normalizeCountryCode("T1")).toBeNull();
  });
});

describe("countryFromHeaders", () => {
  it("prefers the Vercel country header", () => {
    expect(countryFromHeaders(headers({ "x-vercel-ip-country": "de", "cf-ipcountry": "FR" }))).toBe("DE");
  });

  it("falls back to Cloudflare when Vercel is missing or unknown", () => {
    expect(countryFromHeaders(headers({ "cf-ipcountry": "ca" }))).toBe("CA");
    expect(countryFromHeaders(headers({ "x-vercel-ip-country": "XX", "cf-ipcountry": "jp" }))).toBe("JP");
    expect(countryFromHeaders(headers({ "x-vercel-ip-country": "", "cf-ipcountry": "au" }))).toBe("AU");
  });

  it("returns null when neither header yields a country", () => {
    expect(countryFromHeaders(headers({}))).toBeNull();
    expect(countryFromHeaders(headers({ "x-vercel-ip-country": "XX", "cf-ipcountry": "unknown" }))).toBeNull();
  });
});

describe("rankCountries", () => {
  it("ignores null countries and ranks the rest by views", () => {
    expect(
      rankCountries([
        { country: null, views: 40 },
        { country: "GB", views: 3 },
        { country: "US", views: 9 },
        { country: "DE", views: 9 },
      ]),
    ).toEqual([
      { country: "DE", views: 9 },
      { country: "US", views: 9 },
      { country: "GB", views: 3 },
    ]);
  });

  it("limits the breakdown", () => {
    expect(
      rankCountries(
        [
          { country: "US", views: 5 },
          { country: "GB", views: 4 },
          { country: "CA", views: 1 },
        ],
        2,
      ),
    ).toEqual([
      { country: "US", views: 5 },
      { country: "GB", views: 4 },
    ]);
  });
});
