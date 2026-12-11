import { describe, expect, it } from "vitest";
import { buildLaunchChecklist, parseStoreConfig, policyTemplates, storeOrigin } from "./setup";

describe("parseStoreConfig", () => {
  it("accepts dollars, a URL domain, and starter policies", () => {
    const parsed = parseStoreConfig({
      name: "Field Supply",
      domain: "https://field.example/ignored",
      shippingRate: 4.95,
      freeShippingThresholdDollars: 75,
      shipToCountries: "us, ca",
      policies: true,
    }, "Demo");
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.patch.domain).toBe("field.example");
    expect(parsed.patch.shippingFlatCents).toBe(495);
    expect(parsed.patch.freeShippingThresholdCents).toBe(7500);
    expect(parsed.patch.shipToCountries).toBe("US,CA");
    expect(parsed.patch.policyShipping).toContain("Field Supply");
    expect(parsed.patch.policyShipping?.toLowerCase()).not.toContain("best");
  });

  it("rejects a bad colour and unverifiable policy copy", () => {
    expect(parseStoreConfig({ themeAccent: "red" }, "Demo").ok).toBe(false);
    const medical = parseStoreConfig({ policies: { shipping: "This cream cures pain." } }, "Demo");
    expect(medical.ok).toBe(false);
  });
});

describe("buildLaunchChecklist", () => {
  it("names the missing keys and the feed URL", () => {
    const list = buildLaunchChecklist({
      origin: "https://field.example/",
      storeName: "Field Supply",
      domain: "field.example",
      productCount: 2,
      activeProductCount: 2,
      stripeConfigured: true,
      stripeWebhookConfigured: true,
      cjConfigured: false,
      resendConfigured: false,
      emailFromConfigured: false,
      googleMerchantPushConfigured: false,
      adminPasswordConfigured: true,
    });
    expect(list.readyToCharge).toBe(true);
    expect(list.feedUrl).toBe("https://field.example/feeds/google.xml");
    expect(list.items.find((item) => item.id === "cj")?.ok).toBe(false);
    expect(list.productCount).toBe(2);
  });

  it("uses http for localhost", () => {
    expect(storeOrigin("localhost")).toBe("http://localhost:3000");
  });
});

describe("policyTemplates", () => {
  it("stays factual", () => {
    const text = Object.values(policyTemplates("Northkiln")).join(" ");
    expect(text).toContain("starter policy");
    expect(text.toLowerCase()).not.toMatch(/\bbest\b/);
  });
});
