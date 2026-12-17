import type { QuickConfig } from "./config";
import type { ShopPlan } from "./plan";
import type { QuickRepo, StoreRow } from "./repo";

type MemoryProduct = {
  status: string;
  supplierConnector: string | null;
  slug: string;
  title: string;
  priceCents: number;
  imageUrl: string;
  collectionSlug: string;
};

export type MemoryRepo = QuickRepo & {
  snapshot(): {
    stores: StoreRow[];
    products: Record<string, MemoryProduct[]>;
    configs: Record<string, QuickConfig>;
    orders: Record<string, number>;
  };
};

export function createMemoryRepo(seed: StoreRow[] = []): MemoryRepo {
  const stores = seed.map((store) => ({ ...store }));
  const products = new Map<string, MemoryProduct[]>();
  const configs = new Map<string, QuickConfig>();
  const orders = new Map<string, number>();
  let sequence = 1;

  const repo: MemoryRepo = {
    async stores() {
      return stores.map((store) => ({ ...store }));
    },
    async orders(storeId) {
      return orders.get(storeId) ?? 0;
    },
    async products(storeId) {
      return (products.get(storeId) ?? []).map((product) => ({
        status: product.status,
        supplierConnector: product.supplierConnector,
      }));
    },
    async config(storeId) {
      const config = configs.get(storeId);
      return config ? { ...config } : null;
    },
    async saveConfig(storeId, config) {
      configs.set(storeId, { ...config });
    },
    async createStore(input) {
      if (stores.some((store) => store.slug === input.slug || store.domain === input.domain)) {
        throw new Error("Store slug or domain is already used.");
      }
      const created: StoreRow = { ...input, id: `store_${sequence++}` };
      stores.push(created);
      return { ...created };
    },
    async updateStore(id, patch) {
      const store = stores.find((item) => item.id === id);
      if (!store) throw new Error("Store not found.");
      Object.assign(store, patch);
    },
    async replaceDrafts(storeId, plan) {
      const kept = (products.get(storeId) ?? []).filter(
        (product) => !(product.status === "draft" && product.supplierConnector === "quick-setup"),
      );
      const next = plan.products.map((product) => ({
        status: product.status,
        supplierConnector: product.supplierConnector,
        slug: product.slug,
        title: product.title,
        priceCents: product.priceCents,
        imageUrl: product.imageUrl,
        collectionSlug: product.collectionSlug,
      }));
      products.set(storeId, [...kept, ...next]);
    },
    async clearDrafts(storeId) {
      const kept = (products.get(storeId) ?? []).filter(
        (product) => !(product.status === "draft" && product.supplierConnector === "quick-setup"),
      );
      products.set(storeId, kept);
    },
    snapshot() {
      const productSnap: Record<string, MemoryProduct[]> = {};
      for (const [id, rows] of products) productSnap[id] = rows.map((row) => ({ ...row }));
      const configSnap: Record<string, QuickConfig> = {};
      for (const [id, config] of configs) configSnap[id] = { ...config };
      const orderSnap: Record<string, number> = {};
      for (const [id, count] of orders) orderSnap[id] = count;
      return { stores: stores.map((store) => ({ ...store })), products: productSnap, configs: configSnap, orders: orderSnap };
    },
  };

  return Object.assign(repo, {
    /** Test helper. Not part of QuickRepo. */
    setOrders(storeId: string, count: number) {
      orders.set(storeId, count);
    },
    addProduct(storeId: string, product: MemoryProduct) {
      const rows = products.get(storeId) ?? [];
      rows.push(product);
      products.set(storeId, rows);
    },
  });
}

export type MemoryHarness = ReturnType<typeof createMemoryRepo> & {
  setOrders(storeId: string, count: number): void;
  addProduct(storeId: string, product: MemoryProduct): void;
};

export function memoryRepo(seed?: StoreRow[]): MemoryHarness {
  return createMemoryRepo(seed) as MemoryHarness;
}

export function blankStore(overrides: Partial<StoreRow> & Pick<StoreRow, "id" | "slug" | "domain" | "name">): StoreRow {
  return {
    tagline: "Existing shop",
    aliases: "",
    currency: "USD",
    shippingFlatCents: 695,
    freeShippingThresholdCents: 2500,
    shipToCountries: "US",
    policyShipping: "Ships to US addresses.",
    policyReturns: "Returns within 7 days.",
    policyPrivacy: "We store the order.",
    policyTerms: "Prices in USD.",
    themeBackground: "#f7f4ee",
    themeInk: "#1f2a2e",
    themeAccent: "#2f5d46",
    ...overrides,
  };
}
