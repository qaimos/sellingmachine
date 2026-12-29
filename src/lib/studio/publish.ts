import { slugify, stripHtml } from "../money";
import { db } from "../db";
import { shipTo } from "../store/current";
import { supplierEnvForStore } from "../suppliers/context";
import { loadBlank, isPodSupplier, podSupplierStatuses, type BlankDetail, type BlankVariant, type PodSupplierId, type StudioContext } from "./catalog";
import { autoToneForShirt, designPath, getStudioDesign, isDesignTone, type DesignTone } from "./designs";
import { clampToFloor, floorRulesForStore } from "./pricing";

export type ToneChoice = "auto" | DesignTone;

export type PodTshirtInput = {
  supplier: string;
  blankId: string;
  designUrl?: string | null;
  designId?: string | null;
  tone?: string | null;
  placement?: string | null;
  colors?: string[] | null;
  sizes?: string[] | null;
  priceCents?: number | null;
  /** Per colour/size overrides, keyed by supplierVid. */
  variantPrices?: Record<string, number> | null;
  title?: string | null;
  description?: string | null;
  status?: string | null;
  /** Public origin of this deployment, used to turn prebuilt design paths into https URLs. */
  origin?: string | null;
};

export type PublishDeps = {
  loadBlank?: (supplier: PodSupplierId, blankId: string, ctx: StudioContext) => Promise<BlankDetail>;
  supplierContext?: (storeId: string, supplier: PodSupplierId, shipToCountry: string) => Promise<StudioContext>;
  requireEnabled?: boolean;
};

export class StudioError extends Error {}

export function normalizePlacement(supplier: PodSupplierId, placement: string | null | undefined): string {
  const value = (placement || "front").trim().toLowerCase();
  if (value !== "front" && value !== "back") throw new StudioError('Placement must be "front" or "back".');
  // Gelato names the main print area "default"; Printful and Printify use "front"/"back".
  if (supplier === "gelato") return value === "front" ? "default" : "back";
  return value;
}

function isLocalHost(host: string): boolean {
  return /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(:\d+)?$/i.test(host);
}

/** Public base URL for files served by this store. */
export function publicBaseUrl(store: { domain: string }, origin?: string | null): string {
  if (origin && /^https:\/\//i.test(origin)) {
    try {
      const url = new URL(origin);
      if (!isLocalHost(url.host)) return url.origin;
    } catch {
      // fall through to the store domain
    }
  }
  const domain = store.domain.replace(/^https?:\/\//i, "").replace(/\/.*$/, "");
  return `${isLocalHost(domain) ? "http" : "https"}://${domain}`;
}

export function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

export type ResolvedDesign = {
  designId: string | null;
  title: string | null;
  tone: ToneChoice;
  urlForTone: (tone: DesignTone) => string;
};

/** Works out the artwork source: a prebuilt design id or a public https URL. */
export function resolveDesign(input: Pick<PodTshirtInput, "designId" | "designUrl" | "tone">, baseUrl: string): ResolvedDesign {
  const toneRaw = (input.tone || "auto").trim().toLowerCase();
  if (toneRaw !== "auto" && !isDesignTone(toneRaw)) throw new StudioError('tone must be "auto", "light" or "dark".');
  const tone = toneRaw as ToneChoice;
  const designId = input.designId?.trim();
  if (designId) {
    const design = getStudioDesign(designId);
    if (!design) throw new StudioError(`Unknown prebuilt design "${designId}".`);
    return {
      designId,
      title: design.title,
      tone,
      urlForTone: (t) => `${baseUrl}${designPath(designId, tone === "auto" ? t : tone)}`,
    };
  }
  const url = input.designUrl?.trim();
  if (!url) throw new StudioError("Provide a design: a prebuilt designId or an https designUrl.");
  if (url.startsWith("/studio/designs/")) {
    return { designId: null, title: null, tone, urlForTone: () => `${baseUrl}${url}` };
  }
  if (!isHttpsUrl(url)) throw new StudioError("The design URL must be a public https:// link to a PNG.");
  return { designId: null, title: null, tone, urlForTone: () => url };
}

function matches(list: string[] | null | undefined, value: string): boolean {
  if (!list || !list.length) return true;
  const needle = value.trim().toLowerCase();
  return list.some((item) => item.trim().toLowerCase() === needle);
}

export type PlannedVariant = BlankVariant & {
  tone: DesignTone;
  printFileUrl: string;
  floorCents: number;
  suggestedCents: number;
  priceCents: number;
  clamped: boolean;
};

export type TshirtPlan = {
  supplier: PodSupplierId;
  blank: BlankDetail;
  title: string;
  description: string;
  placement: string;
  design: ResolvedDesign;
  variants: PlannedVariant[];
  status: "draft" | "active";
  warnings: string[];
};

type StoreRow = {
  id: string;
  name: string;
  domain: string;
  paymentFeeBps: number;
  paymentFixedFeeCents: number;
  minProfitCents: number;
  shippingFlatCents: number;
  freeShippingThresholdCents: number | null;
  shipToCountries: string;
};

async function defaultContext(storeId: string, supplier: PodSupplierId, shipToCountry: string): Promise<StudioContext> {
  return { env: await supplierEnvForStore(storeId, supplier), shipToCountry };
}

/** Builds the product that would be published, without writing anything. Used for pricing previews too. */
export async function planPodTshirt(store: StoreRow, input: PodTshirtInput, deps: PublishDeps = {}): Promise<TshirtPlan> {
  if (!isPodSupplier(input.supplier)) throw new StudioError("Supplier must be printful, printify or gelato.");
  const supplier = input.supplier;
  if (!input.blankId?.trim()) throw new StudioError("blankId is required.");
  if (deps.requireEnabled !== false) {
    const status = (await podSupplierStatuses(store.id)).find((s) => s.id === supplier);
    if (!status?.enabled) throw new StudioError(`The ${supplier} module is not enabled for this store. Enable it in Admin → Modules.`);
  }
  const placement = normalizePlacement(supplier, input.placement);
  const design = resolveDesign(input, publicBaseUrl(store, input.origin));
  const ctx = await (deps.supplierContext ?? defaultContext)(store.id, supplier, shipTo(store)[0] || "US");
  const blank = await (deps.loadBlank ?? loadBlank)(supplier, input.blankId.trim(), ctx);

  const chosen = blank.variants.filter((variant) => matches(input.colors, variant.color) && matches(input.sizes, variant.size));
  if (!chosen.length) {
    throw new StudioError(
      `No variants match the chosen colours and sizes. Available colours: ${blank.colors.map((c) => c.name).join(", ")}. Available sizes: ${blank.sizes.join(", ")}.`,
    );
  }
  const rules = floorRulesForStore(store);
  const warnings: string[] = [];
  const variants: PlannedVariant[] = chosen.map((variant) => {
    const auto = autoToneForShirt(variant.color, variant.colorHex);
    const tone: DesignTone = design.tone === "auto" ? auto : design.tone;
    const override = input.variantPrices?.[variant.supplierVid];
    const requested = typeof override === "number" ? override : input.priceCents;
    const price = clampToFloor(requested, variant.landedCostCents, rules);
    if (price.clamped) warnings.push(`${variant.color} / ${variant.size}: price raised to the floor of ${price.floorCents} cents.`);
    if (variant.landedCostCents <= 0) warnings.push(`${variant.color} / ${variant.size}: supplier cost came back as 0; check the cost before selling.`);
    return { ...variant, tone, printFileUrl: design.urlForTone(tone), ...price };
  });

  const status = (input.status || "draft").trim().toLowerCase();
  if (status !== "draft" && status !== "active") throw new StudioError('status must be "draft" or "active".');
  const title = input.title?.trim() || (design.title ? `${design.title} T-shirt` : `${blank.title}`);
  const description =
    input.description?.trim() ||
    stripHtml(blank.description) ||
    `${blank.title}, printed on demand.`;
  return { supplier, blank, title, description, placement, design, variants, status, warnings };
}

/** Maps a plan to the Product + Variant rows, following the same shape as catalog import. */
export function productCreateData(store: StoreRow, plan: TshirtPlan, slug: string) {
  const images: { url: string; alt: string }[] = [];
  const tones = [...new Set(plan.variants.map((v) => v.tone))];
  for (const tone of tones) {
    const url = plan.design.urlForTone(tone);
    if (!images.some((image) => image.url === url)) images.push({ url, alt: `${plan.title} design` });
  }
  if (plan.blank.imageUrl) images.push({ url: plan.blank.imageUrl, alt: plan.blank.title });
  for (const variant of plan.variants) {
    if (variant.imageUrl && !images.some((image) => image.url === variant.imageUrl)) {
      images.push({ url: variant.imageUrl, alt: `${plan.blank.title} ${variant.color}` });
    }
  }
  const shipping = plan.variants.map((v) => v.shippingCents);
  const usedSkus = new Set<string>();
  return {
    storeId: store.id,
    slug,
    title: plan.title,
    description: plan.description,
    seoTitle: plan.title.slice(0, 60),
    seoDescription: plan.description.slice(0, 155),
    brand: plan.blank.brand || store.name,
    status: plan.status,
    supplierConnector: plan.supplier,
    supplierProductId: plan.blank.id,
    warehouse: `${plan.supplier === "printful" ? "Printful" : plan.supplier === "printify" ? "Printify" : "Gelato"} POD`,
    shippingEstimateCents: shipping.length ? Math.min(...shipping) : 0,
    printFileUrl: plan.variants[0]?.printFileUrl ?? null,
    printPlacement: plan.placement,
    images: {
      create: (images.length ? images : [{ url: "/products/mug.png", alt: plan.title }]).slice(0, 12).map((image, index) => ({
        url: image.url,
        alt: image.alt,
        position: index,
      })),
    },
    variants: {
      create: plan.variants.map((variant) => {
        let sku = variant.supplierVid.replace(/[^A-Za-z0-9:_-]/g, "-").slice(0, 60);
        if (!/^(PF|PI|GL)-/.test(sku)) sku = `${plan.supplier.slice(0, 2).toUpperCase()}-${sku}`.slice(0, 60);
        let unique = sku;
        let n = 2;
        while (usedSkus.has(unique)) unique = `${sku.slice(0, 56)}-${n++}`;
        usedSkus.add(unique);
        return {
          sku: unique,
          title: `${variant.color} / ${variant.size}`,
          optionsJson: JSON.stringify({ Color: variant.color, Size: variant.size }),
          priceCents: variant.priceCents,
          costCents: variant.landedCostCents,
          stock: variant.stock,
          weightGrams: 0,
          supplierVid: variant.supplierVid,
          imageUrl: variant.imageUrl ?? plan.blank.imageUrl ?? null,
          printFileUrl: variant.printFileUrl,
        };
      }),
    },
    metric: { create: {} },
  };
}

export async function publishPodTshirt(storeId: string, input: PodTshirtInput, deps: PublishDeps = {}) {
  const store = await db().store.findUnique({ where: { id: storeId } });
  if (!store) throw new StudioError("Store not found.");
  const plan = await planPodTshirt(store, input, deps);
  const base = slugify(plan.title) || "t-shirt";
  let slug = base;
  let n = 2;
  while (await db().product.findUnique({ where: { storeId_slug: { storeId, slug } } })) {
    slug = `${base}-${n}`;
    n += 1;
  }
  const product = await db().product.create({
    data: productCreateData(store, plan, slug),
    include: { variants: true, images: true },
  });
  return { product, plan };
}
