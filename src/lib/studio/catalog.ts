import { readModuleConfig } from "../modules/state";
import { supplierEnvForStore } from "../suppliers/context";
import { getConnector } from "../suppliers/registry";
import { shirtColorHex } from "./designs";

export const POD_SUPPLIERS = [
  { id: "printful", moduleId: "supplier-printful", name: "Printful" },
  { id: "printify", moduleId: "supplier-printify", name: "Printify" },
  { id: "gelato", moduleId: "supplier-gelato", name: "Gelato" },
] as const;

export type PodSupplierId = (typeof POD_SUPPLIERS)[number]["id"];

export function isPodSupplier(value: unknown): value is PodSupplierId {
  return POD_SUPPLIERS.some((supplier) => supplier.id === value);
}

export type PodSupplierStatus = { id: PodSupplierId; moduleId: string; name: string; enabled: boolean; configured: boolean };

const CREDENTIAL_ENV: Record<PodSupplierId, string[]> = {
  printful: ["PRINTFUL_API_TOKEN"],
  printify: ["PRINTIFY_API_TOKEN"],
  gelato: ["GELATO_API_KEY"],
};

/** Which POD supplier modules are enabled for a store, and whether credentials resolve. Never returns secrets. */
export async function podSupplierStatuses(storeId: string): Promise<PodSupplierStatus[]> {
  const out: PodSupplierStatus[] = [];
  for (const supplier of POD_SUPPLIERS) {
    const state = await readModuleConfig(storeId, supplier.moduleId).catch(() => null);
    const env = await supplierEnvForStore(storeId, supplier.id);
    out.push({
      id: supplier.id,
      moduleId: supplier.moduleId,
      name: supplier.name,
      enabled: Boolean(state?.enabled),
      configured: CREDENTIAL_ENV[supplier.id].every((key) => Boolean(env[key])),
    });
  }
  return out;
}

export type BlankHit = { id: string; title: string; imageUrl?: string; curated: boolean };

export type BlankVariant = {
  supplierVid: string;
  color: string;
  colorHex: string | null;
  size: string;
  costCents: number;
  shippingCents: number;
  landedCostCents: number;
  stock: number;
  imageUrl?: string;
};

export type BlankDetail = {
  supplier: PodSupplierId;
  id: string;
  title: string;
  description: string;
  brand?: string;
  imageUrl?: string;
  variants: BlankVariant[];
  colors: { name: string; hex: string | null }[];
  sizes: string[];
  placements: string[];
};

export type StudioContext = {
  env: Record<string, string | undefined>;
  shipToCountry: string;
  fetchImpl?: typeof fetch;
};

const TEE_WORDS = /t-?shirt|\btee\b|tees\b|unisex staple|crew neck|jersey/i;
const NOT_TEE = /hoodie|sweatshirt|long sleeve|tank|polo|kids|youth|toddler|baby|onesie|mug|poster|tote|hat|beanie/i;

/** Well-known blanks, matched by title/brand text where the supplier exposes them. */
const CURATED = [/bella\s*\+?\s*canvas.*3001|3001.*bella/i, /gildan.*64000|64000.*gildan/i, /comfort colors.*1717/i];

export function isTeeTitle(title: string): boolean {
  return TEE_WORDS.test(title) && !NOT_TEE.test(title);
}

function curatedRank(title: string): number {
  const index = CURATED.findIndex((pattern) => pattern.test(title));
  return index === -1 ? CURATED.length : index;
}

export function rankBlanks(hits: { id: string; title: string; imageUrl?: string }[]): BlankHit[] {
  return hits
    .map((hit) => ({ ...hit, curated: curatedRank(hit.title) < CURATED.length }))
    .sort((a, b) => curatedRank(a.title) - curatedRank(b.title) || a.title.localeCompare(b.title));
}

async function gelatoRequest<T>(ctx: StudioContext, method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const key = ctx.env.GELATO_API_KEY;
  if (!key) throw new Error("GELATO_API_KEY is not set.");
  const base = (ctx.env.GELATO_PRODUCT_BASE_URL || "https://product.gelatoapis.com/v3").replace(/\/$/, "");
  const res = await (ctx.fetchImpl ?? fetch)(base + path, {
    method,
    headers: { "x-api-key": key, "content-type": "application/json" },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`Gelato ${method} ${path} failed: HTTP ${res.status}`);
  return (await res.json()) as T;
}

type GelatoCatalogProduct = { productUid: string; attributes?: Record<string, string> };

function gelatoAttr(attrs: Record<string, string>, names: string[]): string | undefined {
  for (const name of names) {
    const key = Object.keys(attrs).find((k) => k.toLowerCase() === name.toLowerCase());
    if (key && attrs[key]) return attrs[key];
  }
  return undefined;
}

function humanize(value: string): string {
  return value.replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Gelato productUids look like "..._gsi_m_gco_black_gpr_4-0". The blank style is the part before the size. */
const SIZE_SEGMENTS = new Set(["gsi", "sz", "size"]);
const COLOR_SEGMENTS = new Set(["gco", "cl", "co", "color"]);

/**
 * Groups Gelato productUids into one blank style by dropping the size and colour segments.
 * Gelato UIDs are `key_value` pairs joined by underscores, e.g. "..._gsi_m_gco_black_gpr_4-0".
 */
export function gelatoStyleKey(productUid: string): string {
  const parts = productUid.split("_");
  const kept: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    const key = parts[i].toLowerCase();
    if ((SIZE_SEGMENTS.has(key) || COLOR_SEGMENTS.has(key)) && i + 1 < parts.length) {
      i += 1;
      continue;
    }
    kept.push(parts[i]);
  }
  return kept.join("_");
}

function gelatoStyleKeyFromAttributes(product: GelatoCatalogProduct): string {
  const attrs = product.attributes ?? {};
  const style = Object.entries(attrs)
    .filter(([key]) => !/colou?r|size/i.test(key))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`);
  return style.length ? style.join("|") : gelatoStyleKey(product.productUid);
}

async function gelatoTeeCatalog(ctx: StudioContext): Promise<string> {
  const catalogs = await gelatoRequest<{ catalogUid: string; title?: string }[]>(ctx, "GET", "/catalogs");
  const tee = catalogs.find((c) => /t-?shirt/i.test(c.catalogUid) || /t-?shirt/i.test(c.title ?? ""));
  return tee?.catalogUid || "t-shirts";
}

async function gelatoCatalogProducts(ctx: StudioContext, catalogUid: string): Promise<GelatoCatalogProduct[]> {
  const all: GelatoCatalogProduct[] = [];
  for (let offset = 0; offset < 3000; offset += 100) {
    const page = await gelatoRequest<{ products?: GelatoCatalogProduct[] }>(
      ctx,
      "POST",
      `/catalogs/${encodeURIComponent(catalogUid)}/products:search`,
      { limit: 100, offset },
    );
    const products = page.products ?? [];
    all.push(...products);
    if (products.length < 100) break;
  }
  return all;
}

function gelatoStyleTitle(styleKey: string, attrs: Record<string, string>): string {
  const brand = gelatoAttr(attrs, ["ApparelManufacturer", "Manufacturer", "Brand"]);
  const model = gelatoAttr(attrs, ["ApparelManufacturerSKU", "ManufacturerSKU"]);
  const cut = gelatoAttr(attrs, ["GarmentCut", "Cut"]);
  const quality = gelatoAttr(attrs, ["GarmentQuality"]);
  const parts = [brand, model, cut ? humanize(cut) : undefined, quality ? humanize(quality) : undefined].filter(Boolean);
  return parts.length ? `${parts.join(" ")} T-shirt` : humanize(styleKey.replace(/^.*gca_/, "").split("_g")[0] || styleKey);
}

/** Lists blank T-shirts from a POD supplier catalog, curated favourites first. */
export async function listBlanks(supplier: PodSupplierId, query: string, ctx: StudioContext): Promise<BlankHit[]> {
  const needle = query.trim().toLowerCase();
  if (supplier === "gelato") {
    const catalogUid = await gelatoTeeCatalog(ctx);
    const products = await gelatoCatalogProducts(ctx, catalogUid);
    const styles = new Map<string, string>();
    for (const product of products) {
      const key = gelatoStyleKeyFromAttributes(product);
      if (!styles.has(key)) styles.set(key, gelatoStyleTitle(product.productUid, product.attributes ?? {}));
    }
    const hits = [...styles.entries()]
      .map(([id, title]) => ({ id, title }))
      .filter((hit) => !needle || `${hit.title} ${hit.id}`.toLowerCase().includes(needle));
    return rankBlanks(hits).slice(0, 60);
  }

  const connector = getConnector(supplier);
  if (!connector.searchProducts) return [];
  const searches = needle ? [needle] : ["t-shirt", "tee", "shirt"];
  const seen = new Map<string, { id: string; title: string; imageUrl?: string }>();
  for (const term of searches) {
    const hits = await connector.searchProducts(term, { env: ctx.env, fetchImpl: ctx.fetchImpl, shipToCountry: ctx.shipToCountry });
    for (const hit of hits) {
      if (!seen.has(hit.externalId)) seen.set(hit.externalId, { id: hit.externalId, title: hit.title, imageUrl: hit.imageUrl });
    }
  }
  // The connectors cap results at 20 per search, so also try the curated model numbers.
  if (!needle) {
    for (const term of ["3001", "64000"]) {
      const hits = await connector.searchProducts(term, { env: ctx.env, fetchImpl: ctx.fetchImpl, shipToCountry: ctx.shipToCountry }).catch(() => []);
      for (const hit of hits) {
        if (!seen.has(hit.externalId)) seen.set(hit.externalId, { id: hit.externalId, title: hit.title, imageUrl: hit.imageUrl });
      }
    }
  }
  const all = [...seen.values()];
  const tees = all.filter((hit) => isTeeTitle(hit.title) || curatedRank(hit.title) < CURATED.length);
  return rankBlanks(tees.length ? tees : all).slice(0, 60);
}

const SIZE_ORDER = ["XXS", "XS", "S", "M", "L", "XL", "2XL", "XXL", "3XL", "XXXL", "4XL", "5XL", "6XL"];

export function sortSizes(sizes: string[]): string[] {
  return [...sizes].sort((a, b) => {
    const ia = SIZE_ORDER.indexOf(a.toUpperCase());
    const ib = SIZE_ORDER.indexOf(b.toUpperCase());
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.localeCompare(b);
  });
}

function optionValue(options: Record<string, string>, names: string[]): string | undefined {
  for (const name of names) {
    const key = Object.keys(options).find((k) => k.toLowerCase() === name);
    if (key && options[key]) return options[key];
  }
  return undefined;
}

function summarize(detail: Omit<BlankDetail, "colors" | "sizes">): BlankDetail {
  const colors = new Map<string, string | null>();
  const sizes = new Set<string>();
  for (const variant of detail.variants) {
    if (!colors.has(variant.color)) colors.set(variant.color, variant.colorHex);
    sizes.add(variant.size);
  }
  return {
    ...detail,
    colors: [...colors.entries()].map(([name, hex]) => ({ name, hex })),
    sizes: sortSizes([...sizes]),
  };
}

/** Loads one blank with every colour/size variant, supplier cost and shipping estimate. */
export async function loadBlank(supplier: PodSupplierId, blankId: string, ctx: StudioContext): Promise<BlankDetail> {
  if (supplier === "gelato") {
    const catalogUid = await gelatoTeeCatalog(ctx);
    const products = (await gelatoCatalogProducts(ctx, catalogUid)).filter((p) => gelatoStyleKeyFromAttributes(p) === blankId || p.productUid === blankId);
    if (!products.length) throw new Error(`Gelato blank "${blankId}" was not found in the ${catalogUid} catalog.`);
    const connector = getConnector("gelato");
    const variants: BlankVariant[] = [];
    // Price each colour/size. Gelato quotes are per productUid, so limit concurrency.
    for (let i = 0; i < products.length; i += 6) {
      const chunk = products.slice(i, i + 6);
      const imported = await Promise.all(chunk.map((p) => connector.importProduct(p.productUid, { env: ctx.env, fetchImpl: ctx.fetchImpl, shipToCountry: ctx.shipToCountry })));
      imported.forEach((product, index) => {
        const attrs = chunk[index].attributes ?? {};
        const variant = product.variants[0];
        if (!variant) return;
        const color = humanize(gelatoAttr(attrs, ["GarmentColor", "Color"]) || "Default");
        const size = (gelatoAttr(attrs, ["GarmentSize", "Size"]) || "One size").toUpperCase();
        variants.push({
          supplierVid: variant.externalVariantId,
          color,
          colorHex: shirtColorHex(color),
          size,
          costCents: variant.costCents,
          shippingCents: Math.max(0, variant.landedCostCents - variant.costCents),
          landedCostCents: variant.landedCostCents,
          stock: variant.stock,
        });
      });
    }
    const first = products[0];
    return summarize({
      supplier,
      id: gelatoStyleKeyFromAttributes(first),
      title: gelatoStyleTitle(first.productUid, first.attributes ?? {}),
      description: "Printed on demand by Gelato.",
      brand: gelatoAttr(first.attributes ?? {}, ["ApparelManufacturer", "Manufacturer", "Brand"]),
      variants,
      placements: ["front", "back"],
    });
  }

  const imported = await getConnector(supplier).importProduct(blankId, { env: ctx.env, fetchImpl: ctx.fetchImpl, shipToCountry: ctx.shipToCountry });
  const variants: BlankVariant[] = imported.variants.map((variant) => {
    let color = optionValue(variant.options, ["color", "colour"]);
    let size = optionValue(variant.options, ["size"]);
    if (!color || !size) {
      const parts = variant.title.split("/").map((part) => part.trim()).filter(Boolean);
      if (parts.length >= 2) {
        color = color || parts[0];
        size = size || parts[parts.length - 1];
      }
    }
    const colorName = color || "Default";
    const colorCode = optionValue(variant.options, ["color_code", "colorcode", "hex"]);
    return {
      supplierVid: variant.externalVariantId,
      color: colorName,
      colorHex: shirtColorHex(colorName, colorCode),
      size: size || "One size",
      costCents: variant.costCents,
      shippingCents: Math.max(0, variant.landedCostCents - variant.costCents),
      landedCostCents: variant.landedCostCents,
      stock: variant.stock,
      imageUrl: variant.imageUrl,
    };
  });
  return summarize({
    supplier,
    id: imported.externalId,
    title: imported.title,
    description: imported.description,
    brand: imported.brand,
    imageUrl: imported.images[0]?.url,
    variants,
    placements: ["front", "back"],
  });
}
