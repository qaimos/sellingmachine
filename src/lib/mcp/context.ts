import { refundOrderForStore } from "../orders/refund-service";
import { completeWithAi, templateCopy, type ProductCopy } from "../ai/generate";
import { customerShippingCents, profitCents } from "../profit";
import { hashApiKey } from "../auth";
import { db } from "../db";
import { importSupplierProduct } from "../catalog/import";
import { syncStoreStock } from "../jobs/run";
import { publishPodTshirt } from "../studio/publish";
import { topPageViewCountries } from "../analytics/summary";
import { applySuggestion, rejectSuggestion } from "../suggestions/apply";
import { shipTo } from "../store/current";
import { slugify } from "../money";
import { buildLaunchChecklist, storeOrigin, type StoreConfigPatch } from "./setup";
import { listModuleSnapshots, setModuleEnabled as saveModuleEnabled } from "../modules/state";
import { scrubSecrets } from "../modules/secrets";
import type { ToolContext } from "./tools";

export async function contextForApiKey(token: string): Promise<ToolContext | null> {
  const key = await db().apiKey.findUnique({ where: { hash: hashApiKey(token) }, include: { store: true } });
  if (!key || (key.scope !== "admin" && key.scope !== "owner")) return null;
  await db().apiKey.update({ where: { id: key.id }, data: { lastUsedAt: new Date() } });
  const store = key.store;
  const rules = {
    currency: store.currency,
    paymentFeeBps: store.paymentFeeBps,
    paymentFixedFeeCents: store.paymentFixedFeeCents,
    minProfitCents: store.minProfitCents,
    shippingFlatCents: store.shippingFlatCents,
    freeShippingThresholdCents: store.freeShippingThresholdCents,
    shipTo: shipTo(store),
    neverPriceBelowCost: store.neverPriceBelowCost,
    requireApprovalForPrice: store.requireApprovalForPrice,
    requireApprovalForAdSpend: store.requireApprovalForAdSpend,
    blockAutomaticDiscounts: store.blockAutomaticDiscounts,
    brand: store.name,
  };

  const toView = async (id: string) => {
    const product = await db().product.findFirst({ where: { id, storeId: store.id }, include: { variants: true } });
    if (!product) return null;
    return {
      id: product.id,
      title: product.title,
      description: product.description,
      seoTitle: product.seoTitle,
      seoDescription: product.seoDescription,
      brand: product.brand,
      status: product.status,
      variants: product.variants.map((variant) => ({
        id: variant.id,
        sku: variant.sku,
        title: variant.title,
        priceCents: variant.priceCents,
        costCents: variant.costCents,
        stock: variant.stock,
      })),
    };
  };

  const ctx: ToolContext = {
    scope: key.scope as "admin" | "owner",
    store: rules,
    async listProducts(limit) {
      const products = await db().product.findMany({ where: { storeId: store.id }, include: { variants: true }, take: limit, orderBy: { title: "asc" } });
      return products.map((product) => ({
        id: product.id,
        title: product.title,
        description: product.description,
        seoTitle: product.seoTitle,
        seoDescription: product.seoDescription,
        brand: product.brand,
        status: product.status,
        variants: product.variants.map((variant) => ({ id: variant.id, sku: variant.sku, title: variant.title, priceCents: variant.priceCents, costCents: variant.costCents, stock: variant.stock })),
      }));
    },
    async getProduct(id) {
      return toView(id);
    },
    async createProduct(input) {
      const slugBase = slugify(input.title);
      let slug = slugBase;
      let n = 2;
      while (await db().product.findUnique({ where: { storeId_slug: { storeId: store.id, slug } } })) {
        slug = `${slugBase}-${n}`;
        n += 1;
      }
      const copy = templateCopy({ title: input.title, description: input.description, variantTitles: [], shipTo: rules.shipTo, brand: input.brand });
      const created = await db().product.create({
        data: {
          storeId: store.id,
          slug,
          title: copy.title,
          description: copy.description || input.description,
          seoTitle: copy.seoTitle,
          seoDescription: copy.seoDescription,
          brand: input.brand,
          status: "active",
          images: { create: [{ url: "/products/mug.png", alt: input.title, position: 0 }] },
          variants: {
            create: [{
              sku: input.sku || slug,
              title: "Default",
              priceCents: input.priceCents,
              costCents: input.costCents,
              stock: input.stock,
            }],
          },
          metric: { create: {} },
        },
      });
      return (await toView(created.id))!;
    },
    async updateProduct(id, patch) {
      const product = await db().product.findFirst({ where: { id, storeId: store.id }, include: { variants: true } });
      if (!product) throw new Error("Product not found.");
      await db().product.update({
        where: { id },
        data: {
          ...(typeof patch.title === "string" ? { title: patch.title } : {}),
          ...(typeof patch.description === "string" ? { description: patch.description } : {}),
          ...(typeof patch.seoTitle === "string" ? { seoTitle: patch.seoTitle } : {}),
          ...(typeof patch.seoDescription === "string" ? { seoDescription: patch.seoDescription } : {}),
          ...(typeof patch.status === "string" ? { status: patch.status } : {}),
        },
      });
      const variant = product.variants.find((item) => item.id === patch.variantId) ?? product.variants[0];
      if (variant && (typeof patch.priceCents === "number" || typeof patch.stock === "number")) {
        await db().variant.update({
          where: { id: variant.id },
          data: {
            ...(typeof patch.priceCents === "number" ? { priceCents: patch.priceCents } : {}),
            ...(typeof patch.stock === "number" ? { stock: patch.stock } : {}),
          },
        });
      }
      return (await toView(id))!;
    },
    async queueSuggestion(input) {
      const created = await db().suggestion.create({
        data: {
          storeId: store.id,
          productId: input.productId,
          type: input.type,
          title: input.title,
          reason: input.reason,
          payloadJson: JSON.stringify(input.payload),
        },
      });
      return { id: created.id };
    },
    async listOrders(limit) {
      const orders = await db().order.findMany({ where: { storeId: store.id }, orderBy: { createdAt: "desc" }, take: limit, include: { items: true } });
      return orders.map(orderView);
    },
    refundOrder: (input) => refundOrderForStore({ storeId: store.id, orderId: input.id, amountCents: input.amountCents, reason: input.reason, origin: storeOrigin(store.domain) }),
    async getOrder(id) {
      const order = await db().order.findFirst({ where: { storeId: store.id, OR: [{ id }, { number: Number(id) || -1 }] }, include: { items: true } });
      return order ? orderView(order) : null;
    },
    async listSuggestions(status) {
      return db().suggestion.findMany({ where: { storeId: store.id, ...(status ? { status } : {}) }, orderBy: { createdAt: "desc" }, take: 50 });
    },
    applySuggestion: (id) => applySuggestion(store.id, id),
    rejectSuggestion: (id) => rejectSuggestion(store.id, id),
    async importCj(cjProductId) {
      const created = await importSupplierProduct(store.id, "cj", cjProductId);
      return (await toView(created.id))!;
    },
    async createPodTshirt(input) {
      const list = (value: unknown) => (Array.isArray(value) ? value.map(String) : typeof value === "string" && value.trim() ? value.split(",") : null);
      const { product, plan } = await publishPodTshirt(store.id, {
        supplier: String(input.supplier || ""),
        blankId: String(input.blankId || ""),
        designId: typeof input.designId === "string" ? input.designId : null,
        designUrl: typeof input.designUrl === "string" ? input.designUrl : null,
        tone: typeof input.tone === "string" ? input.tone : null,
        placement: typeof input.placement === "string" ? input.placement : null,
        colors: list(input.colors),
        sizes: list(input.sizes),
        priceCents: typeof input.priceCents === "number" ? input.priceCents : null,
        title: typeof input.title === "string" ? input.title : null,
        description: typeof input.description === "string" ? input.description : null,
        status: typeof input.status === "string" ? input.status : "draft",
      });
      return {
        id: product.id,
        slug: product.slug,
        title: product.title,
        status: product.status,
        supplier: plan.supplier,
        placement: plan.placement,
        warnings: plan.warnings,
        variants: product.variants.map((variant) => ({
          sku: variant.sku,
          title: variant.title,
          priceCents: variant.priceCents,
          costCents: variant.costCents,
          supplierVid: variant.supplierVid,
          printFileUrl: variant.printFileUrl,
        })),
      };
    },
    async importSupplierProduct(connectorId, externalId) {
      const created = await importSupplierProduct(store.id, connectorId, externalId);
      return (await toView(created.id))!;
    },
    async syncStock() {
      return syncStoreStock(store.id);
    },
    async analyticsSummary() {
      const [views, carts, checkouts, sales] = await Promise.all([
        db().analyticsEvent.count({ where: { storeId: store.id, type: "page_view" } }),
        db().analyticsEvent.count({ where: { storeId: store.id, type: "add_to_cart" } }),
        db().analyticsEvent.count({ where: { storeId: store.id, type: "checkout" } }),
        db().analyticsEvent.count({ where: { storeId: store.id, type: "sale" } }),
      ]);
      const [sources, countries] = await Promise.all([
        db().analyticsEvent.groupBy({ by: ["utmSource"], where: { storeId: store.id, utmSource: { not: null } }, _count: true }),
        topPageViewCountries(store.id),
      ]);
      return { views, carts, checkouts, sales, utmSources: sources, countries };
    },
    async profitReport() {
      const products = await db().product.findMany({ where: { storeId: store.id }, include: { variants: true, metric: true } });
      return products.map((product) => ({
        id: product.id,
        title: product.title,
        sales: product.metric?.sales ?? 0,
        variants: product.variants.map((variant) => {
          const shipping = customerShippingCents(variant.priceCents, store.shippingFlatCents, store.freeShippingThresholdCents);
          return {
            sku: variant.sku,
            priceCents: variant.priceCents,
            costCents: variant.costCents,
            unitProfitCents: profitCents({
              priceCents: variant.priceCents,
              customerShippingCents: shipping,
              paymentFeeBps: store.paymentFeeBps,
              paymentFixedFeeCents: store.paymentFixedFeeCents,
              supplierLandedCostCents: variant.costCents,
            }),
          };
        }),
      }));
    },
    async productFacts(id) {
      const product = await db().product.findFirst({ where: { id, storeId: store.id }, include: { variants: true } });
      if (!product) return null;
      return { title: product.title, description: product.description, variantTitles: product.variants.map((variant) => variant.title), brand: product.brand };
    },
    async saveCopy(id, copy: ProductCopy) {
      await db().product.update({ where: { id }, data: { title: copy.title, description: copy.description, seoTitle: copy.seoTitle, seoDescription: copy.seoDescription } });
    },
    async completeAi(prompt) {
      return completeWithAi(prompt);
    },
    async configureStore(patch: StoreConfigPatch) {
      const updated = await db().store.update({
        where: { id: store.id },
        data: {
          ...(patch.name ? { name: patch.name } : {}),
          ...(patch.domain ? { domain: patch.domain } : {}),
          ...(patch.tagline ? { tagline: patch.tagline } : {}),
          ...(patch.currency ? { currency: patch.currency } : {}),
          ...(patch.shippingFlatCents != null ? { shippingFlatCents: patch.shippingFlatCents } : {}),
          ...(patch.freeShippingThresholdCents !== undefined ? { freeShippingThresholdCents: patch.freeShippingThresholdCents } : {}),
          ...(patch.shipToCountries ? { shipToCountries: patch.shipToCountries } : {}),
          ...(patch.policyShipping ? { policyShipping: patch.policyShipping } : {}),
          ...(patch.policyReturns ? { policyReturns: patch.policyReturns } : {}),
          ...(patch.policyPrivacy ? { policyPrivacy: patch.policyPrivacy } : {}),
          ...(patch.policyTerms ? { policyTerms: patch.policyTerms } : {}),
          ...(patch.themeAccent ? { themeAccent: patch.themeAccent } : {}),
        },
      });
      rules.brand = updated.name;
      rules.currency = updated.currency;
      rules.shipTo = shipTo(updated);
      rules.shippingFlatCents = updated.shippingFlatCents;
      rules.freeShippingThresholdCents = updated.freeShippingThresholdCents;
      return {
        id: updated.id,
        name: updated.name,
        domain: updated.domain,
        tagline: updated.tagline,
        currency: updated.currency,
        shippingFlatCents: updated.shippingFlatCents,
        freeShippingThresholdCents: updated.freeShippingThresholdCents,
        shipToCountries: updated.shipToCountries,
        themeAccent: updated.themeAccent,
      };
    },
    async launchChecklist() {
      const [productCount, activeProductCount] = await Promise.all([
        db().product.count({ where: { storeId: store.id } }),
        db().product.count({ where: { storeId: store.id, status: "active" } }),
      ]);
      const env = process.env;
      return buildLaunchChecklist({
        origin: storeOrigin(store.domain),
        storeName: store.name,
        domain: store.domain,
        productCount,
        activeProductCount,
        stripeConfigured: Boolean(env.STRIPE_SECRET_KEY),
        stripeWebhookConfigured: Boolean(env.STRIPE_WEBHOOK_SECRET),
        cjConfigured: Boolean(env.CJ_API_KEY),
        resendConfigured: Boolean(env.RESEND_API_KEY),
        emailFromConfigured: Boolean(env.EMAIL_FROM),
        googleMerchantPushConfigured: Boolean(env.GOOGLE_MERCHANT_ID && env.GOOGLE_SERVICE_ACCOUNT_EMAIL && env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY),
        adminPasswordConfigured: Boolean(env.ADMIN_PASSWORD),
      });
    },
    async listModules() {
      return scrubSecrets(await listModuleSnapshots(store.id));
    },
    async setModuleEnabled(moduleId, enabled) {
      return scrubSecrets(await saveModuleEnabled(store.id, moduleId, enabled));
    },
  };
  return ctx;
}

function orderView(order: {
  id: string;
  number: number;
  email: string;
  status: string;
  totalCents: number;
  currency: string;
  trackingNumber: string | null;
  trackingUrl: string | null;
  carrier: string | null;
  supplierOrderId: string | null;
  profitCents: number | null;
  items: { title: string; quantity: number; sku: string }[];
}) {
  return {
    id: order.id,
    number: order.number,
    email: order.email,
    status: order.status,
    totalCents: order.totalCents,
    currency: order.currency,
    trackingNumber: order.trackingNumber,
    trackingUrl: order.trackingUrl,
    carrier: order.carrier,
    supplierOrderId: order.supplierOrderId,
    profitCents: order.profitCents,
    items: order.items,
  };
}
