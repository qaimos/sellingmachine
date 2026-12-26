import { randomBytes } from "node:crypto";
import { db } from "../db";
import { matchStore } from "../host";
import { readConfigJson } from "../modules/secrets";
import { QUICK_SETUP_MODULE, parseQuickConfig, type QuickConfig } from "./config";
import type { ShopPlan } from "./plan";
import { saveQuickSetupTheme } from "../storefront/theme-store";

export type StoreRow = {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  domain: string;
  aliases: string;
  currency: string;
  shippingFlatCents: number;
  freeShippingThresholdCents: number | null;
  shipToCountries: string;
  policyShipping: string;
  policyReturns: string;
  policyPrivacy: string;
  policyTerms: string;
  themeBackground: string;
  themeInk: string;
  themeAccent: string;
};

export type QuickRepo = {
  stores(): Promise<StoreRow[]>;
  orders(storeId: string): Promise<number>;
  products(storeId: string): Promise<{ status: string; supplierConnector: string | null }[]>;
  config(storeId: string): Promise<QuickConfig | null>;
  saveConfig(storeId: string, config: QuickConfig): Promise<void>;
  createStore(input: Omit<StoreRow, "id">): Promise<StoreRow>;
  updateStore(id: string, patch: Partial<Omit<StoreRow, "id">>): Promise<void>;
  replaceDrafts(storeId: string, plan: ShopPlan): Promise<void>;
  clearDrafts(storeId: string): Promise<void>;
  /** Optional: record the design look chosen in Quick setup ("default" for classic looks). */
  saveTheme?(storeId: string, look: string): Promise<void>;
};

const DRAFT_POLICIES = {
  policyShipping: "Starter draft. The shipping rate is not confirmed yet. Replace this before you sell.",
  policyReturns: "Starter draft. Replace this returns policy before you sell.",
  policyPrivacy: "Starter draft. Replace this privacy policy before you sell.",
  policyTerms: "Starter draft. Replace these terms before you sell.",
};

export function shellStoreInput(): Omit<StoreRow, "id"> {
  const leaf = `draft-${randomBytes(4).toString("hex")}`;
  return {
    slug: leaf,
    name: "New shop",
    tagline: "Draft shop. Nothing here is for sale yet.",
    domain: `${leaf}.shop.local`,
    aliases: "",
    currency: "USD",
    shippingFlatCents: 0,
    freeShippingThresholdCents: null,
    shipToCountries: "US",
    themeBackground: "#f4efe6",
    themeInk: "#1c1915",
    themeAccent: "#9a4a2a",
    ...DRAFT_POLICIES,
  };
}

function rowFrom(store: {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  domain: string;
  aliases: string;
  currency: string;
  shippingFlatCents: number;
  freeShippingThresholdCents: number | null;
  shipToCountries: string;
  policyShipping: string;
  policyReturns: string;
  policyPrivacy: string;
  policyTerms: string;
  themeBackground: string;
  themeInk: string;
  themeAccent: string;
}): StoreRow {
  return {
    id: store.id,
    slug: store.slug,
    name: store.name,
    tagline: store.tagline,
    domain: store.domain,
    aliases: store.aliases,
    currency: store.currency,
    shippingFlatCents: store.shippingFlatCents,
    freeShippingThresholdCents: store.freeShippingThresholdCents,
    shipToCountries: store.shipToCountries,
    policyShipping: store.policyShipping,
    policyReturns: store.policyReturns,
    policyPrivacy: store.policyPrivacy,
    policyTerms: store.policyTerms,
    themeBackground: store.themeBackground,
    themeInk: store.themeInk,
    themeAccent: store.themeAccent,
  };
}

export function prismaQuickRepo(): QuickRepo {
  const client = db();
  return {
    async stores() {
      const rows = await client.store.findMany();
      return rows.map(rowFrom);
    },
    async orders(storeId) {
      return client.order.count({ where: { storeId } });
    },
    async products(storeId) {
      const rows = await client.product.findMany({
        where: { storeId },
        select: { status: true, supplierConnector: true },
      });
      return rows;
    },
    async config(storeId) {
      const row = await client.storeModule.findUnique({
        where: { storeId_moduleId: { storeId, moduleId: QUICK_SETUP_MODULE } },
      });
      if (!row) return null;
      return parseQuickConfig(readConfigJson(row.configJson));
    },
    async saveConfig(storeId, config) {
      const configJson = JSON.stringify(config);
      await client.storeModule.upsert({
        where: { storeId_moduleId: { storeId, moduleId: QUICK_SETUP_MODULE } },
        create: { storeId, moduleId: QUICK_SETUP_MODULE, enabled: true, configJson },
        update: { enabled: true, configJson },
      });
    },
    async createStore(input) {
      const created = await client.store.create({ data: input });
      return rowFrom(created);
    },
    async updateStore(id, patch) {
      await client.store.update({ where: { id }, data: patch });
    },
    async replaceDrafts(storeId, plan) {
      await client.product.deleteMany({
        where: { storeId, status: "draft", supplierConnector: "quick-setup" },
      });
      for (const collection of plan.collections) {
        await client.collection.upsert({
          where: { storeId_slug: { storeId, slug: collection.slug } },
          update: { title: collection.title, description: collection.description },
          create: { storeId, slug: collection.slug, title: collection.title, description: collection.description },
        });
      }
      const collections = await client.collection.findMany({ where: { storeId } });
      const bySlug = new Map(collections.map((collection) => [collection.slug, collection.id]));
      for (const product of plan.products) {
        let slug = product.slug;
        let n = 2;
        while (await client.product.findUnique({ where: { storeId_slug: { storeId, slug } } })) {
          slug = `${product.slug}-${n++}`;
        }
        const collectionId = bySlug.get(product.collectionSlug);
        await client.product.create({
          data: {
            storeId,
            slug,
            title: product.title,
            description: product.description,
            seoTitle: product.seoTitle,
            seoDescription: product.seoDescription,
            brand: product.brand,
            status: "draft",
            supplierConnector: "quick-setup",
            images: { create: [{ url: product.imageUrl, alt: product.alt, position: 0 }] },
            variants: {
              create: [{
                sku: product.sku,
                title: "Sample",
                priceCents: 0,
                costCents: 0,
                stock: 0,
                optionsJson: "{}",
              }],
            },
            metric: { create: {} },
            ...(collectionId ? { collections: { create: [{ collectionId }] } } : {}),
          },
        });
      }
    },
    async clearDrafts(storeId) {
      await client.product.deleteMany({
        where: { storeId, status: "draft", supplierConnector: "quick-setup" },
      });
    },
    async saveTheme(storeId, look) {
      await saveQuickSetupTheme(storeId, look);
    },
  };
}

export function storeForHost(stores: StoreRow[], host: string): StoreRow | null {
  return matchStore(stores, host) ?? null;
}
