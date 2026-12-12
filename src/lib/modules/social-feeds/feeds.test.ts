import { describe, expect, it } from "vitest";
import type { FeedStore, FeedVariant } from "../../feed/google";
import { buildMetaCatalogCsv, buildPinterestFeedXml, buildTikTokCatalogCsv } from "./build";
import { socialFeedDecision } from "./config";

const store: FeedStore = {
  name: "Kiln & Co.",
  currency: "USD",
  shipTo: ["US", "CA"],
  shippingFlatCents: 695,
  freeShippingThresholdCents: null,
};

const live: FeedVariant = {
  sku: "DRIP-NAT",
  title: "Natural",
  productTitle: "Stoneware dripper & stand",
  description: "Matte stoneware, sized for a 02 filter.",
  slug: "stoneware-dripper",
  imageUrl: "/products/dripper.png",
  priceCents: 3200,
  stock: 8,
  brand: "Kiln & Co.",
  condition: "new",
  itemGroupId: "prod",
  status: "active",
};

describe("social catalog feeds", () => {
  it("builds a Pinterest RSS feed with g: fields and escaped copy", () => {
    const xml = buildPinterestFeedXml(store, [live, { ...live, sku: "GONE", stock: 0 }], "https://shop.example");
    expect(xml).toContain('xmlns:g="http://base.google.com/ns/1.0"');
    expect(xml).toContain("<g:id>DRIP-NAT</g:id>");
    expect(xml).toContain("<g:image_link>https://shop.example/products/dripper.png</g:image_link>");
    expect(xml).toContain("<g:price>32.00 USD</g:price>");
    expect(xml).toContain("<g:availability>in_stock</g:availability>");
    expect(xml).toContain("Stoneware dripper &amp; stand");
    expect(xml).not.toContain("GONE");
  });

  it("builds Meta and TikTok CSV catalogs with the required columns", () => {
    const meta = buildMetaCatalogCsv(store, [live, { ...live, sku: "HIDDEN", status: "hidden" }], "https://shop.example", true);
    expect(meta.split("\n")[0]).toBe("id,title,description,availability,condition,price,link,image_link,brand,google_product_category");
    expect(meta).toContain("DRIP-NAT");
    expect(meta).toContain("in stock");
    expect(meta).toContain("32.00 USD");
    expect(meta).toContain("https://shop.example/products/stoneware-dripper");
    expect(meta).toContain('"Matte stoneware, sized for a 02 filter."');
    expect(meta).not.toContain("HIDDEN");
    const tiktok = buildTikTokCatalogCsv(store, [{ ...live, stock: 0 }], "https://shop.example", false);
    expect(tiktok.split("\n")[0]).toBe("sku_id,title,description,availability,condition,price,link,image_link,brand,google_product_category");
    expect(tiktok).toContain("out of stock");
  });

  it("requires the module and the channel to both be on", () => {
    expect(socialFeedDecision(false, true)).toBe("module_off");
    expect(socialFeedDecision(true, false)).toBe("channel_off");
    expect(socialFeedDecision(true, true)).toBe("ok");
  });
});
