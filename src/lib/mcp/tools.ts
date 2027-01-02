import { templateCopy, generateProductCopy, type ProductCopy } from "../ai/generate";
import {
  containsDiscountRequest,
  decideDiscount,
  decidePriceChange,
  decideSpendChange,
  type Scope,
} from "../guardrails";
import { scrubSecrets } from "../modules/secrets";
import { getModule } from "../modules/registry";
import { listConnectors } from "../suppliers/registry";
import { minimumPriceCents } from "../profit";
import { parseStoreConfig, type StoreConfigPatch } from "./setup";

export const MCP_TOOLS = [
  { name: "configure_store", description: "Configure this store in one call: name, domain, tagline, currency, flat shipping and free-shipping threshold, ship-to countries, policy text, and theme accent. Omitted policies are filled with starter templates. Does not change prices.", inputSchema: { type: "object", properties: { name: { type: "string" }, domain: { type: "string" }, tagline: { type: "string" }, currency: { type: "string" }, shippingFlatCents: { type: "integer" }, shippingFlatDollars: { type: "number" }, freeShippingThresholdCents: { type: "integer" }, freeShippingThresholdDollars: { type: "number" }, shipToCountries: { type: "string" }, themeAccent: { type: "string" }, policies: { type: "object" } } } },
  { name: "launch_checklist", description: "Report what is configured and what is still missing: Stripe, CJ, Resend, the Google Merchant feed URL, and how many products exist, each with a next step.", inputSchema: { type: "object", properties: {} } },
  { name: "list_products", description: "List products in this store, including variants, prices, and stock.", inputSchema: { type: "object", properties: { limit: { type: "integer" } } } },
  { name: "create_product", description: "Create a product with one variant. Price must clear cost plus the minimum profit.", inputSchema: { type: "object", properties: { title: { type: "string" }, description: { type: "string" }, priceCents: { type: "integer" }, costCents: { type: "integer" }, stock: { type: "integer" }, sku: { type: "string" }, brand: { type: "string" } }, required: ["title", "priceCents", "costCents"] } },
  { name: "update_product", description: "Update copy, stock, or price. Price and ad-spend changes from an admin key are queued. Prices under the floor are rejected.", inputSchema: { type: "object", properties: { id: { type: "string" }, title: { type: "string" }, description: { type: "string" }, seoTitle: { type: "string" }, seoDescription: { type: "string" }, status: { type: "string" }, priceCents: { type: "integer" }, stock: { type: "integer" }, variantId: { type: "string" }, adSpendCents: { type: "integer" } }, required: ["id"] } },
  { name: "import_cj_product", description: "Import a CJ Dropshipping product by product id. The retail price is raised to the profit floor when needed.", inputSchema: { type: "object", properties: { cjProductId: { type: "string" } }, required: ["cjProductId"] } },
  { name: "list_suppliers", description: "List all registered supplier connectors (CJ, AliExpress, Printful, Printify, Gelato, manual, example).", inputSchema: { type: "object", properties: {} } },
  { name: "import_supplier_product", description: "Import a product from any registered supplier connector (cj, aliexpress, printful, printify, gelato, example). The retail price is raised to the profit floor when needed.", inputSchema: { type: "object", properties: { connectorId: { type: "string" }, externalId: { type: "string" } }, required: ["connectorId", "externalId"] } },
  { name: "create_pod_tshirt", description: "Create a print-on-demand T-shirt product from Printful, Printify or Gelato. Give supplier (printful|printify|gelato), blankId (Printful catalog product id, Printify blueprintId or blueprintId:printProviderId, or Gelato style key from the studio), and a design: either designId (a prebuilt studio design such as good-vibes-only, stay-wild, coffee-first) or designUrl (public https PNG). Optional: tone (auto|light|dark; auto picks light ink for dark shirts and dark ink for light shirts), placement (front|back), colors and sizes (arrays of names; omit for all), priceCents (raised to the profit floor if lower; omit for the suggested price), title, status (draft|active, default draft).", inputSchema: { type: "object", properties: { supplier: { type: "string" }, blankId: { type: "string" }, designId: { type: "string" }, designUrl: { type: "string" }, tone: { type: "string" }, placement: { type: "string" }, colors: { type: "array", items: { type: "string" } }, sizes: { type: "array", items: { type: "string" } }, priceCents: { type: "integer" }, title: { type: "string" }, description: { type: "string" }, status: { type: "string" } }, required: ["supplier", "blankId"] } },
  { name: "sync_stock", description: "Refresh supplier stock and cost. Out-of-stock products are hidden when that guardrail is on.", inputSchema: { type: "object", properties: {} } },
  { name: "list_orders", description: "List recent orders.", inputSchema: { type: "object", properties: { limit: { type: "integer" } } } },
  { name: "get_order", description: "Read one order, including payment status and tracking.", inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] } },
  { name: "refund_order", description: "Cancel and refund an order: refunds the customer through Stripe, cancels the supplier order where the supplier allows it (a full refund only), records the refund on the order, and emails the customer. Requires confirm: true. amountCents is optional and defaults to the full remaining amount; a smaller amount is a partial refund and leaves the supplier order alone. reason is optional. If the supplier order cannot be cancelled the refund still goes through and the result carries a warning.", inputSchema: { type: "object", properties: { id: { type: "string", description: "Order id or order number." }, confirm: { type: "boolean", description: "Must be true to issue the refund." }, amountCents: { type: "integer" }, reason: { type: "string" } }, required: ["id", "confirm"] } },
  { name: "analytics_summary", description: "Page views, add-to-carts, checkouts, sales, and top countries by page views for this store.", inputSchema: { type: "object", properties: {} } },
  { name: "profit_report", description: "Per-product unit profit using the configured payment fees and supplier landed cost.", inputSchema: { type: "object", properties: {} } },
  { name: "list_suggestions", description: "List the approval queue.", inputSchema: { type: "object", properties: { status: { type: "string" } } } },
  { name: "approve_suggestion", description: "Approve one queued action. Price approvals are checked against the floor again.", inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] } },
  { name: "reject_suggestion", description: "Reject one queued action.", inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] } },
  { name: "generate_seo_copy", description: "Draft factual SEO copy. It is queued unless the key has owner scope and apply is true, and it is rejected if it makes unverifiable claims.", inputSchema: { type: "object", properties: { productId: { type: "string" }, apply: { type: "boolean" } }, required: ["productId"] } },
  { name: "list_modules", description: "List first-party modules for this store, including whether each is enabled and its last status. Secrets are never included.", inputSchema: { type: "object", properties: {} } },
  { name: "set_module_enabled", description: "Enable or disable one module for this store. Does not change module settings or prices.", inputSchema: { type: "object", properties: { id: { type: "string" }, enabled: { type: "boolean" } }, required: ["id", "enabled"] } },
] as const;

export type ToolName = (typeof MCP_TOOLS)[number]["name"];

export type StoreRules = {
  currency: string;
  paymentFeeBps: number;
  paymentFixedFeeCents: number;
  minProfitCents: number;
  shippingFlatCents: number;
  freeShippingThresholdCents: number | null;
  shipTo: string[];
  neverPriceBelowCost: boolean;
  requireApprovalForPrice: boolean;
  requireApprovalForAdSpend: boolean;
  blockAutomaticDiscounts: boolean;
  brand: string;
};

export type VariantView = { id: string; sku: string; title: string; priceCents: number; costCents: number; stock: number };
export type ProductView = {
  id: string;
  title: string;
  description: string;
  seoTitle: string;
  seoDescription: string;
  brand: string;
  status: string;
  variants: VariantView[];
};

export type ToolContext = {
  scope: Scope;
  store: StoreRules;
  listProducts(limit: number): Promise<ProductView[]>;
  getProduct(id: string): Promise<ProductView | null>;
  createProduct(input: { title: string; description: string; sku: string; brand: string; priceCents: number; costCents: number; stock: number }): Promise<ProductView>;
  updateProduct(id: string, patch: Record<string, unknown>): Promise<ProductView>;
  queueSuggestion(input: { type: string; title: string; reason: string; productId?: string; payload: unknown }): Promise<{ id: string }>;
  listOrders(limit: number): Promise<unknown[]>;
  getOrder(id: string): Promise<unknown | null>;
  refundOrder?(input: { id: string; amountCents: number | null; reason: string | null }): Promise<{ ok: true; [key: string]: unknown } | { ok: false; error: string }>;
  listSuggestions(status?: string): Promise<unknown[]>;
  applySuggestion(id: string): Promise<{ ok: boolean; error?: string }>;
  rejectSuggestion(id: string): Promise<{ ok: boolean; error?: string }>;
  importCj(cjProductId: string): Promise<ProductView>;
  importSupplierProduct?(connectorId: string, externalId: string): Promise<ProductView>;
  createPodTshirt?(input: Record<string, unknown>): Promise<unknown>;
  syncStock(): Promise<{ updated: number; hidden: number }>;
  analyticsSummary(): Promise<unknown>;
  profitReport(): Promise<unknown>;
  productFacts(id: string): Promise<{ title: string; description: string; variantTitles: string[]; brand: string } | null>;
  saveCopy(id: string, copy: ProductCopy): Promise<void>;
  completeAi(prompt: string): Promise<string | null>;
  configureStore(patch: StoreConfigPatch): Promise<Record<string, unknown>>;
  launchChecklist(): Promise<unknown>;
  listModules?(): Promise<unknown>;
  setModuleEnabled?(moduleId: string, enabled: boolean): Promise<unknown>;
};

export type ToolResult = { text: string; isError?: boolean };

export async function callTool(name: string, args: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult> {
  if (containsDiscountRequest(args)) {
    const decision = decideDiscount({ blockAutomaticDiscounts: ctx.store.blockAutomaticDiscounts });
    return fail(decision === "reject" ? "Discounts are not created automatically." : "This tool does not change prices. Enable quantity breaks, bundles, or upsells in Modules.");
  }
  switch (name) {
    case "configure_store":
    case "setup_store":
      return configureStore(args, ctx);
    case "launch_checklist":
      return ok(await ctx.launchChecklist());
    case "list_products":
      return ok(await ctx.listProducts(limitOf(args.limit)));
    case "create_product":
      return createProduct(args, ctx);
    case "update_product":
      return updateProduct(args, ctx);
    case "import_cj_product":
      return ok(await ctx.importCj(String(args.cjProductId || "")));
    case "list_suppliers":
      return ok(listConnectors());
    case "import_supplier_product": {
      const connectorId = String(args.connectorId || "").trim();
      const externalId = String(args.externalId || "").trim();
      if (!connectorId || !externalId) return fail("connectorId and externalId are required.");
      if (ctx.importSupplierProduct) return ok(await ctx.importSupplierProduct(connectorId, externalId));
      if (connectorId === "cj") return ok(await ctx.importCj(externalId));
      return fail("Supplier product import is not available in this context.");
    }
    case "create_pod_tshirt": {
      if (!ctx.createPodTshirt) return fail("T-shirt creation is not available in this context.");
      if (typeof args.supplier !== "string" || typeof args.blankId !== "string") return fail("supplier and blankId are required.");
      if (typeof args.designId !== "string" && typeof args.designUrl !== "string") return fail("Provide designId (a prebuilt studio design) or designUrl (a public https PNG).");
      try {
        return ok(await ctx.createPodTshirt(args));
      } catch (error) {
        return fail(error instanceof Error ? error.message : "T-shirt creation failed.");
      }
    }
    case "sync_stock":
      return ok(await ctx.syncStock());
    case "list_orders":
      return ok(await ctx.listOrders(limitOf(args.limit)));
    case "get_order": {
      const order = await ctx.getOrder(String(args.id || ""));
      return order ? ok(order) : fail("Order not found.");
    }
    case "refund_order": {
      if (!ctx.refundOrder) return fail("Refunds are not available in this context.");
      if (args.confirm !== true) return fail("Set confirm: true to refund this order. Nothing was refunded.");
      const id = typeof args.id === "string" || typeof args.id === "number" ? String(args.id).trim() : "";
      if (!id) return fail("id is required.");
      let amountCents: number | null = null;
      if (args.amountCents !== undefined && args.amountCents !== null) {
        if (typeof args.amountCents !== "number" || !Number.isInteger(args.amountCents) || args.amountCents <= 0) return fail("amountCents must be a positive whole number of cents.");
        amountCents = args.amountCents;
      }
      try {
        const result = await ctx.refundOrder({ id, amountCents, reason: typeof args.reason === "string" ? args.reason : null });
        return result.ok ? ok(result) : fail(result.error);
      } catch (error) {
        return fail(error instanceof Error ? error.message : "Refund failed.");
      }
    }
    case "analytics_summary":
      return ok(await ctx.analyticsSummary());
    case "profit_report":
      return ok(await ctx.profitReport());
    case "list_suggestions":
      return ok(await ctx.listSuggestions(typeof args.status === "string" ? args.status : undefined));
    case "approve_suggestion":
      return asResult(await ctx.applySuggestion(String(args.id || "")));
    case "reject_suggestion":
      return asResult(await ctx.rejectSuggestion(String(args.id || "")));
    case "generate_seo_copy":
      return generateSeo(args, ctx);
    case "list_modules":
      if (!ctx.listModules) return fail("Module status is not available.");
      return ok(scrubSecrets(await ctx.listModules()));
    case "set_module_enabled": {
      if (!ctx.setModuleEnabled) return fail("Module toggles are not available.");
      if (typeof args.id !== "string" || typeof args.enabled !== "boolean") return fail("id and enabled are required.");
      if (!getModule(args.id)) return fail(`Unknown module ${args.id}.`);
      return ok(scrubSecrets(await ctx.setModuleEnabled(args.id, args.enabled)));
    }
    default:
      return fail(`Unknown tool ${name}.`);
  }
}

async function configureStore(args: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult> {
  const parsed = parseStoreConfig(args, ctx.store.brand);
  if (!parsed.ok) return fail(parsed.error);
  const saved = await ctx.configureStore(parsed.patch);
  if (parsed.patch.name) ctx.store.brand = parsed.patch.name;
  if (parsed.patch.currency) ctx.store.currency = parsed.patch.currency;
  if (parsed.patch.shipToCountries) ctx.store.shipTo = parsed.patch.shipToCountries.split(",");
  if (parsed.patch.shippingFlatCents != null) ctx.store.shippingFlatCents = parsed.patch.shippingFlatCents;
  if (parsed.patch.freeShippingThresholdCents !== undefined) ctx.store.freeShippingThresholdCents = parsed.patch.freeShippingThresholdCents;
  return ok(saved);
}

async function createProduct(args: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult> {
  const priceCents = numberArg(args.priceCents);
  const costCents = numberArg(args.costCents);
  if (priceCents == null || costCents == null || typeof args.title !== "string") {
    return fail("title, priceCents, and costCents are required.");
  }
  const floorCents = priceFloor(ctx, costCents);
  if (decidePriceChange({
    currentCents: -1,
    nextCents: priceCents,
    floorCents,
    scope: ctx.scope,
    neverPriceBelowCost: ctx.store.neverPriceBelowCost,
    requireApprovalForPrice: false,
  }) === "reject") {
    return fail(`Price must be at least ${floorCents} cents to clear cost plus the minimum profit.`);
  }
  const product = await ctx.createProduct({
    title: args.title,
    description: typeof args.description === "string" ? args.description : "",
    sku: typeof args.sku === "string" ? args.sku : "",
    brand: typeof args.brand === "string" ? args.brand : ctx.store.brand,
    priceCents,
    costCents,
    stock: numberArg(args.stock) ?? 0,
  });
  return ok(product);
}

async function updateProduct(args: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult> {
  const id = String(args.id || "");
  const product = await ctx.getProduct(id);
  if (!product) return fail("Product not found.");
  const notes: string[] = [];
  if (args.adSpendCents != null) {
    const decision = decideSpendChange({
      scope: ctx.scope,
      requireApprovalForAdSpend: ctx.store.requireApprovalForAdSpend,
    });
    const suggestion = await ctx.queueSuggestion({
      type: "ad_spend",
      title: `Ad spend for ${product.title}`,
      reason: "Ad spend is recorded for approval. This version does not buy ads.",
      productId: product.id,
      payload: { adSpendCents: numberArg(args.adSpendCents), scope: ctx.scope },
    });
    if (decision === "apply") {
      await ctx.applySuggestion(suggestion.id);
      notes.push("Recorded the ad-spend figure as approved. No ad platform is connected, so nothing was spent.");
    } else {
      notes.push(`Queued ad spend ${suggestion.id} for approval. Nothing was spent.`);
    }
  }
  const patch: Record<string, unknown> = {};
  for (const key of ["title", "description", "seoTitle", "seoDescription", "status", "stock", "variantId"] as const) {
    if (args[key] !== undefined) patch[key] = args[key];
  }
  if (args.priceCents !== undefined) {
    const priceCents = numberArg(args.priceCents);
    const variant = product.variants.find((item) => item.id === args.variantId) ?? product.variants[0];
    if (priceCents == null || !variant) return fail("A variant price needs priceCents and an existing variant.");
    const decision = decidePriceChange({
      currentCents: variant.priceCents,
      nextCents: priceCents,
      floorCents: priceFloor(ctx, variant.costCents),
      scope: ctx.scope,
      neverPriceBelowCost: ctx.store.neverPriceBelowCost,
      requireApprovalForPrice: ctx.store.requireApprovalForPrice,
    });
    if (decision === "reject") return fail("That price is below cost plus the minimum profit.");
    if (decision === "queue") {
      const suggestion = await ctx.queueSuggestion({
        type: "price_change",
        title: `Price change for ${product.title}`,
        reason: "An admin key cannot change price without approval.",
        productId: product.id,
        payload: { variantId: variant.id, proposedPriceCents: priceCents, currentPriceCents: variant.priceCents },
      });
      notes.push(`Queued price change ${suggestion.id}. The live price is unchanged.`);
    } else if (decision === "apply") {
      patch.priceCents = priceCents;
      patch.variantId = variant.id;
    }
  }
  const updated = Object.keys(patch).length ? await ctx.updateProduct(id, patch) : product;
  return ok({ product: updated, notes });
}

async function generateSeo(args: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult> {
  const productId = String(args.productId || "");
  const facts = await ctx.productFacts(productId);
  if (!facts) return fail("Product not found.");
  const fallback = JSON.stringify(templateCopy({ ...facts, shipTo: ctx.store.shipTo }));
  const generated = await generateProductCopy({
    facts: JSON.stringify({ ...facts, shipTo: ctx.store.shipTo }),
    complete: async (prompt) => (await ctx.completeAi(prompt)) ?? fallback,
  });
  if (!generated.ok) return fail(`Copy rejected: ${generated.violations.join(", ")}`);
  const copy = generated.copy;
  const applyNow = args.apply === true && ctx.scope === "owner";
  if (applyNow) {
    await ctx.saveCopy(productId, copy);
    return ok({ applied: true, copy });
  }
  const suggestion = await ctx.queueSuggestion({
    type: "copy_ab",
    title: `SEO copy for ${facts.title}`,
    reason: "Generated copy waits for approval before it replaces the live text.",
    productId,
    payload: copy,
  });
  return ok({ applied: false, suggestionId: suggestion.id, copy });
}

function priceFloor(ctx: ToolContext, costCents: number): number {
  return minimumPriceCents({
    supplierLandedCostCents: costCents,
    paymentFeeBps: ctx.store.paymentFeeBps,
    paymentFixedFeeCents: ctx.store.paymentFixedFeeCents,
    minProfitCents: ctx.store.minProfitCents,
    shippingFlatCents: ctx.store.shippingFlatCents,
    freeShippingThresholdCents: ctx.store.freeShippingThresholdCents,
  });
}

function limitOf(value: unknown): number {
  const number = numberArg(value);
  if (!number || number < 1) return 50;
  return Math.min(100, number);
}

function numberArg(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isInteger(value)) return null;
  return value;
}

function ok(value: unknown): ToolResult {
  return { text: JSON.stringify(value, null, 2) };
}

function fail(text: string): ToolResult {
  return { text, isError: true };
}

function asResult(result: { ok: boolean; error?: string }): ToolResult {
  return result.ok ? ok(result) : fail(result.error || "Request failed.");
}
