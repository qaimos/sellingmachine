import { describe, expect, it } from "vitest";
import { createCjClient } from "./cj";
import { createCjConnector } from "./cj";

const product = {
  code: 200,
  result: true,
  message: "Success",
  data: {
    pid: "PID-1",
    productNameEn: "Small trailer model",
    productSku: "CJJT1",
    description: "<p>Painted metal model.</p>",
    bigImage: "https://cf.cjdropshipping.com/a.jpg",
    productImageSet: ["https://cf.cjdropshipping.com/a.jpg", "https://cf.cjdropshipping.com/b.jpg"],
    variants: [
      {
        vid: "VID-1",
        variantNameEn: "Small trailer model Black",
        variantSku: "CJJT1-Black",
        variantKey: "Black",
        variantSellPrice: 12.5,
        variantWeight: 400,
        barcode: "6973990191234",
        inventories: [{ countryCode: "CN", totalInventory: 20 }],
      },
    ],
  },
};

function mockFetch(handler: (url: string, init?: RequestInit) => unknown) {
  const calls: { url: string; body?: string }[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = String(input);
    calls.push({ url, body: typeof init?.body === "string" ? init.body : undefined });
    const json = handler(url, init);
    return new Response(JSON.stringify(json), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  return { fetchImpl, calls };
}

describe("CJ Dropshipping connector", () => {
  it("imports a product by id with images, variants, cost, warehouse, and freight", async () => {
    const { fetchImpl, calls } = mockFetch((url) => {
      if (url.includes("/authentication/")) {
        return { code: 200, result: true, data: { accessToken: "token-1", accessTokenExpiryDate: "2099-01-01T00:00:00Z" } };
      }
      if (url.includes("/product/query")) return product;
      if (url.includes("/logistic/freightCalculate")) {
        return { code: 200, result: true, data: [{ logisticName: "CJPacket Ordinary", logisticPrice: 4.71 }] };
      }
      if (url.includes("/product/stock/queryByVid")) {
        return { code: 200, result: true, data: [{ vid: "VID-1", totalInventoryNum: 20, areaEn: "China Warehouse" }] };
      }
      throw new Error(`unexpected ${url}`);
    });
    const client = createCjClient({ apiKey: "test-key", fetchImpl, delayMs: 0 });
    const imported = await client.importProduct("PID-1", "US");
    expect(imported.title).toBe("Small trailer model");
    expect(imported.description).toBe("Painted metal model.");
    expect(imported.images.map((image) => image.url)).toEqual([
      "https://cf.cjdropshipping.com/a.jpg",
      "https://cf.cjdropshipping.com/b.jpg",
    ]);
    expect(imported.warehouse).toBe("CJ CN");
    expect(imported.shippingEstimateCents).toBe(471);
    expect(imported.variants[0]).toMatchObject({
      externalVariantId: "VID-1",
      sku: "CJJT1-Black",
      costCents: 1250,
      landedCostCents: 1721,
      stock: 20,
      barcode: "6973990191234",
    });
    expect(calls.filter((call) => call.url.includes("/authentication/"))).toHaveLength(1);
    await client.syncStock(["VID-1"]);
    expect(calls.filter((call) => call.url.includes("/authentication/"))).toHaveLength(1);
  });

  it("syncs stock and cost, pushes an order without charging CJ balance, and reads tracking", async () => {
    const { fetchImpl, calls } = mockFetch((url, init) => {
      if (url.includes("/authentication/")) {
        return { code: 200, result: true, data: { accessToken: "token-1" } };
      }
      if (url.includes("/product/stock/queryByVid")) {
        return {
          code: 200,
          result: true,
          data: [{ vid: "VID-1", totalInventoryNum: 7, areaEn: "China Warehouse", countryCode: "CN" }],
        };
      }
      if (url.includes("/product/variant/queryByVid")) {
        return { code: 200, result: true, data: { variantSellPrice: "9.10" } };
      }
      if (url.includes("/logistic/freightCalculate")) {
        return { code: 200, result: true, data: [{ logisticName: "USPS+", logisticPrice: 3.25 }] };
      }
      if (url.includes("/shopping/order/createOrderV2")) {
        return { code: 200, result: true, data: { orderId: "CJ-99", orderNumber: "SM-1001" } };
      }
      if (url.includes("/shopping/order/getOrderDetail")) {
        return {
          code: 200,
          result: true,
          data: { trackNumber: "SY123", trackingUrl: "https://track.example/SY123", logisticName: "SUNYOU" },
        };
      }
      throw new Error(`unexpected ${url} ${init?.method}`);
    });
    const connector = createCjConnector();
    const ctx = {
      env: { CJ_API_KEY: "test-key", CJ_MIN_INTERVAL_MS: "0", CJ_PAY_TYPE: "3" },
      fetchImpl,
      shipToCountry: "US",
    };
    expect(await connector.syncStock(["VID-1"], ctx)).toEqual([
      { externalVariantId: "VID-1", stock: 7, warehouse: "China Warehouse" },
    ]);
    expect(await connector.syncCost(["VID-1"], ctx)).toEqual([
      { externalVariantId: "VID-1", costCents: 910, landedCostCents: 1235 },
    ]);
    const pushed = await connector.pushOrder(
      {
        orderNumber: "SM-1001",
        email: "ada@example.com",
        address: {
          name: "Ada Lovelace",
          phone: "+15555550100",
          line1: "1 Main",
          city: "Austin",
          state: "TX",
          postalCode: "78701",
          countryCode: "US",
        },
        items: [{ supplierVid: "VID-1", sku: "CJJT1-Black", quantity: 1 }],
      },
      ctx,
    );
    expect(pushed).toEqual({ supplierOrderId: "CJ-99" });
    const orderCall = calls.find((call) => call.url.includes("createOrderV2"));
    expect(JSON.parse(orderCall?.body || "{}").payType).toBe(3);
    expect(JSON.parse(orderCall?.body || "{}").logisticName).toBe("USPS+");
    expect(await connector.pullTracking("CJ-99", ctx)).toEqual({
      trackingNumber: "SY123",
      trackingUrl: "https://track.example/SY123",
      carrier: "SUNYOU",
    });
  });

  it("surfaces CJ errors and refuses to run without a key", async () => {
    const { fetchImpl } = mockFetch(() => ({ code: 1600100, result: false, message: "Param error", data: null }));
    const client = createCjClient({ apiKey: "test-key", fetchImpl, delayMs: 0 });
    await expect(client.importProduct("nope")).rejects.toThrow(/Param error/);
    await expect(createCjConnector().importProduct("x", { env: {} })).rejects.toThrow(/CJ_API_KEY/);
  });
});
