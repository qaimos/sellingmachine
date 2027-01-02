import type { AdapterContext, SupplierAdapter, SupplierOrderResult, SupplierOrderStatus, SupplierStockQuote } from "./adapter";
import type {
  ConnectorContext,
  CostUpdate,
  ImportedProduct,
  StockUpdate,
  SupplierConnector,
  SupplierOrder,
  SupplierSearchHit,
  TrackingInfo,
} from "./types";

const DEFAULT_PRODUCT_BASE_URL = "https://product.gelatoapis.com/v3";
const DEFAULT_ORDER_BASE_URL = "https://order.gelatoapis.com/v4";

export type GelatoConfig = {
  apiKey: string;
  productBaseUrl?: string;
  orderBaseUrl?: string;
  orderType?: "order" | "draft";
  shipmentMethodUid?: string;
  currency?: string;
  defaultPrintFileUrl?: string;
  fetchImpl?: typeof fetch;
};

export class GelatoError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = "GelatoError";
  }
}

type GelatoCatalog = {
  catalogUid: string;
  title?: string;
};

type GelatoProduct = {
  productUid: string;
  attributes?: Record<string, string>;
  weight?: { value?: number; measureUnit?: string };
  supportedCountries?: string[];
  isPrintable?: boolean;
};

type GelatoPriceRow = {
  productUid?: string;
  country?: string;
  quantity?: number;
  price?: number | string;
  currency?: string;
};

type GelatoQuoteResponse = {
  quotes?: {
    id?: string;
    products?: { productUid?: string; price?: number; currency?: string }[];
    shipmentMethods?: {
      shipmentMethodUid?: string;
      name?: string;
      price?: number;
      currency?: string;
    }[];
  }[];
};

type GelatoOrderRecord = {
  id: string;
  orderReferenceId?: string;
  fulfillmentStatus?: string;
  financialStatus?: string;
  shipment?: {
    shipmentMethodName?: string;
    packages?: {
      trackingCode?: string;
      trackingUrl?: string;
      courier?: string;
    }[];
  };
};

export function createGelatoClient(config: GelatoConfig) {
  const productBaseUrl = (config.productBaseUrl || DEFAULT_PRODUCT_BASE_URL).replace(/\/$/, "");
  const orderBaseUrl = (config.orderBaseUrl || DEFAULT_ORDER_BASE_URL).replace(/\/$/, "");
  const fetchImpl = config.fetchImpl ?? fetch;
  const currency = (config.currency || "USD").toUpperCase();
  const orderType = config.orderType === "order" ? "order" : "draft";
  const shipmentMethodUid = config.shipmentMethodUid || "normal";

  async function request<T>(baseUrl: string, method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
    const res = await fetchImpl(`${baseUrl}${path}`, {
      method,
      headers: {
        "x-api-key": config.apiKey,
        "content-type": "application/json",
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    const parsed = safeJson(text);
    if (!res.ok) {
      const msg = (parsed && typeof parsed === "object" && "message" in parsed && typeof (parsed as { message?: unknown }).message === "string")
        ? (parsed as { message: string }).message
        : `HTTP ${res.status}`;
      throw new GelatoError(`Gelato ${method} ${path} failed: ${msg}`, res.status);
    }
    return parsed as T;
  }

  async function getUnitPriceCents(productUid: string, country: string): Promise<number> {
    const prices = await request<GelatoPriceRow[]>(
      productBaseUrl,
      "GET",
      `/products/${encodeURIComponent(productUid)}/prices?country=${encodeURIComponent(country.toUpperCase())}&currency=${encodeURIComponent(currency)}`,
    ).catch(() => []);
    const row = prices.find((p) => (p.quantity ?? 1) === 1) ?? prices[0];
    return parseCents(row?.price);
  }

  async function quoteOrder(input: {
    productUid: string;
    quantity: number;
    countryCode: string;
    printFileUrl?: string;
  }): Promise<{ productCostCents: number; freightCents: number; shipmentMethodUid?: string }> {
    const fileUrl = input.printFileUrl || config.defaultPrintFileUrl || "https://example.com/artwork.pdf";
    const quote = await request<GelatoQuoteResponse>(orderBaseUrl, "POST", "/orders:quote", {
      orderReferenceId: `quote-${Date.now()}`,
      customerReferenceId: "quote",
      currency,
      allowMultipleQuotes: false,
      recipient: {
        country: input.countryCode.toUpperCase(),
        firstName: "Quote",
        lastName: "Check",
        addressLine1: "1 Main St",
        city: "New York",
        postCode: "10001",
        email: "quote@example.com",
      },
      products: [
        {
          itemReferenceId: "item-1",
          productUid: input.productUid,
          files: [{ type: "default", url: fileUrl }],
          quantity: input.quantity,
        },
      ],
    });
    const firstQuote = quote.quotes?.[0];
    const productCostCents = parseCents(firstQuote?.products?.[0]?.price);
    const methods = (firstQuote?.shipmentMethods ?? [])
      .map((m) => ({
        freightCents: parseCents(m.price),
        uid: m.shipmentMethodUid,
      }))
      .sort((a, b) => a.freightCents - b.freightCents);
    return {
      productCostCents,
      freightCents: methods[0]?.freightCents ?? 0,
      shipmentMethodUid: methods[0]?.uid,
    };
  }

  return {
    quoteOrder,
    async searchProducts(query: string): Promise<SupplierSearchHit[]> {
      const catalogs = await request<GelatoCatalog[]>(productBaseUrl, "GET", "/catalogs");
      const needle = query.trim().toLowerCase();
      return catalogs
        .filter((c) => !needle || `${c.catalogUid} ${c.title ?? ""}`.toLowerCase().includes(needle))
        .slice(0, 20)
        .map((c) => ({
          externalId: c.catalogUid,
          title: c.title || c.catalogUid,
        }));
    },
    async importProduct(productUid: string, shipToCountry = "US"): Promise<ImportedProduct> {
      const product = await request<GelatoProduct>(productBaseUrl, "GET", `/products/${encodeURIComponent(productUid)}`);
      const country = shipToCountry.toUpperCase();
      const [priceCents, quote] = await Promise.all([
        getUnitPriceCents(productUid, country),
        quoteOrder({ productUid, quantity: 1, countryCode: country }).catch(() => ({
          productCostCents: 0,
          freightCents: 0,
          shipmentMethodUid: undefined,
        })),
      ]);
      const costCents = priceCents || quote.productCostCents;
      const freightCents = quote.freightCents;
      const attrs = product.attributes ?? {};
      const title = formatGelatoTitle(product.productUid, attrs);
      const weightGrams = parseWeightGrams(product.weight);
      const active = (attrs.ProductStatus || "activated").toLowerCase() !== "deactivated";
      const supported = !product.supportedCountries?.length || product.supportedCountries.map((c) => c.toUpperCase()).includes(country);
      return {
        externalId: product.productUid,
        title,
        description: Object.entries(attrs).map(([k, v]) => `${k}: ${v}`).join(", ") || title,
        images: [],
        warehouse: "Gelato Global POD",
        shippingEstimateCents: freightCents,
        variants: [
          {
            externalVariantId: product.productUid,
            sku: `GL-${product.productUid.slice(0, 50)}`,
            title: Object.values(attrs).slice(0, 3).join(" / ") || "Default",
            options: attrs,
            costCents,
            landedCostCents: costCents + freightCents,
            stock: active && supported ? 999 : 0,
            weightGrams,
          },
        ],
      };
    },
    async syncStock(externalVariantIds: string[], shipToCountry = "US"): Promise<StockUpdate[]> {
      const country = shipToCountry.toUpperCase();
      const updates: StockUpdate[] = [];
      for (const uid of externalVariantIds) {
        const product = await request<GelatoProduct>(productBaseUrl, "GET", `/products/${encodeURIComponent(uid)}`);
        const active = (product.attributes?.ProductStatus || "activated").toLowerCase() !== "deactivated";
        const supported = !product.supportedCountries?.length || product.supportedCountries.map((c) => c.toUpperCase()).includes(country);
        updates.push({
          externalVariantId: uid,
          stock: active && supported ? 999 : 0,
          warehouse: "Gelato Global POD",
        });
      }
      return updates;
    },
    async syncCost(externalVariantIds: string[], shipToCountry = "US"): Promise<CostUpdate[]> {
      const country = shipToCountry.toUpperCase();
      const updates: CostUpdate[] = [];
      for (const uid of externalVariantIds) {
        const [priceCents, quote] = await Promise.all([
          getUnitPriceCents(uid, country),
          quoteOrder({ productUid: uid, quantity: 1, countryCode: country }).catch(() => ({
            productCostCents: 0,
            freightCents: 0,
          })),
        ]);
        const costCents = priceCents || quote.productCostCents;
        updates.push({
          externalVariantId: uid,
          costCents,
          landedCostCents: costCents + quote.freightCents,
        });
      }
      return updates;
    },
    async pushOrder(order: SupplierOrder): Promise<{ supplierOrderId: string; status: string }> {
      const items = order.items.map((item, idx) => {
        const productUid = item.supplierVid || item.supplierProductId;
        if (!productUid) {
          throw new GelatoError(`Item ${item.sku} is missing a Gelato productUid.`);
        }
        const fileUrl = item.printFileUrl || config.defaultPrintFileUrl;
        if (!fileUrl) {
          throw new GelatoError(`Item ${item.sku} is missing a printFileUrl for Gelato fulfillment.`);
        }
        return {
          itemReferenceId: `${order.orderNumber}-${idx + 1}`,
          productUid,
          files: [{ type: item.printPlacement || "default", url: fileUrl }],
          quantity: item.quantity,
        };
      });
      const [firstName, ...restName] = order.address.name.trim().split(/\s+/);
      const created = await request<GelatoOrderRecord>(orderBaseUrl, "POST", "/orders", {
        orderType,
        orderReferenceId: order.orderNumber,
        customerReferenceId: order.email || order.orderNumber,
        currency: (order.currency || currency).toUpperCase(),
        shipmentMethodUid,
        items,
        shippingAddress: {
          firstName: firstName || "Customer",
          lastName: restName.join(" ") || "-",
          addressLine1: order.address.line1,
          ...(order.address.line2 ? { addressLine2: order.address.line2 } : {}),
          ...(order.address.state ? { state: order.address.state } : {}),
          city: order.address.city,
          postCode: order.address.postalCode || "",
          country: order.address.countryCode.toUpperCase(),
          email: order.email || "",
          ...(order.address.phone ? { phone: order.address.phone } : {}),
        },
      });
      if (!created?.id) {
        throw new GelatoError("Gelato order creation did not return an order id.");
      }
      return {
        supplierOrderId: created.id,
        status: created.fulfillmentStatus || orderType,
      };
    },
    /** Cancels a Gelato order that has not gone into production (POST /orders/{id}:cancel). */
    async cancelOrder(supplierOrderId: string): Promise<{ supplierOrderId: string; status: string }> {
      const path = `/orders/${encodeURIComponent(supplierOrderId)}`;
      const current = await request<GelatoOrderRecord>(orderBaseUrl, "GET", path);
      if (current.fulfillmentStatus === "canceled") return { supplierOrderId, status: "canceled" };
      await request<unknown>(orderBaseUrl, "POST", `${path}:cancel`);
      return { supplierOrderId, status: "canceled" };
    },
    async getOrderStatus(supplierOrderId: string): Promise<SupplierOrderStatus> {
      const order = await request<GelatoOrderRecord>(orderBaseUrl, "GET", `/orders/${encodeURIComponent(supplierOrderId)}`);
      const pkg = order.shipment?.packages?.find((p) => p.trackingCode);
      return {
        status: order.fulfillmentStatus || "processing",
        ...(pkg?.trackingCode
          ? {
              tracking: {
                trackingNumber: pkg.trackingCode,
                trackingUrl: pkg.trackingUrl || undefined,
                carrier: pkg.courier || order.shipment?.shipmentMethodName || undefined,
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

export function createGelatoAdapter(): SupplierAdapter {
  return {
    id: "gelato",
    name: "Gelato (POD)",
    getProduct(externalId, ctx) {
      return clientFor(ctx).importProduct(externalId, ctx.shipToCountry || "US");
    },
    async getStockAndFreight(externalVariantId, ctx): Promise<SupplierStockQuote> {
      const client = clientFor(ctx);
      const shipTo = ctx.shipToCountry || "US";
      const [stock] = await client.syncStock([externalVariantId], shipTo);
      const [cost] = await client.syncCost([externalVariantId], shipTo);
      return {
        stock: stock?.stock ?? 0,
        freightCents: Math.max(0, (cost?.landedCostCents ?? 0) - (cost?.costCents ?? 0)),
        warehouse: "Gelato Global POD",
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

export function createGelatoConnector(): SupplierConnector {
  return {
    id: "gelato",
    name: "Gelato (POD)",
    searchProducts(query, ctx) {
      return clientFor(ctx).searchProducts(query);
    },
    importProduct(externalId, ctx) {
      return clientFor(ctx).importProduct(externalId, ctx.shipToCountry || "US");
    },
    syncStock(externalVariantIds, ctx) {
      return clientFor(ctx).syncStock(externalVariantIds, ctx.shipToCountry || "US");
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
  const apiKey = ctx.env.GELATO_API_KEY;
  if (!apiKey) throw new GelatoError("GELATO_API_KEY is not set.");
  return createGelatoClient({
    apiKey,
    productBaseUrl: ctx.env.GELATO_PRODUCT_API_BASE_URL || undefined,
    orderBaseUrl: ctx.env.GELATO_ORDER_API_BASE_URL || undefined,
    orderType: ctx.env.GELATO_ORDER_TYPE === "order" ? "order" : "draft",
    shipmentMethodUid: ctx.env.GELATO_SHIPMENT_METHOD_UID || undefined,
    currency: ctx.env.GELATO_CURRENCY || "USD",
    defaultPrintFileUrl: ctx.env.GELATO_DEFAULT_PRINT_FILE_URL || undefined,
    fetchImpl: ctx.fetchImpl,
  });
}

function formatGelatoTitle(uid: string, attrs: Record<string, string>): string {
  const parts = [attrs.GarmentCategory, attrs.GarmentSubcategory, attrs.GarmentSize, attrs.GarmentColor, attrs.PaperFormat]
    .filter(Boolean);
  if (parts.length) return `Gelato ${parts.join(" ")}`;
  return uid.replace(/[_-]+/g, " ").trim();
}

function parseCents(raw: string | number | undefined): number {
  const num = Number(raw);
  return Number.isFinite(num) && num >= 0 ? Math.round(num * 100) : 0;
}

function parseWeightGrams(weight?: { value?: number; measureUnit?: string }): number {
  if (!weight?.value || !Number.isFinite(weight.value)) return 0;
  const unit = (weight.measureUnit || "grams").toLowerCase();
  if (unit.startsWith("kg")) return Math.round(weight.value * 1000);
  if (unit.startsWith("oz")) return Math.round(weight.value * 28.3495);
  return Math.round(weight.value);
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
