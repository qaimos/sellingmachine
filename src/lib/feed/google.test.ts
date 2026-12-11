import { describe, expect, it } from "vitest";
import { buildGoogleFeedTsv, buildGoogleFeedXml, toContentApiProduct, type FeedStore, type FeedVariant } from "./google";

const store: FeedStore = {
  name: "Kiln & Co.",
  currency: "USD",
  shipTo: ["US", "CA"],
  shippingFlatCents: 695,
  freeShippingThresholdCents: 7500,
};

const live: FeedVariant = {
  sku: "DRIP-NAT",
  title: "Natural",
  productTitle: "Stoneware dripper & stand",
  description: "Matte stoneware sized for a 02 filter.",
  slug: "stoneware-dripper",
  imageUrl: "/products/dripper.png",
  priceCents: 3200,
  stock: 8,
  brand: "Kiln & Co.",
  condition: "new",
  itemGroupId: "prod_dripper",
  status: "active",
};

describe("Google product feed", () => {
  it("includes the required attributes and escapes XML", () => {
    const xml = buildGoogleFeedXml(store, [live], "https://shop.example");
    for (const tag of [
      "<g:id>DRIP-NAT</g:id>",
      "<g:title>",
      "<g:description>",
      "<g:link>https://shop.example/products/stoneware-dripper</g:link>",
      "<g:image_link>https://shop.example/products/dripper.png</g:image_link>",
      "<g:availability>in_stock</g:availability>",
      "<g:price>32.00 USD</g:price>",
      "<g:brand>Kiln &amp; Co.</g:brand>",
      "<g:condition>new</g:condition>",
      "<g:identifier_exists>false</g:identifier_exists>",
      "<g:country>US</g:country>",
      "<g:country>CA</g:country>",
      "<g:price>6.95 USD</g:price>",
    ]) {
      expect(xml).toContain(tag);
    }
    expect(xml).toContain("Stoneware dripper &amp; stand");
    expect(xml).not.toContain("Stoneware dripper & stand");
  });

  it("hides out-of-stock and non-active items", () => {
    const xml = buildGoogleFeedXml(store, [
      live,
      { ...live, sku: "GONE", stock: 0 },
      { ...live, sku: "HIDDEN", status: "hidden" },
    ], "https://shop.example");
    expect(xml).toContain("DRIP-NAT");
    expect(xml).not.toContain("GONE");
    expect(xml).not.toContain("HIDDEN");
  });

  it("emits gtin when one is present and a TSV row otherwise", () => {
    const xml = buildGoogleFeedXml(store, [{ ...live, gtin: "012345678905" }], "https://shop.example");
    expect(xml).toContain("<g:gtin>012345678905</g:gtin>");
    expect(xml).not.toContain("<g:identifier_exists>false</g:identifier_exists>");
    const tsv = buildGoogleFeedTsv(store, [live], "https://shop.example");
    expect(tsv.split("\n")[0]).toContain("identifier_exists");
    expect(tsv).toContain("false");
    expect(tsv).toContain("US::Standard:6.95 USD");
  });

  it("maps a Content API product with the same required fields", () => {
    const product = toContentApiProduct(live, store, "https://shop.example");
    expect(product.offerId).toBe("DRIP-NAT");
    expect(product.identifierExists).toBe(false);
    expect(product.price).toEqual({ value: "32.00", currency: "USD" });
    expect(product.shipping).toHaveLength(2);
    expect(product.availability).toBe("in_stock");
  });
});
