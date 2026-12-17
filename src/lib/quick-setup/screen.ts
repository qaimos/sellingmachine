import { screenCopy } from "../ai/screen";

const SALES = /\b(best-?sellers?|best sellers?|top sellers?|thousands of (?:customers|sales|orders|reviews)|millions? sold|\d[\d,]*\+?\s+sold|units sold|as seen on|award[- ]winning|five[- ]star)\b/i;

/** Catalog screen plus sales claims. Used only for Quick setup copy. */
export function screenShopCopy(text: string): { ok: true } | { ok: false; violations: string[] } {
  const base = screenCopy(text);
  const violations = base.ok ? [] : [...base.violations];
  if (SALES.test(text)) violations.push("sales_claim");
  return violations.length ? { ok: false, violations: [...new Set(violations)] } : { ok: true };
}

export function screenFields(fields: { name: string; value: string }[]): { ok: true } | { ok: false; violations: string[] } {
  const violations: string[] = [];
  for (const field of fields) {
    const screened = screenShopCopy(field.value);
    if (!screened.ok) violations.push(...screened.violations.map((id) => `${field.name}:${id}`));
  }
  return violations.length ? { ok: false, violations } : { ok: true };
}
