import { clip, slugify } from "../money";
import { policyTemplates } from "../mcp/setup";
import { countryByCode, isCurrencyCode } from "./countries";
import { lookById } from "./presets";
import { screenShopCopy } from "./screen";

export const SAMPLE_NOTE = "Sample listing. Not for sale until you add a real price and publish it.";
export const POLICY_NOTE = "This is a starter draft. Replace it before you sell. The shipping rate is not confirmed yet.";

export type ShopAnswers = {
  description: string;
  name: string;
  country: string;
  currency: string;
  look: string;
};

export type PlannedProduct = {
  slug: string;
  title: string;
  description: string;
  seoTitle: string;
  seoDescription: string;
  brand: string;
  status: "draft";
  supplierConnector: "quick-setup";
  sku: string;
  priceCents: 0;
  costCents: 0;
  stock: 0;
  imageUrl: string;
  alt: string;
  collectionSlug: string;
};

export type ShopPlan = {
  store: {
    name: string;
    tagline: string;
    currency: string;
    shipToCountries: string;
    shippingFlatCents: 0;
    freeShippingThresholdCents: null;
    themeBackground: string;
    themeInk: string;
    themeAccent: string;
    policyShipping: string;
    policyReturns: string;
    policyPrivacy: string;
    policyTerms: string;
  };
  presentation: {
    heroHeadline: string;
    heroSub: string;
    about: string;
    look: string;
    country: string;
    currency: string;
  };
  collections: { slug: string; title: string; description: string }[];
  products: PlannedProduct[];
};

type GeneratedShop = {
  name?: unknown;
  tagline?: unknown;
  heroHeadline?: unknown;
  heroSub?: unknown;
  about?: unknown;
  policies?: unknown;
  categories?: unknown;
  products?: unknown;
};

function asText(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim().slice(0, max);
}

function withNote(value: string, note: string, max: number): string {
  if (value.includes(note)) return clip(value, max);
  return clip(`${value} ${note}`.trim(), max);
}

function policyBlock(value: unknown, fallback: string): string {
  const text = asText(value, 1400);
  const combined = withNote(text || fallback, POLICY_NOTE, 1500);
  if (screenShopCopy(combined).ok) return combined;
  const safe = withNote(fallback, POLICY_NOTE, 1500);
  return screenShopCopy(safe).ok ? safe : withNote("", POLICY_NOTE, 1500);
}

export function parseGeneratedShop(raw: string): GeneratedShop | null {
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[0]) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return parsed as GeneratedShop;
  } catch {
    return null;
  }
}

function uniqueSlug(base: string, used: Set<string>): string {
  const root = slugify(base);
  let slug = root;
  let n = 2;
  while (used.has(slug)) slug = `${root}-${n++}`;
  used.add(slug);
  return slug;
}

/**
 * Turns model JSON into store fields and draft products.
 * Prices stay at zero. Copy that fails the claim screen is dropped or replaced.
 */
export function planShop(raw: string, answers: ShopAnswers): { ok: true; plan: ShopPlan } | { ok: false; violations: string[] } {
  const generated = parseGeneratedShop(raw);
  if (!generated) return { ok: false, violations: ["The model did not return shop JSON."] };
  const look = lookById(answers.look);
  const country = countryByCode(answers.country);
  const currency = answers.currency.trim().toUpperCase();
  if (!look || !country || !isCurrencyCode(currency)) return { ok: false, violations: ["Country, currency, or look is not supported."] };

  const requestedName = asText(answers.name, 80);
  const generatedName = asText(generated.name, 80);
  const name = requestedName || generatedName;
  if (!name) return { ok: false, violations: ["name:missing"] };
  const nameScreen = screenShopCopy(name);
  if (!nameScreen.ok) return { ok: false, violations: nameScreen.violations.map((id) => `name:${id}`) };

  const tagline = asText(generated.tagline, 180) || `A starter shop. Products are samples until you publish them.`;
  const heroHeadline = asText(generated.heroHeadline, 120) || name;
  const heroSub = asText(generated.heroSub, 320) || `Draft shop for ${country.name}. Sample products are not for sale yet.`;
  const about = asText(generated.about, 900) || "This page is a starting point. Edit the words, the products, and the policies before you take payment.";
  const core = [
    ["tagline", tagline],
    ["heroHeadline", heroHeadline],
    ["heroSub", heroSub],
    ["about", about],
  ] as const;
  const coreViolations: string[] = [];
  const cleanCore: Record<string, string> = {};
  for (const [field, value] of core) {
    const screened = screenShopCopy(value);
    if (screened.ok) cleanCore[field] = value;
    else coreViolations.push(...screened.violations.map((id) => `${field}:${id}`));
  }
  if (coreViolations.length) return { ok: false, violations: coreViolations };

  const templates = policyTemplates(name);
  const policies = generated.policies && typeof generated.policies === "object" ? (generated.policies as Record<string, unknown>) : {};
  const policyShipping = policyBlock(policies.shipping, templates.policyShipping);
  const policyReturns = policyBlock(policies.returns, templates.policyReturns);
  const policyPrivacy = policyBlock(policies.privacy, templates.policyPrivacy);
  const policyTerms = policyBlock(policies.terms, templates.policyTerms);

  const used = new Set<string>();
  const categoriesIn = Array.isArray(generated.categories) ? generated.categories : [];
  const collections: ShopPlan["collections"] = [];
  for (const entry of categoriesIn.slice(0, 4)) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as Record<string, unknown>;
    const title = asText(record.title, 60);
    const description = asText(record.description, 240);
    if (!title || !description) continue;
    if (!screenShopCopy(`${title} ${description}`).ok) continue;
    collections.push({ slug: uniqueSlug(title, used), title, description });
  }
  if (!collections.length) {
    collections.push({
      slug: uniqueSlug("featured", used),
      title: "Featured",
      description: "Sample products. Replace them with your own catalog.",
    });
  }

  const collectionSlugs = new Set(collections.map((collection) => collection.slug));
  const byTitle = new Map(collections.map((collection) => [collection.title.toLowerCase(), collection.slug]));
  const products: PlannedProduct[] = [];
  const productSlugs = new Set<string>();
  const incoming = Array.isArray(generated.products) ? generated.products : [];
  for (const entry of incoming.slice(0, 6)) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as Record<string, unknown>;
    const title = asText(record.title, 100);
    const description = asText(record.description, 500);
    if (!title || !description) continue;
    const fullDescription = description.includes(SAMPLE_NOTE) ? description : `${description} ${SAMPLE_NOTE}`;
    if (!screenShopCopy(`${title}\n${fullDescription}`).ok) continue;
    const categoryName = asText(record.category, 60).toLowerCase();
    const collectionSlug = byTitle.get(categoryName) || collections[0]!.slug;
    if (!collectionSlugs.has(collectionSlug)) continue;
    const slug = uniqueSlug(title, productSlugs);
    products.push({
      slug,
      title,
      description: fullDescription,
      seoTitle: clip(title, 60),
      seoDescription: clip(description, 155),
      brand: name,
      status: "draft",
      supplierConnector: "quick-setup",
      sku: `DRAFT-${slug}`.toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 40) || "DRAFT",
      priceCents: 0,
      costCents: 0,
      stock: 0,
      imageUrl: `/media/placeholder/${slug}`,
      alt: `Draft placeholder for ${title}`,
      collectionSlug,
    });
  }
  if (products.length < 2) return { ok: false, violations: ["Need at least two sample products that pass the claim check."] };

  return {
    ok: true,
    plan: {
      store: {
        name,
        tagline: cleanCore.tagline!,
        currency,
        shipToCountries: country.code,
        shippingFlatCents: 0,
        freeShippingThresholdCents: null,
        themeBackground: look.background,
        themeInk: look.ink,
        themeAccent: look.accent,
        policyShipping,
        policyReturns,
        policyPrivacy,
        policyTerms,
      },
      presentation: {
        heroHeadline: cleanCore.heroHeadline!,
        heroSub: cleanCore.heroSub!,
        about: cleanCore.about!,
        look: look.id,
        country: country.code,
        currency: answers.currency.trim().toUpperCase(),
      },
      collections,
      products,
    },
  };
}
