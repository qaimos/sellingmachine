const ISO_COUNTRY = /^[A-Z]{2}$/;

/** Uppercase ISO 3166-1 alpha-2, or null when the value is missing, unknown, or XX. */
export function normalizeCountryCode(value: string | null | undefined): string | null {
  if (!value) return null;
  const code = value.trim().toUpperCase();
  if (code === "XX" || !ISO_COUNTRY.test(code)) return null;
  return code;
}

type HeaderList = { get(name: string): string | null };

/**
 * Visitor country from the edge. Vercel's `x-vercel-ip-country` wins.
 * `cf-ipcountry` is used when that header is missing or not a real country.
 */
export function countryFromHeaders(headerList: HeaderList): string | null {
  return normalizeCountryCode(headerList.get("x-vercel-ip-country")) ?? normalizeCountryCode(headerList.get("cf-ipcountry"));
}

export type CountryViews = { country: string; views: number };

/** Drop null countries (older rows, unknown geo) and rank the rest by views. */
export function rankCountries(rows: { country: string | null; views: number }[], take = 10): CountryViews[] {
  return rows
    .flatMap((row) => (row.country ? [{ country: row.country, views: row.views }] : []))
    .sort((a, b) => b.views - a.views || a.country.localeCompare(b.country))
    .slice(0, take);
}
