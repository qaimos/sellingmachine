import { describe, expect, it } from "vitest";
import { conversionConfigFromForm } from "../forms";
import { conversionIsActive, priceCart, productConversionCopy, type PricingFees } from "./pricing";

const fees: PricingFees = {
  paymentFeeBps: 0,
  paymentFixedFeeCents: 0,
  minProfitCents: 0,
  shippingFlatCents: 0,
  freeShippingThresholdCents: null,
  neverPriceBelowCost: true,
};

const line = { variantId: "v1", quantity: 1, priceCents: 10000, costCents: 4000 };

describe("conversion pricing", () => {
  it("leaves list prices alone when the module or its rules are off", () => {
    const off = priceCart({ moduleEnabled: false, config: { quantityBreaks: { enabled: true, tiers: [{ minQuantity: 2, percentOff: 50 }] } }, blockAutomaticDiscounts: false, fees, lines: [{ ...line, quantity: 2 }] });
    expect(off.applied).toBe(false);
    expect(off.lines[0]?.unitPriceCents).toBe(10000);
    const rulesOff = priceCart({ moduleEnabled: true, config: {}, blockAutomaticDiscounts: false, fees, lines: [line] });
    expect(rulesOff.applied).toBe(false);
    expect(conversionIsActive(true, rulesOff.lines.length ? { quantityBreaks: { enabled: false, tiers: [] }, bundles: { enabled: false, offers: [] }, upsells: { enabled: false, offers: [] } } : { quantityBreaks: { enabled: false, tiers: [] }, bundles: { enabled: false, offers: [] }, upsells: { enabled: false, offers: [] } }, false)).toBe(false);
  });

  it("does not apply rules while the store blocks automatic discounts", () => {
    const priced = priceCart({
      moduleEnabled: true,
      config: { quantityBreaks: { enabled: true, tiers: [{ minQuantity: 2, percentOff: 10 }] } },
      blockAutomaticDiscounts: true,
      fees,
      lines: [{ ...line, quantity: 2 }],
    });
    expect(priced.applied).toBe(false);
    expect(priced.lines[0]?.unitPriceCents).toBe(10000);
    expect(priced.warnings[0]).toMatch(/blocks automatic discounts/);
  });

  it("applies the best single percentage and skips a price below cost", () => {
    const priced = priceCart({
      moduleEnabled: true,
      config: {
        quantityBreaks: { enabled: true, tiers: [{ minQuantity: 2, percentOff: 10 }, { minQuantity: 3, percentOff: 20 }] },
        upsells: { enabled: true, offers: [{ id: "spare", variantId: "v1", headline: "Add a spare", percentOff: 5 }] },
      },
      blockAutomaticDiscounts: false,
      fees,
      lines: [{ ...line, quantity: 3, role: "upsell" }],
    });
    expect(priced.applied).toBe(true);
    expect(priced.lines[0]?.unitPriceCents).toBe(8000);
    expect(priced.lines[0]?.adjustment).toBe("quantity_break");
    expect(priced.subtotalCents).toBe(24000);

    const unsafe = priceCart({
      moduleEnabled: true,
      config: { quantityBreaks: { enabled: true, tiers: [{ minQuantity: 2, percentOff: 90 }] } },
      blockAutomaticDiscounts: false,
      fees,
      lines: [{ ...line, quantity: 2 }],
    });
    expect(unsafe.applied).toBe(false);
    expect(unsafe.lines[0]?.unitPriceCents).toBe(10000);
    expect(unsafe.warnings[0]).toMatch(/below cost/);
  });

  it("prices a complete bundle and ignores a partial one", () => {
    const config = {
      bundles: { enabled: true, offers: [{ id: "kit", title: "Starter kit", variantIds: ["v1", "v2"], percentOff: 10 }] },
    };
    const partial = priceCart({
      moduleEnabled: true,
      config,
      blockAutomaticDiscounts: false,
      fees,
      lines: [line],
    });
    expect(partial.applied).toBe(false);
    const complete = priceCart({
      moduleEnabled: true,
      config,
      blockAutomaticDiscounts: false,
      fees,
      lines: [line, { variantId: "v2", quantity: 1, priceCents: 5000, costCents: 1000 }],
    });
    expect(complete.lines.map((item) => item.unitPriceCents)).toEqual([9000, 4500]);
    expect(complete.lines.every((item) => item.adjustment === "bundle")).toBe(true);
  });

  it("drops an upsell that was not added as an upsell, and reverts a negative-margin cart", () => {
    const config = { upsells: { enabled: true, offers: [{ id: "spare", variantId: "v1", headline: "Add a spare", percentOff: 10 }] } };
    const normal = priceCart({ moduleEnabled: true, config, blockAutomaticDiscounts: false, fees, lines: [line] });
    expect(normal.applied).toBe(false);
    const added = priceCart({ moduleEnabled: true, config, blockAutomaticDiscounts: false, fees, lines: [{ ...line, role: "upsell" }] });
    expect(added.lines[0]?.unitPriceCents).toBe(9000);

    const reverted = priceCart({
      moduleEnabled: true,
      config: { quantityBreaks: { enabled: true, tiers: [{ minQuantity: 2, percentOff: 10 }] } },
      blockAutomaticDiscounts: false,
      fees: { ...fees, paymentFixedFeeCents: 20000 },
      lines: [{ ...line, quantity: 2 }],
    });
    expect(reverted.applied).toBe(false);
    expect(reverted.lines[0]?.unitPriceCents).toBe(10000);
    expect(reverted.warnings.join(" ")).toMatch(/negative margin/);
  });

  it("hides an unsafe quantity break from the product page", () => {
    const copy = productConversionCopy({
      active: true,
      config: {
        quantityBreaks: { enabled: true, tiers: [{ minQuantity: 2, percentOff: 10 }, { minQuantity: 2, percentOff: 90 }] },
        bundles: { enabled: true, offers: [{ id: "kit", title: "Starter kit", variantIds: ["v1", "v2"], percentOff: 10 }] },
        upsells: { enabled: false, offers: [] },
      },
      variants: [{ id: "v1", title: "Natural", priceCents: 10000, costCents: 4000 }],
      fees,
    });
    expect(copy.breaks).toEqual([{ variantId: "v1", variantTitle: "Natural", minQuantity: 2, percentOff: 10, unitPriceCents: 9000 }]);
    expect(copy.bundles[0]?.title).toBe("Starter kit");
    expect(productConversionCopy({ active: false, config: copy.breaks.length ? { quantityBreaks: { enabled: true, tiers: [] }, bundles: { enabled: false, offers: [] }, upsells: { enabled: false, offers: [] } } : { quantityBreaks: { enabled: false, tiers: [] }, bundles: { enabled: false, offers: [] }, upsells: { enabled: false, offers: [] } }, variants: [], fees })).toEqual({ breaks: [], bundles: [] });
  });

  it("parses admin rules and rejects a one-item bundle", () => {
    const form = new FormData();
    form.set("quantityBreaksEnabled", "on");
    form.set("tiers", "2:10, 3:15");
    const parsed = conversionConfigFromForm(form);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.config.quantityBreaks.enabled).toBe(true);
      expect(parsed.config.bundles.enabled).toBe(false);
      expect(parsed.config.upsells.enabled).toBe(false);
    }
    const bad = new FormData();
    bad.set("bundlesEnabled", "on");
    bad.set("bundles", "kit|Starter|only-one|10");
    const rejected = conversionConfigFromForm(bad);
    expect(rejected.ok).toBe(false);
  });
});
