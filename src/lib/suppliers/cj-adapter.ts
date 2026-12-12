import { createCjClient } from "./cj";
import type { AdapterContext, SupplierAdapter } from "./adapter";
import type { SupplierOrder } from "./types";
import { chooseCjOrigin } from "./warehouse";

export function createCjAdapter(): SupplierAdapter {
  return {
    id: "cj",
    name: "CJ Dropshipping",
    async getProduct(externalId, ctx) {
      const origin = chooseCjOrigin({ shipToCountry: ctx.shipToCountry || "US", inventories: ctx.inventories ?? [] });
      return clientFor(ctx, origin).importProduct(externalId, ctx.shipToCountry || "US");
    },
    async getStockAndFreight(externalVariantId, ctx) {
      const origin = chooseCjOrigin({ shipToCountry: ctx.shipToCountry || "US", inventories: ctx.inventories ?? [] });
      const client = clientFor(ctx, origin);
      const [stock] = await client.syncStock([externalVariantId]);
      const [cost] = await client.syncCost([externalVariantId], ctx.shipToCountry || "US");
      return {
        stock: stock?.stock ?? 0,
        freightCents: Math.max(0, (cost?.landedCostCents ?? 0) - (cost?.costCents ?? 0)),
        warehouse: origin === "US" ? "CJ US" : "CJ CN",
      };
    },
    async createOrder(order, ctx) {
      const origin = chooseCjOrigin({
        shipToCountry: order.address.countryCode || ctx.shipToCountry || "US",
        inventories: ctx.inventories ?? [],
      });
      const result = await clientFor(ctx, origin).pushOrder(order);
      return { supplierOrderId: result.supplierOrderId, status: "created" };
    },
    async getOrderStatus(supplierOrderId, ctx) {
      const tracking = await clientFor(ctx, "CN").pullTracking(supplierOrderId);
      if (!tracking) return { status: "processing" };
      return { status: "shipped", tracking };
    },
  };
}

function clientFor(ctx: AdapterContext, fromCountryCode: "US" | "CN") {
  const apiKey = ctx.env.CJ_API_KEY;
  if (!apiKey) throw new Error("CJ_API_KEY is not set.");
  const payType = Number(ctx.env.CJ_PAY_TYPE || "3");
  return createCjClient({
    apiKey,
    baseUrl: ctx.env.CJ_API_BASE_URL,
    fetchImpl: ctx.fetchImpl,
    delayMs: ctx.env.CJ_MIN_INTERVAL_MS ? Number(ctx.env.CJ_MIN_INTERVAL_MS) : 1100,
    payType: Number.isFinite(payType) ? payType : 3,
    defaultLogistic: ctx.env.CJ_DEFAULT_LOGISTIC,
    fromCountryCode,
  });
}

export function cjOrderOrigin(order: SupplierOrder, ctx: AdapterContext): "US" | "CN" {
  return chooseCjOrigin({
    shipToCountry: order.address.countryCode || ctx.shipToCountry || "US",
    inventories: ctx.inventories ?? [],
  });
}
