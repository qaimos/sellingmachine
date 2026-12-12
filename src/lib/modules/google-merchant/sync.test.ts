import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { FeedStore, FeedVariant } from "../../feed/google";
import { diagnoseMerchantFeed } from "./diagnostics";
import { syncGoogleMerchantCatalog } from "./sync";
import { redactMerchantText } from "../../merchant/redact";

const store: FeedStore = {
  name: "Kiln & Co.",
  currency: "USD",
  shipTo: ["US"],
  shippingFlatCents: 695,
  freeShippingThresholdCents: 7500,
};

const live: FeedVariant = {
  sku: "DRIP-NAT",
  title: "Natural",
  productTitle: "Stoneware dripper",
  description: "Matte stoneware.",
  slug: "stoneware-dripper",
  imageUrl: "/products/dripper.png",
  priceCents: 3200,
  stock: 4,
  brand: "Kiln & Co.",
  gtin: null,
  mpn: null,
  condition: "new",
  itemGroupId: "prod",
  status: "active",
};

describe("Google Merchant diagnostics", () => {
  it("counts live items, missing identifiers, missing images, hidden rows, and shipping", () => {
    const report = diagnoseMerchantFeed(store, [
      live,
      { ...live, sku: "NO-IMG", imageUrl: "" },
      { ...live, sku: "HIDDEN", status: "hidden", gtin: "012345678905" },
      { ...live, sku: "OOS", stock: 0, gtin: "012345678905" },
      { ...live, sku: "TAGGED", gtin: "012345678905", mpn: "TAGGED" },
    ], true);
    expect(report.itemCount).toBe(2);
    expect(report.missingIdentifier).toBe(2);
    expect(report.missingImage).toBe(1);
    expect(report.outOfStockOrHidden).toBe(2);
    expect(report.shippingSummary).toContain("6.95 USD");
    expect(report.shippingSummary).toContain("75.00 USD");
    expect(report.warnings.map((warning) => warning.code)).toContain("missing_identifier");
    expect(report.warnings.map((warning) => warning.code)).toContain("missing_image");
  });
});

describe("Google Merchant sync", () => {
  it("pushes with store credentials and records counts without the private key", async () => {
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.includes("oauth2.googleapis.com")) {
        return new Response(JSON.stringify({ access_token: "token-1" }), { status: 200 });
      }
      const body = String(init?.body || "");
      if (body.includes("BAD-SKU")) {
        return new Response(`{"private_key":"${pem}","error":"bad sku"}`, { status: 400 });
      }
      return new Response("{}", { status: 200 });
    };
    const result = await syncGoogleMerchantCatalog({
      config: {
        merchantId: "999",
        serviceAccountEmail: "merchant@example.com",
        serviceAccountPrivateKey: pem,
      },
      env: {} as NodeJS.ProcessEnv,
      store,
      items: [live, { ...live, sku: "BAD-SKU" }],
      origin: "https://shop.example",
      fetchImpl,
    });
    expect(result.ok).toBe(true);
    expect(result.pushedCount).toBe(1);
    expect(result.errors).toHaveLength(1);
    expect(result.status).not.toContain("BEGIN PRIVATE KEY");
    expect(result.status).toContain("pushedCount");
    expect(result.errors[0]).toContain("[redacted]");
  });

  it("does not call Google when credentials are missing", async () => {
    let called = false;
    const result = await syncGoogleMerchantCatalog({
      config: {},
      env: {} as NodeJS.ProcessEnv,
      store,
      items: [live],
      origin: "https://shop.example",
      fetchImpl: async () => {
        called = true;
        return new Response("{}", { status: 200 });
      },
    });
    expect(called).toBe(false);
    expect(result.ok).toBe(false);
    expect(result.reason).toMatch(/not configured/);
    expect(redactMerchantText(`-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----`)).toBe("[redacted]");
  });
});
