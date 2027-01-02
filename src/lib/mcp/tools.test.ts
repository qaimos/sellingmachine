import { describe, expect, it } from "vitest";
import { handleMcpRequest } from "./http";
import { buildLaunchChecklist } from "./setup";
import { MCP_TOOLS, callTool, type ProductView, type ToolContext } from "./tools";

const product: ProductView = {
  id: "p1",
  title: "Stoneware dripper",
  description: "Matte stoneware sized for a 02 filter.",
  seoTitle: "Stoneware dripper",
  seoDescription: "Matte stoneware sized for a 02 filter.",
  brand: "Kiln & Co.",
  status: "active",
  variants: [{ id: "v1", sku: "DRIP", title: "Natural", priceCents: 3200, costCents: 1100, stock: 4 }],
};

function context(scope: "admin" | "owner" = "admin"): ToolContext & {
  queued: { type: string; id: string }[];
  updates: Record<string, unknown>[];
  applied: string[];
} {
  const queued: { type: string; id: string }[] = [];
  const updates: Record<string, unknown>[] = [];
  const applied: string[] = [];
  const ctx: ToolContext & { queued: typeof queued; updates: Record<string, unknown>[]; applied: string[] } = {
    scope,
    store: {
      currency: "USD",
      paymentFeeBps: 290,
      paymentFixedFeeCents: 30,
      minProfitCents: 500,
      shippingFlatCents: 695,
      freeShippingThresholdCents: 7500,
      shipTo: ["US", "CA", "GB"],
      neverPriceBelowCost: true,
      requireApprovalForPrice: true,
      requireApprovalForAdSpend: true,
      blockAutomaticDiscounts: true,
      brand: "Kiln & Co.",
    },
    queued,
    updates,
    applied,
    async listProducts() {
      return [product];
    },
    async getProduct(id) {
      return id === product.id ? product : null;
    },
    async createProduct(input) {
      return { ...product, id: "new", title: input.title, variants: [{ ...product.variants[0]!, priceCents: input.priceCents, costCents: input.costCents }] };
    },
    async updateProduct(_id, patch) {
      updates.push(patch);
      return product;
    },
    async queueSuggestion(input) {
      const id = `sug_${queued.length + 1}`;
      queued.push({ type: input.type, id });
      return { id };
    },
    async listOrders() {
      return [];
    },
    async getOrder() {
      return null;
    },
    async listSuggestions() {
      return queued;
    },
    async applySuggestion(id) {
      applied.push(id);
      return { ok: true };
    },
    async rejectSuggestion(id) {
      return { ok: true, error: id ? undefined : "missing" };
    },
    async importCj() {
      return product;
    },
    async syncStock() {
      return { updated: 1, hidden: 0 };
    },
    async analyticsSummary() {
      return { views: 3 };
    },
    async profitReport() {
      return [];
    },
    async productFacts() {
      return { title: product.title, description: product.description, variantTitles: ["Natural"], brand: product.brand };
    },
    async saveCopy() {
      updates.push({ copy: true });
    },
    async completeAi() {
      return null;
    },
    async configureStore(patch) {
      updates.push(patch);
      return { ...patch, id: "store_1" };
    },
    async launchChecklist() {
      return buildLaunchChecklist({
        origin: "https://shop.example",
        storeName: "Kiln & Co.",
        domain: "shop.example",
        productCount: 0,
        activeProductCount: 0,
        stripeConfigured: false,
        stripeWebhookConfigured: false,
        cjConfigured: false,
        resendConfigured: false,
        emailFromConfigured: false,
        googleMerchantPushConfigured: false,
        adminPasswordConfigured: true,
      });
    },
  };
  return ctx;
}

describe("MCP tools", () => {
  it("lists the admin tools", () => {
    expect(MCP_TOOLS.map((tool) => tool.name)).toEqual([
      "configure_store",
      "launch_checklist",
      "list_products",
      "create_product",
      "update_product",
      "import_cj_product",
      "list_suppliers",
      "import_supplier_product",
      "create_pod_tshirt",
      "sync_stock",
      "list_orders",
      "get_order",
      "refund_order",
      "analytics_summary",
      "profit_report",
      "list_suggestions",
      "approve_suggestion",
      "reject_suggestion",
      "generate_seo_copy",
      "list_modules",
      "set_module_enabled",
    ]);
  });

  it("rejects a price under the floor and queues an admin price change", async () => {
    const admin = context("admin");
    const below = await callTool("update_product", { id: "p1", priceCents: 100 }, admin);
    expect(below.isError).toBe(true);
    expect(admin.updates).toEqual([]);
    const queued = await callTool("update_product", { id: "p1", priceCents: 4000 }, admin);
    expect(queued.isError).toBeUndefined();
    expect(admin.queued.map((item) => item.type)).toEqual(["price_change"]);
    expect(admin.updates).toEqual([]);
    const owner = context("owner");
    await callTool("update_product", { id: "p1", priceCents: 4000 }, owner);
    expect(owner.updates[0]).toMatchObject({ priceCents: 4000 });
  });

  it("queues ad spend for an admin and does not create discounts", async () => {
    const admin = context("admin");
    await callTool("update_product", { id: "p1", adSpendCents: 2500 }, admin);
    expect(admin.queued[0]?.type).toBe("ad_spend");
    expect(admin.applied).toEqual([]);
    const owner = context("owner");
    const result = await callTool("update_product", { id: "p1", adSpendCents: 2500 }, owner);
    expect(result.text).toContain("nothing was spent");
    expect(owner.applied).toEqual(["sug_1"]);
    const discount = await callTool("update_product", { id: "p1", discountPercent: 20 }, admin);
    expect(discount.isError).toBe(true);
    expect(discount.text).toMatch(/[Dd]iscount/);
  });

  it("queues generated copy and refuses unverifiable claims", async () => {
    const admin = context("admin");
    const queued = await callTool("generate_seo_copy", { productId: "p1" }, admin);
    expect(queued.isError).toBeUndefined();
    expect(admin.queued[0]?.type).toBe("copy_ab");
    admin.completeAi = async () => '{"title":"Best dripper","description":"Cures dull coffee.","seoTitle":"Best dripper","seoDescription":"Act now"}';
    const blocked = await callTool("generate_seo_copy", { productId: "p1" }, admin);
    expect(blocked.isError).toBe(true);
  });

  it("speaks streamable HTTP and requires the API key", async () => {
    const denied = await handleMcpRequest({
      method: "POST",
      header: () => null,
      body: "{}",
      authenticate: async () => null,
    });
    expect(denied.status).toBe(401);
    const ctx = context("owner");
    const init = await handleMcpRequest({
      method: "POST",
      header: (name) => (name === "authorization" ? "Bearer sm_owner_test" : null),
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26" } }),
      authenticate: async () => ctx,
    });
    expect(init.status).toBe(200);
    expect(init.headers["mcp-session-id"]).toBeTruthy();
    expect(init.body).toContain("sellingmachine");
    const listed = await handleMcpRequest({
      method: "POST",
      header: (name) => (name === "authorization" ? "Bearer sm_owner_test" : null),
      body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" }),
      authenticate: async () => ctx,
    });
    expect(listed.body).toContain("import_cj_product");
    expect(listed.body).toContain("configure_store");
    expect(listed.body).toContain("launch_checklist");
  });

  it("configures a store in one call and reports a launch checklist", async () => {
    const owner = context("owner");
    const configured = await callTool("configure_store", {
      name: "Field Supply",
      domain: "https://field.example/shop",
      tagline: "Canvas bags and steel bottles.",
      currency: "usd",
      shippingRate: 5.5,
      freeShippingThreshold: 60,
      shipTo: ["US", "CA"],
      themeAccent: "#d8431a",
      policies: "template",
    }, owner);
    expect(configured.isError).toBeUndefined();
    expect(owner.updates.at(-1)).toMatchObject({
      name: "Field Supply",
      domain: "field.example",
      currency: "USD",
      shippingFlatCents: 550,
      freeShippingThresholdCents: 6000,
      shipToCountries: "US,CA",
      themeAccent: "#d8431a",
    });
    const alias = await callTool("setup_store", { tagline: "Steel bottles for the road." }, owner);
    expect(alias.isError).toBeUndefined();
    const hype = await callTool("configure_store", { tagline: "The best bottles, act now." }, owner);
    expect(hype.isError).toBe(true);
    const checklist = await callTool("launch_checklist", {}, owner);
    const body = JSON.parse(checklist.text) as { feedUrl: string; productCount: number; readyToCharge: boolean; items: { id: string; ok: boolean; detail: string; next: string }[] };
    expect(body.feedUrl).toBe("https://shop.example/feeds/google.xml");
    expect(body.productCount).toBe(0);
    expect(body.readyToCharge).toBe(false);
    expect(body.items.find((item) => item.id === "stripe")?.next).toMatch(/STRIPE_SECRET_KEY/);
    expect(body.items.find((item) => item.id === "google_feed")?.detail).toBe(body.feedUrl);
  });

  it("lists module status without secrets and toggles only the enabled flag", async () => {
    const owner = context("owner");
    const missing = await callTool("list_modules", {}, owner);
    expect(missing.isError).toBe(true);
    owner.listModules = async () => ({ serviceAccountPrivateKey: "super-secret-key", enabled: false });
    const listed = await callTool("list_modules", {}, owner);
    expect(listed.text).not.toContain("super-secret-key");
    expect(listed.text).toContain('"serviceAccountPrivateKey": ""');
    let enabled: boolean | undefined;
    owner.setModuleEnabled = async (id, next) => {
      enabled = next;
      return { id, enabled: next, aliexpressAppSecret: "hidden-secret" };
    };
    const toggled = await callTool("set_module_enabled", { id: "conversion", enabled: true }, owner);
    expect(toggled.isError).toBeUndefined();
    expect(enabled).toBe(true);
    expect(toggled.text).not.toContain("hidden-secret");
    const unknown = await callTool("set_module_enabled", { id: "nope", enabled: true }, owner);
    expect(unknown.isError).toBe(true);
  });
});

describe("refund_order", () => {
  it("is listed and requires confirm: true", async () => {
    expect(MCP_TOOLS.some((tool) => tool.name === "refund_order")).toBe(true);
    const calls: unknown[] = [];
    const ctx = { ...context(), refundOrder: async (input: unknown) => { calls.push(input); return { ok: true as const, status: "refunded" }; } };
    const refused = await callTool("refund_order", { id: "ord_1" }, ctx);
    expect(refused.isError).toBe(true);
    expect(calls).toHaveLength(0);
    const done = await callTool("refund_order", { id: "ord_1", confirm: true, amountCents: 500 }, ctx);
    expect(done.isError).toBeFalsy();
    expect(calls).toEqual([{ id: "ord_1", amountCents: 500, reason: null }]);
    const bad = await callTool("refund_order", { id: "ord_1", confirm: true, amountCents: 1.5 }, ctx);
    expect(bad.isError).toBe(true);
  });
});
