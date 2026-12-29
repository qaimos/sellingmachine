import { describe, expect, it } from "vitest";
import { createCjAdapter } from "./cj-adapter";
import { buildManualFulfillment, createManualAdapter } from "./manual";
import { createAliExpressAdapter } from "./aliexpress";
import { getAdapter, listAdapters } from "./adapters";
import { getConnector, listConnectors } from "./registry";
import { chooseCjOrigin } from "./warehouse";

const order = {
  orderNumber: "SM-1001",
  email: "ada@example.com",
  address: {
    name: "Ada Lovelace",
    line1: "1 Main",
    city: "Austin",
    state: "TX",
    postalCode: "78701",
    countryCode: "US",
  },
  items: [{ supplierVid: "VID-1", sku: "CJJT1-Black", quantity: 1 }],
};

describe("supplier adapters", () => {
  it("routes CJ freight from the US warehouse when that warehouse has stock, and keeps pay type 3", async () => {
    expect(chooseCjOrigin({ shipToCountry: "US", inventories: [{ countryCode: "US", totalInventory: 4 }, { countryCode: "CN", totalInventory: 9 }] })).toBe("US");
    expect(chooseCjOrigin({ shipToCountry: "US", inventories: [{ countryCode: "CN", totalInventory: 9 }] })).toBe("CN");
    expect(chooseCjOrigin({ shipToCountry: "DE", inventories: [] })).toBe("CN");
    const calls: { url: string; body?: string }[] = [];
    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      calls.push({ url, body: typeof init?.body === "string" ? init.body : undefined });
      if (url.includes("/authentication/")) return json({ code: 200, result: true, data: { accessToken: "token-1" } });
      if (url.includes("/logistic/freightCalculate")) return json({ code: 200, result: true, data: [{ logisticName: "USPS+", logisticPrice: 3 }] });
      if (url.includes("/shopping/order/createOrderV2")) return json({ code: 200, result: true, data: { orderId: "CJ-99" } });
      if (url.includes("/shopping/order/getOrderDetail")) return json({ code: 200, result: true, data: { trackNumber: "SY1", logisticName: "USPS" } });
      throw new Error(`unexpected ${url}`);
    };
    const ctx = {
      env: { CJ_API_KEY: "test-key", CJ_MIN_INTERVAL_MS: "0", CJ_PAY_TYPE: "3" },
      fetchImpl,
      shipToCountry: "US",
      inventories: [{ countryCode: "US", totalInventory: 4 }],
    };
    const created = await createCjAdapter().createOrder(order, ctx);
    expect(created).toEqual({ supplierOrderId: "CJ-99", status: "created" });
    const body = JSON.parse(calls.find((call) => call.url.includes("createOrderV2"))?.body || "{}");
    expect(body.payType).toBe(3);
    expect(body.fromCountryCode).toBe("US");
    expect(JSON.parse(calls.find((call) => call.url.includes("freightCalculate"))?.body || "{}").startCountryCode).toBe("US");
    const status = await createCjAdapter().getOrderStatus("CJ-99", ctx);
    expect(status.status).toBe("shipped");
    expect(status.tracking?.trackingNumber).toBe("SY1");
  });

  it("marks a manual order ready and builds a fulfillment email", async () => {
    const built = buildManualFulfillment(order, { env: {}, notifyEmail: "ops@example.com", storeName: "Field Supply" });
    expect(built.status).toBe("ready_for_manual_fulfillment");
    expect(built.supplierOrderId).toBe("manual-SM-1001");
    expect(built.notice?.to).toBe("ops@example.com");
    expect(built.notice?.text).toContain("Field Supply");
    expect(built.notice?.text).toContain("CJJT1-Black");
    const created = await createManualAdapter().createOrder(order, { env: {} });
    expect(created.status).toBe("ready_for_manual_fulfillment");
    await expect(createManualAdapter().getProduct("x", { env: {} })).rejects.toThrow(/does not import/);
  });

  it("registers CJ, manual, AliExpress, Printful, Printify, and Gelato in adapters and connectors", async () => {
    expect(listAdapters().map((adapter) => adapter.id)).toEqual(["cj", "manual", "aliexpress", "printful", "printify", "gelato"]);
    expect(listConnectors().map((c) => c.id)).toEqual(["cj", "example", "manual", "aliexpress", "printful", "printify", "gelato"]);
    expect(getAdapter("aliexpress").name).toBe("AliExpress Dropshipping");
    expect(getConnector("printful").id).toBe("printful");
    expect(getConnector("printify").id).toBe("printify");
    expect(getConnector("gelato").id).toBe("gelato");
    await expect(createAliExpressAdapter().createOrder(order, { env: {} })).rejects.toThrow(/ALIEXPRESS_APP_KEY/);
  });
});

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
}
