import { describe, expect, it } from "vitest";
import { createPrintfulConnector } from "./printful";
import { createPrintifyConnector } from "./printify";
import { createGelatoConnector } from "./gelato";

const baseOrder = {
  orderNumber: "SM-3001",
  email: "buyer@example.com",
  currency: "USD",
  address: {
    name: "Ada Lovelace",
    line1: "1 Main St",
    city: "Austin",
    state: "TX",
    postalCode: "78701",
    countryCode: "US",
  },
};

describe("Printful connector", () => {
  it("imports catalog product with shipping rates, creates orders with printFileUrl, and reads tracking", async () => {
    const calls: { url: string; method: string; headers: Record<string, string>; body?: string }[] = [];
    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      const headers = (init?.headers ?? {}) as Record<string, string>;
      calls.push({ url, method: init?.method || "GET", headers, body: typeof init?.body === "string" ? init.body : undefined });
      expect(headers.authorization).toBe("Bearer pf-secret");
      expect(headers["x-pf-store-id"]).toBe("store-99");
      if (url.endsWith("/products/71")) {
        return json({
          code: 200,
          result: {
            product: { id: 71, title: "Unisex Staple T-Shirt", brand: "Bella + Canvas", image: "https://pf/tee.png" },
            variants: [{ id: 4012, name: "Black / M", color: "Black", size: "M", price: "12.95", in_stock: true }],
          },
        });
      }
      if (url.endsWith("/shipping/rates")) {
        return json({
          code: 200,
          result: [
            { id: "STANDARD", name: "Flat Rate", rate: "4.49" },
            { id: "EXPRESS", name: "Express", rate: "11.99" },
          ],
        });
      }
      if (url.includes("/orders?confirm=true")) {
        const parsed = JSON.parse(String(init?.body || "{}"));
        expect(parsed.items[0].variant_id).toBe(4012);
        expect(parsed.items[0].files[0].url).toBe("https://cdn.example.com/art.png");
        return json({ code: 200, result: { id: 99001, status: "pending" } });
      }
      if (url.endsWith("/orders/99001")) {
        return json({
          code: 200,
          result: {
            id: 99001,
            status: "fulfilled",
            shipments: [{ carrier: "USPS", tracking_number: "9400111899", tracking_url: "https://track/9400" }],
          },
        });
      }
      throw new Error(`Unexpected Printful URL ${url}`);
    };

    const connector = createPrintfulConnector();
    const ctx = {
      env: { PRINTFUL_API_TOKEN: "pf-secret", PRINTFUL_STORE_ID: "store-99", PRINTFUL_AUTO_CONFIRM: "true" },
      fetchImpl,
      shipToCountry: "US",
    };

    const product = await connector.importProduct("71", ctx);
    expect(product.title).toBe("Unisex Staple T-Shirt");
    expect(product.variants[0].costCents).toBe(1295);
    expect(product.variants[0].landedCostCents).toBe(1744);
    expect(product.variants[0].stock).toBe(999);

    await expect(
      connector.pushOrder({ ...baseOrder, items: [{ supplierVid: "4012", sku: "PF-71-4012", quantity: 1 }] }, ctx),
    ).rejects.toThrow(/printFileUrl/);

    const placed = await connector.pushOrder(
      {
        ...baseOrder,
        items: [{ supplierVid: "4012", sku: "PF-71-4012", quantity: 1, printFileUrl: "https://cdn.example.com/art.png" }],
      },
      ctx,
    );
    expect(placed.supplierOrderId).toBe("99001");

    const tracking = await connector.pullTracking("99001", ctx);
    expect(tracking).toEqual({ trackingNumber: "9400111899", trackingUrl: "https://track/9400", carrier: "USPS" });
  });
});

describe("Printify connector", () => {
  it("imports blueprints with shipping profiles, submits orders to production, and reads tracking", async () => {
    let sentToProd = false;
    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      const headers = (init?.headers ?? {}) as Record<string, string>;
      expect(headers.authorization).toBe("Bearer pi-secret");
      if (url.endsWith("/catalog/blueprints/6/print_providers.json")) {
        return json([{ id: 29, title: "Monster Digital" }]);
      }
      if (url.endsWith("/catalog/blueprints/6.json")) {
        return json({ id: 6, title: "Unisex Heavy Cotton Tee", brand: "Gildan", images: ["https://pi/tee.png"] });
      }
      if (url.endsWith("/catalog/blueprints/6/print_providers/29/variants.json")) {
        return json({
          id: 29,
          title: "Monster Digital",
          variants: [{ id: 17390, title: "Black / M", options: { color: "Black", size: "M" }, cost: 915 }],
        });
      }
      if (url.endsWith("/catalog/blueprints/6/print_providers/29/shipping.json")) {
        return json({
          profiles: [
            { variant_ids: [17390], first_item: { cost: 475, currency: "USD" }, countries: ["US"] },
            { variant_ids: [17390], first_item: { cost: 950, currency: "USD" }, countries: ["REST_OF_THE_WORLD"] },
          ],
        });
      }
      if (url.endsWith("/shops/555/orders.json")) {
        const body = JSON.parse(String(init?.body || "{}"));
        expect(body.line_items[0].blueprint_id).toBe(6);
        expect(body.line_items[0].print_provider_id).toBe(29);
        expect(body.line_items[0].print_areas.front).toBe("https://cdn.example.com/design.png");
        return json({ id: "pi-ord-1" });
      }
      if (url.endsWith("/shops/555/orders/pi-ord-1/send_to_production.json")) {
        sentToProd = true;
        return json({ id: "pi-ord-1", status: "in-production" });
      }
      if (url.endsWith("/shops/555/orders/pi-ord-1.json")) {
        return json({
          id: "pi-ord-1",
          status: "fulfilled",
          shipments: [{ carrier: "UPS", number: "1Z999AA1", url: "https://ups/1Z999AA1" }],
        });
      }
      throw new Error(`Unexpected Printify URL ${url}`);
    };

    const connector = createPrintifyConnector();
    const ctx = {
      env: { PRINTIFY_API_TOKEN: "pi-secret", PRINTIFY_SHOP_ID: "555", PRINTIFY_SEND_TO_PRODUCTION: "true" },
      fetchImpl,
      shipToCountry: "US",
    };

    const product = await connector.importProduct("6", ctx);
    expect(product.externalId).toBe("6:29");
    expect(product.variants[0].externalVariantId).toBe("6:29:17390");
    expect(product.variants[0].costCents).toBe(915);
    expect(product.variants[0].landedCostCents).toBe(1390);

    const placed = await connector.pushOrder(
      {
        ...baseOrder,
        items: [{ supplierVid: "6:29:17390", sku: "PI-6-29-17390", quantity: 1, printFileUrl: "https://cdn.example.com/design.png" }],
      },
      ctx,
    );
    expect(placed.supplierOrderId).toBe("pi-ord-1");
    expect(sentToProd).toBe(true);

    const tracking = await connector.pullTracking("pi-ord-1", ctx);
    expect(tracking).toEqual({ trackingNumber: "1Z999AA1", trackingUrl: "https://ups/1Z999AA1", carrier: "UPS" });
  });
});

describe("Gelato connector", () => {
  it("quotes landed cost, sends X-API-KEY, creates orders, and parses shipment tracking", async () => {
    const uid = "apparel_product_gca_t-shirt_gsc_crewneck_gcu_unisex_gqa_classic_gsi_m_gco_white_gpr_4-4";
    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      const headers = (init?.headers ?? {}) as Record<string, string>;
      expect(headers["x-api-key"]).toBe("gelato-secret");
      if (url.endsWith(`/v3/products/${encodeURIComponent(uid)}`)) {
        return json({
          productUid: uid,
          attributes: { GarmentCategory: "T-Shirt", GarmentColor: "White", GarmentSize: "M", ProductStatus: "activated" },
          weight: { value: 180, measureUnit: "grams" },
          supportedCountries: ["US", "GB"],
        });
      }
      if (url.includes(`/v3/products/${encodeURIComponent(uid)}/prices`)) {
        return json([{ productUid: uid, country: "US", quantity: 1, price: 8.5, currency: "USD" }]);
      }
      if (url.endsWith("/v4/orders:quote")) {
        return json({
          quotes: [
            {
              products: [{ productUid: uid, price: 8.5, currency: "USD" }],
              shipmentMethods: [
                { shipmentMethodUid: "normal", name: "Standard", price: 4.25, currency: "USD" },
                { shipmentMethodUid: "express", name: "Express", price: 14.0, currency: "USD" },
              ],
            },
          ],
        });
      }
      if (url.endsWith("/v4/orders")) {
        const body = JSON.parse(String(init?.body || "{}"));
        expect(body.orderType).toBe("order");
        expect(body.items[0].productUid).toBe(uid);
        expect(body.items[0].files[0].url).toBe("https://cdn.example.com/poster.pdf");
        return json({ id: "gel-ord-42", fulfillmentStatus: "passed" });
      }
      if (url.endsWith("/v4/orders/gel-ord-42")) {
        return json({
          id: "gel-ord-42",
          fulfillmentStatus: "shipped",
          shipment: {
            shipmentMethodName: "DHL Express",
            packages: [{ trackingCode: "DHL778899", trackingUrl: "https://dhl/778899", courier: "DHL" }],
          },
        });
      }
      throw new Error(`Unexpected Gelato URL ${url}`);
    };

    const connector = createGelatoConnector();
    const ctx = {
      env: { GELATO_API_KEY: "gelato-secret", GELATO_ORDER_TYPE: "order" },
      fetchImpl,
      shipToCountry: "US",
    };

    const product = await connector.importProduct(uid, ctx);
    expect(product.variants[0].costCents).toBe(850);
    expect(product.variants[0].landedCostCents).toBe(1275);
    expect(product.variants[0].weightGrams).toBe(180);

    await expect(
      connector.pushOrder({ ...baseOrder, items: [{ supplierVid: uid, sku: "GL-1", quantity: 1 }] }, ctx),
    ).rejects.toThrow(/printFileUrl/);

    const placed = await connector.pushOrder(
      {
        ...baseOrder,
        items: [{ supplierVid: uid, sku: "GL-1", quantity: 1, printFileUrl: "https://cdn.example.com/poster.pdf" }],
      },
      ctx,
    );
    expect(placed.supplierOrderId).toBe("gel-ord-42");

    const tracking = await connector.pullTracking("gel-ord-42", ctx);
    expect(tracking).toEqual({ trackingNumber: "DHL778899", trackingUrl: "https://dhl/778899", carrier: "DHL" });
  });
});

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
}
