import { describe, expect, it } from "vitest";
import { visibleFeedItems } from "../feed/google";
import { SHOP_SYSTEM } from "./complete";
import { mockShopJson } from "./mock";
import { planShop, SAMPLE_NOTE, type ShopAnswers } from "./plan";
import { presentationFromConfig } from "./present";
import { screenShopCopy } from "./screen";

const answers: ShopAnswers = {
  description: "Handmade candles for small apartments.",
  name: "Wick Room",
  country: "DE",
  currency: "EUR",
  look: "linen",
};

const fixture = JSON.stringify({
  name: "Wick Room",
  tagline: "Small-batch candles for a one-room apartment.",
  heroHeadline: "Light for a small room",
  heroSub: "A draft shop. Sample products are not for sale yet.",
  about: "Wick Room is a starter shop. Edit the products before you take payment.",
  policies: {
    shipping: "Orders ship to Germany once you set a rate.",
    returns: "Write a returns window before you sell.",
    privacy: "The store keeps the email and address needed to ship an order.",
    terms: "Prices will be shown in EUR after you set them.",
  },
  categories: [
    { title: "Candles", description: "Sample candles you can replace." },
    { title: "Holders", description: "Sample holders you can replace." },
  ],
  products: [
    { title: "Linen candle", description: "A sample candle for a small table.", category: "Candles" },
    { title: "Travel tin", description: "A sample tin. Rated 5 stars by happy customers.", category: "Candles" },
    { title: "Clay holder", description: "A sample holder for one candle.", category: "Holders" },
    { title: "Gift box", description: "Our bestseller with thousands of sales.", category: "Holders" },
  ],
});

describe("quick setup generation mapping", () => {
  it("maps a shop into draft products with no price and no sales claims", () => {
    const planned = planShop(fixture, answers);
    expect(planned.ok).toBe(true);
    if (!planned.ok) return;
    expect(planned.plan.store.name).toBe("Wick Room");
    expect(planned.plan.store.currency).toBe("EUR");
    expect(planned.plan.store.shipToCountries).toBe("DE");
    expect(planned.plan.store.themeAccent).toBe("#9a4a2a");
    expect(planned.plan.store.shippingFlatCents).toBe(0);
    expect(planned.plan.store.policyShipping).toMatch(/starter draft/i);
    expect(planned.plan.products.map((product) => product.title)).toEqual(["Linen candle", "Clay holder"]);
    for (const product of planned.plan.products) {
      expect(product.status).toBe("draft");
      expect(product.supplierConnector).toBe("quick-setup");
      expect(product.priceCents).toBe(0);
      expect(product.stock).toBe(0);
      expect(product.imageUrl).toBe(`/media/placeholder/${product.slug}`);
      expect(product.description).toContain(SAMPLE_NOTE);
      expect(screenShopCopy(`${product.title} ${product.description}`).ok).toBe(true);
    }
    const feed = visibleFeedItems(
      planned.plan.products.map((product) => ({
        sku: product.sku,
        title: "Sample",
        productTitle: product.title,
        description: product.description,
        slug: product.slug,
        imageUrl: product.imageUrl,
        priceCents: product.priceCents,
        stock: product.stock,
        brand: product.brand,
        itemGroupId: product.slug,
        status: product.status,
      })),
      true,
    );
    expect(feed).toEqual([]);
  });

  it("rejects a shop name that makes a sales claim", () => {
    const raw = fixture.replace("Wick Room", "Bestseller Wick Room");
    const planned = planShop(raw, { ...answers, name: "" });
    expect(planned.ok).toBe(false);
  });

  it("builds a clean shop from the local mock", () => {
    const planned = planShop(mockShopJson(answers), answers);
    expect(planned.ok).toBe(true);
    if (!planned.ok) return;
    expect(planned.plan.products.length).toBeGreaterThanOrEqual(2);
    expect(SHOP_SYSTEM.toLowerCase()).toContain("do not invent reviews");
  });

  it("drops the stored key when building the public presentation", () => {
    const secret = "sk-or-v1-super-secret-api-key-xyz";
    const view = presentationFromConfig({
      origin: "quick-setup",
      provider: "openrouter",
      model: "openai/gpt-4o-mini",
      keyCipher: `v1.iv.tag.${secret}`,
      description: answers.description,
      shopName: "Wick Room",
      country: "DE",
      currency: "EUR",
      look: "linen",
      heroHeadline: "Light for a small room",
      heroSub: "Draft shop.",
      about: "Edit before you sell.",
      generatedAt: "2026-12-17T00:00:00.000Z",
      bound: false,
    });
    expect(view?.heroHeadline).toBe("Light for a small room");
    expect(JSON.stringify(view)).not.toContain(secret);
    expect(JSON.stringify(view)).not.toContain("keyCipher");
  });
});
