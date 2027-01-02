import type { AdapterContext, SupplierAdapter, SupplierOrderResult, SupplierOrderStatus, SupplierStockQuote } from "./adapter";
import type {
  ConnectorContext,
  CostUpdate,
  ImportedProduct,
  ImportedVariant,
  StockUpdate,
  SupplierConnector,
  SupplierOrder,
  SupplierSearchHit,
  TrackingInfo,
} from "./types";

const DEFAULT_BASE_URL = "https://api.printful.com";

export type PrintfulConfig = {
  apiToken: string;
  storeId?: string;
  baseUrl?: string;
  autoConfirm?: boolean;
  defaultPrintFileUrl?: string;
  fetchImpl?: typeof fetch;
};

export class PrintfulError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = "PrintfulError";
  }
}

type PrintfulEnvelope<T> = {
  code?: number;
  result?: T;
  error?: { message?: string; reason?: string };
};

type PrintfulCatalogProduct = {
  id: number;
  title?: string;
  type_name?: string;
  brand?: string;
  model?: string;
  description?: string;
  image?: string;
};

type PrintfulCatalogVariant = {
  id: number;
  product_id?: number;
  name?: string;
  size?: string;
  color?: string;
  price?: string | number;
  in_stock?: boolean;
  image?: string;
};

type PrintfulShippingRate = {
  id: string;
  name: string;
  rate: string | number;
  currency?: string;
  minDeliveryDays?: number;
  maxDeliveryDays?: number;
};

type PrintfulOrderRecord = {
  id: number;
  external_id?: string;
  status?: string;
  shipments?: {
    carrier?: string;
    service?: string;
    tracking_number?: string;
    tracking_url?: string;
  }[];
};

export function createPrintfulClient(config: PrintfulConfig) {
  const baseUrl = (config.baseUrl || DEFAULT_BASE_URL).replace(/\/$/, "");
  const fetchImpl = config.fetchImpl ?? fetch;

  async function request<T>(method: "GET" | "POST" | "DELETE", path: string, body?: unknown): Promise<T> {
    const headers: Record<string, string> = {
      authorization: `Bearer ${config.apiToken}`,
      "content-type": "application/json",
    };
    if (config.storeId) headers["x-pf-store-id"] = config.storeId;
    const res = await fetchImpl(`${baseUrl}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    const parsed = safeJson(text) as PrintfulEnvelope<T> | null;
    if (!res.ok || !parsed || parsed.result === undefined) {
      const msg = parsed?.error?.message || parsed?.error?.reason || `HTTP ${res.status}`;
      throw new PrintfulError(`Printful ${method} ${path} failed: ${msg}`, res.status);
    }
    return parsed.result;
  }

  async function shippingRates(input: {
    countryCode: string;
    stateCode?: string;
    postalCode?: string;
    items: { variantId: number; quantity: number }[];
  }): Promise<PrintfulShippingRate[]> {
    return request<PrintfulShippingRate[]>("POST", "/shipping/rates", {
      recipient: {
        country_code: input.countryCode.toUpperCase(),
        ...(input.stateCode ? { state_code: input.stateCode } : {}),
        ...(input.postalCode ? { zip: input.postalCode } : {}),
      },
      items: input.items.map((item) => ({ variant_id: item.variantId, quantity: item.quantity })),
    });
  }

  async function cheapestFreightCents(variantId: number, countryCode: string): Promise<{ freightCents: number; logisticName?: string }> {
    const rates = await shippingRates({
      countryCode,
      items: [{ variantId, quantity: 1 }],
    }).catch(() => []);
    if (!rates.length) return { freightCents: 0 };
    const sorted = rates
      .map((rate) => ({ freightCents: parseCents(rate.rate), logisticName: rate.name || rate.id }))
      .sort((a, b) => a.freightCents - b.freightCents);
    return sorted[0] ?? { freightCents: 0 };
  }

  return {
    shippingRates,
    async searchProducts(query: string): Promise<SupplierSearchHit[]> {
      const products = await request<PrintfulCatalogProduct[]>("GET", "/products");
      const needle = query.trim().toLowerCase();
      return products
        .filter((item) => {
          if (!needle) return true;
          const haystack = `${item.title ?? ""} ${item.brand ?? ""} ${item.model ?? ""} ${item.type_name ?? ""}`.toLowerCase();
          return haystack.includes(needle);
        })
        .slice(0, 20)
        .map((item) => ({
          externalId: String(item.id),
          title: item.title || item.model || `Printful Product ${item.id}`,
          imageUrl: item.image,
        }));
    },
    async importProduct(externalId: string, shipToCountry = "US"): Promise<ImportedProduct> {
      const data = await request<{ product: PrintfulCatalogProduct; variants: PrintfulCatalogVariant[] }>(
        "GET",
        `/products/${encodeURIComponent(externalId)}`,
      );
      const product = data.product;
      const rawVariants = data.variants ?? [];
      if (!rawVariants.length) {
        throw new PrintfulError(`Printful product "${externalId}" returned no variants.`);
      }
      const firstId = rawVariants[0].id;
      const freight = await cheapestFreightCents(firstId, shipToCountry);
      const title = product.title || product.model || `Printful Product ${product.id}`;
      const images: { url: string; alt: string }[] = [];
      if (product.image) images.push({ url: product.image, alt: title });

      const variants: ImportedVariant[] = rawVariants.map((variant) => {
        const costCents = parseCents(variant.price);
        const options: Record<string, string> = {};
        if (variant.color) options.Color = variant.color;
        if (variant.size) options.Size = variant.size;
        const variantTitle = [variant.color, variant.size].filter(Boolean).join(" / ") || variant.name || String(variant.id);
        return {
          externalVariantId: String(variant.id),
          sku: `PF-${product.id}-${variant.id}`,
          title: variantTitle,
          options,
          costCents,
          landedCostCents: costCents + freight.freightCents,
          stock: variant.in_stock === false ? 0 : 999,
          weightGrams: 0,
          imageUrl: variant.image || product.image,
        };
      });

      return {
        externalId: String(product.id),
        title,
        description: product.description || title,
        images,
        brand: product.brand || undefined,
        warehouse: "Printful POD",
        shippingEstimateCents: freight.freightCents,
        variants,
      };
    },
    async syncStock(externalVariantIds: string[]): Promise<StockUpdate[]> {
      const updates: StockUpdate[] = [];
      for (const vid of externalVariantIds) {
        const data = await request<{ variant: PrintfulCatalogVariant }>("GET", `/products/variant/${encodeURIComponent(vid)}`);
        updates.push({
          externalVariantId: vid,
          stock: data.variant?.in_stock === false ? 0 : 999,
          warehouse: "Printful POD",
        });
      }
      return updates;
    },
    async syncCost(externalVariantIds: string[], shipToCountry = "US"): Promise<CostUpdate[]> {
      const updates: CostUpdate[] = [];
      for (const vid of externalVariantIds) {
        const data = await request<{ variant: PrintfulCatalogVariant }>("GET", `/products/variant/${encodeURIComponent(vid)}`);
        const costCents = parseCents(data.variant?.price);
        const freight = await cheapestFreightCents(Number(vid), shipToCountry);
        updates.push({
          externalVariantId: vid,
          costCents,
          landedCostCents: costCents + freight.freightCents,
        });
      }
      return updates;
    },
    async pushOrder(order: SupplierOrder): Promise<{ supplierOrderId: string; status: string }> {
      const items = order.items.map((item) => {
        const variantId = Number(item.supplierVid);
        if (!Number.isInteger(variantId) || variantId <= 0) {
          throw new PrintfulError(`Item ${item.sku} needs a numeric Printful catalog variant id.`);
        }
        const fileUrl = item.printFileUrl || config.defaultPrintFileUrl;
        if (!fileUrl) {
          throw new PrintfulError(`Item ${item.sku} is missing a printFileUrl for Printful fulfillment.`);
        }
        return {
          variant_id: variantId,
          quantity: item.quantity,
          files: [{ type: item.printPlacement || "default", url: fileUrl }],
        };
      });
      const confirmQuery = config.autoConfirm ? "?confirm=true" : "";
      const created = await request<PrintfulOrderRecord>("POST", `/orders${confirmQuery}`, {
        external_id: order.orderNumber,
        recipient: {
          name: order.address.name,
          address1: order.address.line1,
          ...(order.address.line2 ? { address2: order.address.line2 } : {}),
          city: order.address.city,
          ...(order.address.state ? { state_code: order.address.state } : {}),
          country_code: order.address.countryCode.toUpperCase(),
          ...(order.address.postalCode ? { zip: order.address.postalCode } : {}),
          ...(order.address.phone ? { phone: order.address.phone } : {}),
          ...(order.email ? { email: order.email } : {}),
        },
        items,
      });
      return {
        supplierOrderId: String(created.id),
        status: created.status || (config.autoConfirm ? "pending" : "draft"),
      };
    },
    /**
     * Cancels a Printful order (DELETE /orders/{id}). Works for drafts and for confirmed
     * orders that are not yet in fulfillment; Printful refuses once the order is in process.
     */
    async cancelOrder(supplierOrderId: string): Promise<{ supplierOrderId: string; status: string }> {
      const path = `/orders/${encodeURIComponent(supplierOrderId)}`;
      const current = await request<PrintfulOrderRecord>("GET", path);
      if (current.status === "canceled") return { supplierOrderId: String(current.id), status: "canceled" };
      const cancelled = await request<PrintfulOrderRecord>("DELETE", path);
      return { supplierOrderId: String(cancelled.id ?? current.id), status: cancelled.status || "canceled" };
    },
    async confirmOrder(supplierOrderId: string): Promise<{ supplierOrderId: string; status: string }> {
      const confirmed = await request<PrintfulOrderRecord>("POST", `/orders/${encodeURIComponent(supplierOrderId)}/confirm`);
      return { supplierOrderId: String(confirmed.id), status: confirmed.status || "pending" };
    },
    async getOrderStatus(supplierOrderId: string): Promise<SupplierOrderStatus> {
      const order = await request<PrintfulOrderRecord>("GET", `/orders/${encodeURIComponent(supplierOrderId)}`);
      const shipment = order.shipments?.find((row) => row.tracking_number);
      return {
        status: order.status || "processing",
        ...(shipment?.tracking_number
          ? {
              tracking: {
                trackingNumber: shipment.tracking_number,
                trackingUrl: shipment.tracking_url || undefined,
                carrier: shipment.carrier || shipment.service || undefined,
              },
            }
          : {}),
      };
    },
    async pullTracking(supplierOrderId: string): Promise<TrackingInfo | null> {
      const status = await this.getOrderStatus(supplierOrderId);
      return status.tracking ?? null;
    },
  };
}

export function createPrintfulAdapter(): SupplierAdapter {
  return {
    id: "printful",
    name: "Printful (POD)",
    getProduct(externalId, ctx) {
      return clientFor(ctx).importProduct(externalId, ctx.shipToCountry || "US");
    },
    async getStockAndFreight(externalVariantId, ctx): Promise<SupplierStockQuote> {
      const client = clientFor(ctx);
      const shipTo = ctx.shipToCountry || "US";
      const [stock] = await client.syncStock([externalVariantId]);
      const [cost] = await client.syncCost([externalVariantId], shipTo);
      return {
        stock: stock?.stock ?? 0,
        freightCents: Math.max(0, (cost?.landedCostCents ?? 0) - (cost?.costCents ?? 0)),
        warehouse: "Printful POD",
      };
    },
    async createOrder(order, ctx): Promise<SupplierOrderResult> {
      return clientFor(ctx).pushOrder(order);
    },
    getOrderStatus(supplierOrderId, ctx) {
      return clientFor(ctx).getOrderStatus(supplierOrderId);
    },
  };
}

export function createPrintfulConnector(): SupplierConnector {
  return {
    id: "printful",
    name: "Printful (POD)",
    searchProducts(query, ctx) {
      return clientFor(ctx).searchProducts(query);
    },
    importProduct(externalId, ctx) {
      return clientFor(ctx).importProduct(externalId, ctx.shipToCountry || "US");
    },
    syncStock(externalVariantIds, ctx) {
      return clientFor(ctx).syncStock(externalVariantIds);
    },
    syncCost(externalVariantIds, ctx) {
      return clientFor(ctx).syncCost(externalVariantIds, ctx.shipToCountry || "US");
    },
    async pushOrder(order, ctx) {
      const result = await clientFor(ctx).pushOrder(order);
      return { supplierOrderId: result.supplierOrderId };
    },
    pullTracking(supplierOrderId, ctx) {
      return clientFor(ctx).pullTracking(supplierOrderId);
    },
  };
}

function clientFor(ctx: ConnectorContext | AdapterContext) {
  const apiToken = ctx.env.PRINTFUL_API_TOKEN;
  if (!apiToken) throw new PrintfulError("PRINTFUL_API_TOKEN is not set.");
  return createPrintfulClient({
    apiToken,
    storeId: ctx.env.PRINTFUL_STORE_ID || undefined,
    baseUrl: ctx.env.PRINTFUL_API_BASE_URL || undefined,
    autoConfirm: ctx.env.PRINTFUL_AUTO_CONFIRM === "true",
    defaultPrintFileUrl: ctx.env.PRINTFUL_DEFAULT_PRINT_FILE_URL || undefined,
    fetchImpl: ctx.fetchImpl,
  });
}

function parseCents(raw: string | number | undefined): number {
  const num = Number(raw);
  return Number.isFinite(num) && num >= 0 ? Math.round(num * 100) : 0;
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
