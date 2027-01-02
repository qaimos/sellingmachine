import { dollarsToCents, stripHtml } from "../money";
import type {
  ConnectorContext,
  CostUpdate,
  ImportedProduct,
  ImportedVariant,
  StockUpdate,
  SupplierConnector,
  SupplierOrder,
  TrackingInfo,
} from "./types";

const DEFAULT_BASE = "https://developers.cjdropshipping.com/api2.0/v1";

type FetchLike = typeof fetch;

type CjEnvelope<T> = {
  code?: number;
  result?: boolean;
  message?: string;
  data?: T;
  success?: boolean;
};

export class CjError extends Error {
  constructor(
    message: string,
    readonly code?: number,
  ) {
    super(message);
    this.name = "CjError";
  }
}

type TokenCache = { token: string; expiresAt: number };

export type CjClientOptions = {
  apiKey: string;
  baseUrl?: string;
  fetchImpl?: FetchLike;
  delayMs?: number;
  payType?: number;
  defaultLogistic?: string;
  /** CJ warehouse country used as the freight and order origin. Defaults to CN. */
  fromCountryCode?: string;
  now?: () => number;
};

type CjVariant = {
  vid?: string;
  variantNameEn?: string | null;
  variantSku?: string;
  variantKey?: string;
  variantSellPrice?: number | string;
  variantWeight?: number | string;
  variantImage?: string;
  barcode?: string;
  inventories?: { countryCode?: string; totalInventory?: number }[];
};

type CjProduct = {
  pid?: string;
  productNameEn?: string;
  productSku?: string;
  description?: string;
  bigImage?: string;
  productImageSet?: string[];
  variants?: CjVariant[];
};

type FreightQuote = { logisticName?: string; logisticPrice?: number | string };

/**
 * CJ Dropshipping API 2.0.
 * Docs: https://developers.cjdropshipping.com/en/api/api2/
 *
 * Orders are created with payType 3 (create only, no balance charge) unless
 * CJ_PAY_TYPE is set. Freight is quoted before the order so logisticName is a real CJ method.
 */
export function createCjClient(options: CjClientOptions) {
  const baseUrl = (options.baseUrl ?? DEFAULT_BASE).replace(/\/$/, "");
  const fromCountryCode = (options.fromCountryCode || "CN").toUpperCase();
  const fetchImpl = options.fetchImpl ?? fetch;
  const delayMs = options.delayMs ?? 1100;
  let lastCall = 0;
  let tokenCache: TokenCache | null = null;
  let queue: Promise<unknown> = Promise.resolve();

  async function limited<T>(run: () => Promise<T>): Promise<T> {
    const job = queue.then(async () => {
      const now = options.now?.() ?? Date.now();
      const wait = Math.max(0, delayMs - (now - lastCall));
      if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
      lastCall = options.now?.() ?? Date.now();
      return run();
    });
    queue = job.then(
      () => undefined,
      () => undefined,
    );
    return job;
  }

  async function request<T>(path: string, init: RequestInit, token?: string): Promise<T> {
    const headers = new Headers(init.headers);
    if (token) headers.set("CJ-Access-Token", token);
    if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
    const response = await fetchImpl(`${baseUrl}${path}`, { ...init, headers });
    const json = (await response.json()) as CjEnvelope<T>;
    if (!response.ok || json.code !== 200 || json.result === false || json.success === false) {
      throw new CjError(json.message || `CJ request failed (${response.status})`, json.code);
    }
    return json.data as T;
  }

  async function accessToken(): Promise<string> {
    const now = options.now?.() ?? Date.now();
    if (tokenCache && tokenCache.expiresAt > now + 60_000) return tokenCache.token;
    const data = await limited(() =>
      request<{ accessToken: string; accessTokenExpiryDate?: string }>("/authentication/getAccessToken", {
        method: "POST",
        body: JSON.stringify({ apiKey: options.apiKey }),
      }),
    );
    const expiry = data.accessTokenExpiryDate ? Date.parse(data.accessTokenExpiryDate) : now + 86_400_000;
    tokenCache = { token: data.accessToken, expiresAt: Number.isFinite(expiry) ? expiry : now + 86_400_000 };
    return data.accessToken;
  }

  async function authed<T>(path: string, init: RequestInit = {}): Promise<T> {
    const token = await accessToken();
    return limited(() => request<T>(path, init, token));
  }

  async function freight(vid: string, country: string, startCountry = fromCountryCode): Promise<{ cents: number; logisticName?: string }> {
    const quotes = await authed<FreightQuote[]>("/logistic/freightCalculate", {
      method: "POST",
      body: JSON.stringify({
        startCountryCode: startCountry,
        endCountryCode: country,
        products: [{ vid, quantity: 1 }],
      }),
    });
    const priced = (quotes ?? [])
      .map((quote) => ({ ...quote, cents: dollarsToCents(quote.logisticPrice) }))
      .filter((quote) => quote.cents >= 0)
      .sort((a, b) => a.cents - b.cents);
    return { cents: priced[0]?.cents ?? 0, logisticName: priced[0]?.logisticName };
  }

  function mapProduct(data: CjProduct, shippingCents: number, warehouse?: string): ImportedProduct {
    const images = unique([data.bigImage, ...(data.productImageSet ?? [])].filter((url): url is string => Boolean(url))).map(
      (url) => ({ url, alt: data.productNameEn || "Product photo" }),
    );
    const variants: ImportedVariant[] = (data.variants ?? []).map((variant) => {
      const costCents = dollarsToCents(variant.variantSellPrice);
      const stock = (variant.inventories ?? []).reduce((sum, row) => sum + (row.totalInventory ?? 0), 0);
      return {
        externalVariantId: variant.vid || variant.variantSku || "",
        sku: variant.variantSku || variant.vid || "cj-variant",
        title: variant.variantNameEn || variant.variantKey || data.productNameEn || "Variant",
        options: optionsFromKey(variant.variantKey),
        costCents,
        landedCostCents: costCents + shippingCents,
        stock,
        weightGrams: Math.round(Number(variant.variantWeight) || 0),
        imageUrl: variant.variantImage || undefined,
        barcode: variant.barcode || undefined,
      };
    });
    return {
      externalId: data.pid || "",
      title: data.productNameEn || data.productSku || "CJ product",
      description: stripHtml(data.description || data.productNameEn || ""),
      images,
      warehouse,
      shippingEstimateCents: shippingCents,
      variants: variants.filter((variant) => variant.externalVariantId),
    };
  }

  return {
    async importProduct(pid: string, country = "US"): Promise<ImportedProduct> {
      const data = await authed<CjProduct>(`/product/query?pid=${encodeURIComponent(pid)}`);
      const firstVid = data.variants?.find((variant) => variant.vid)?.vid;
      const quote = firstVid ? await freight(firstVid, country) : { cents: 0 };
      const warehouse = warehouseFrom(data);
      return mapProduct(data, quote.cents, warehouse);
    },
    async syncStock(vids: string[]): Promise<StockUpdate[]> {
      const updates: StockUpdate[] = [];
      for (const vid of vids) {
        const rows = await authed<
          { vid?: string; totalInventoryNum?: number; areaEn?: string; countryCode?: string }[]
        >(`/product/stock/queryByVid?vid=${encodeURIComponent(vid)}`);
        const stock = (rows ?? []).reduce((sum, row) => sum + (row.totalInventoryNum ?? 0), 0);
        updates.push({
          externalVariantId: vid,
          stock,
          warehouse: rows?.[0]?.areaEn || rows?.[0]?.countryCode,
        });
      }
      return updates;
    },
    async syncCost(vids: string[], country = "US"): Promise<CostUpdate[]> {
      const updates: CostUpdate[] = [];
      for (const vid of vids) {
        const data = await authed<{ variantSellPrice?: number | string }>(
          `/product/variant/queryByVid?vid=${encodeURIComponent(vid)}`,
        );
        const quote = await freight(vid, country);
        const costCents = dollarsToCents(data.variantSellPrice);
        updates.push({ externalVariantId: vid, costCents, landedCostCents: costCents + quote.cents });
      }
      return updates;
    },
    async pushOrder(order: SupplierOrder): Promise<{ supplierOrderId: string; logisticName?: string }> {
      const firstVid = order.items.find((item) => item.supplierVid)?.supplierVid;
      const fromCountry = order.fromCountryCode || fromCountryCode;
      const quote = firstVid ? await freight(firstVid, order.address.countryCode || "US", fromCountry) : { cents: 0 };
      const logisticName = quote.logisticName || options.defaultLogistic || "CJPacket Ordinary";
      const data = await authed<{ orderId?: string; orderNumber?: string }>("/shopping/order/createOrderV2", {
        method: "POST",
        body: JSON.stringify({
          orderNumber: order.orderNumber.slice(0, 50),
          shippingZip: order.address.postalCode || "",
          shippingCountry: order.address.countryCode,
          shippingCountryCode: order.address.countryCode,
          shippingProvince: order.address.state || "",
          shippingCity: order.address.city,
          shippingPhone: order.address.phone || "",
          shippingCustomerName: order.address.name,
          shippingAddress: order.address.line1,
          shippingAddress2: order.address.line2 || "",
          email: order.email || "",
          remark: order.remark || "",
          payType: options.payType ?? 3,
          logisticName,
          fromCountryCode: fromCountry,
          platform: "api",
          products: order.items.map((item) => ({
            vid: item.supplierVid,
            sku: item.sku,
            quantity: item.quantity,
          })),
        }),
      });
      const supplierOrderId = data.orderId || data.orderNumber || order.orderNumber;
      return { supplierOrderId, logisticName };
    },
    /**
     * Cancels a CJ order that has not shipped, where CJ's API allows it:
     * - CREATED / IN_CART (not paid at CJ): DELETE /shopping/order/deleteOrder
     * - UNPAID parent order: POST /shopping/order/cancel with returnTo TRASH
     * Paid orders (UNSHIPPED and later) cannot be cancelled through CJ's API.
     */
    async cancelOrder(supplierOrderId: string): Promise<{ cancelled: boolean; status: string; message?: string }> {
      const id = encodeURIComponent(supplierOrderId);
      const detail = await authed<{ orderStatus?: string; trackNumber?: string | null }>(`/shopping/order/getOrderDetail?orderId=${id}`);
      const status = String(detail?.orderStatus || "").toUpperCase();
      if (detail?.trackNumber?.trim() || status === "SHIPPED" || status === "DELIVERED") {
        return { cancelled: false, status: status || "SHIPPED", message: "CJ order has already shipped." };
      }
      if (status === "CANCELLED" || status === "TRASH") return { cancelled: true, status };
      if (status === "CREATED" || status === "IN_CART" || status === "") {
        try {
          await authed<unknown>(`/shopping/order/deleteOrder?orderId=${id}`, { method: "DELETE" });
          return { cancelled: true, status: status || "CREATED" };
        } catch (error) {
          if (status !== "") throw error;
          // Status unknown and delete refused: fall through to the cancel endpoint.
        }
      }
      if (status === "UNPAID" || status === "") {
        const result = await authed<{ status?: string; message?: string | null }>("/shopping/order/cancel", {
          method: "POST",
          body: JSON.stringify({ cjOrderId: supplierOrderId, returnTo: "TRASH" }),
        });
        const outcome = String(result?.status || "").toUpperCase();
        if (outcome === "SUCCESS") return { cancelled: true, status: status || "UNPAID" };
        return {
          cancelled: false,
          status: status || "UNPAID",
          message: outcome === "PROCESSING" ? "CJ is still processing the cancellation; check the order in CJ." : result?.message || "CJ refused the cancellation.",
        };
      }
      return { cancelled: false, status, message: `CJ order is ${status}, which CJ's API cannot cancel. Cancel it in CJ if it has not shipped.` };
    },
    async pullTracking(supplierOrderId: string): Promise<TrackingInfo | null> {
      const data = await authed<{
        trackNumber?: string;
        trackingUrl?: string | null;
        logisticName?: string | null;
        trackingProvider?: string | null;
      }>(`/shopping/order/getOrderDetail?orderId=${encodeURIComponent(supplierOrderId)}`);
      const trackingNumber = data.trackNumber?.trim();
      if (!trackingNumber) return null;
      return {
        trackingNumber,
        trackingUrl: data.trackingUrl || undefined,
        carrier: data.trackingProvider || data.logisticName || undefined,
      };
    },
  };
}

function warehouseFrom(data: CjProduct): string | undefined {
  const codes = (data.variants ?? []).flatMap((variant) => variant.inventories ?? []).map((row) => row.countryCode).filter(Boolean);
  return codes[0] ? `CJ ${codes[0]}` : undefined;
}

function optionsFromKey(key?: string): Record<string, string> {
  if (!key) return {};
  return { Option: key };
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

export function createCjConnector(): SupplierConnector {
  return {
    id: "cj",
    name: "CJ Dropshipping",
    async importProduct(externalId, ctx) {
      const client = clientFrom(ctx);
      return client.importProduct(externalId, ctx.shipToCountry || "US");
    },
    async syncStock(ids, ctx) {
      return clientFrom(ctx).syncStock(ids);
    },
    async syncCost(ids, ctx) {
      return clientFrom(ctx).syncCost(ids, ctx.shipToCountry || "US");
    },
    async pushOrder(order, ctx) {
      const result = await clientFrom(ctx).pushOrder(order);
      return { supplierOrderId: result.supplierOrderId };
    },
    async pullTracking(supplierOrderId, ctx) {
      return clientFrom(ctx).pullTracking(supplierOrderId);
    },
  };
}

function clientFrom(ctx: ConnectorContext) {
  const apiKey = ctx.env.CJ_API_KEY;
  if (!apiKey) throw new CjError("CJ_API_KEY is not set.");
  const payType = Number(ctx.env.CJ_PAY_TYPE || "3");
  return createCjClient({
    apiKey,
    baseUrl: ctx.env.CJ_API_BASE_URL,
    fetchImpl: ctx.fetchImpl,
    delayMs: ctx.env.CJ_MIN_INTERVAL_MS ? Number(ctx.env.CJ_MIN_INTERVAL_MS) : 1100,
    payType: Number.isFinite(payType) ? payType : 3,
    defaultLogistic: ctx.env.CJ_DEFAULT_LOGISTIC,
  });
}
