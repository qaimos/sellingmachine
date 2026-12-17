/**
 * "Built by qaimos.co.uk" credit shown in the storefront and admin footers.
 * Shown by default. Self-hosters can hide it by setting SHOW_BUILT_BY=false.
 */
export const BUILT_BY_URL = "https://qaimos.co.uk";

export function showBuiltBy(value: string | undefined = process.env.SHOW_BUILT_BY): boolean {
  if (value === undefined) return true;
  return !["false", "0", "off", "no"].includes(value.trim().toLowerCase());
}
