import { createHmac } from "node:crypto";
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

const DEFAULT_SYNC_URL = "https://api-sg.aliexpress.com/sync";
const DEFAULT_AUTH_URL = "https://api-sg.aliexpress.com/rest";

export type AliExpressConfig = {
  appKey: string;
  appSecret: string;
  accessToken?: string;
  refreshToken?: string;
  syncUrl?: string;
  authUrl?: string;
  targetCurrency?: string;
  targetLanguage?: string;
  fetchImpl?: typeof fetch;
  now?: () => number;
};

export type AliExpressTokenResponse = {
  accessToken: string;
  refreshToken?: string;
  expiresIn?: number;
  refreshExpiresIn?: number;
  userId?: string;
};

export class AliExpressError extends Error {
  constructor(message: string, readonly code?: string) {
    super(message);
    this.name = "AliExpressError";
  }
}

/**
 * AliExpress Open Platform (IOP) HMAC-SHA256 signing.
 * - For system REST paths (e.g. "/auth/token/create"), prepend the path before sorted key+value pairs.
 * - For business "/sync" calls where "method" is a parameter, concatenate only sorted key+value pairs.
 */
export function signAliExpressRequest(
  params: Record<string, string | undefined>,
  appSecret: string,
  apiPath?: string,
): string {
  const keys = Object.keys(params)
    .filter((key) => key !== "sign" && params[key] !== undefined && params[key] !== "")
    .sort();
  const joined = keys.map((key) => `${key}${params[key]}`).join("");
  const payload = apiPath && apiPath.startsWith("/") ? `${apiPath}${joined}` : joined;
  return createHmac("sha256", appSecret).update(payload, "utf8").digest("hex").toUpperCase();
}

export function createAliExpressClient(config: AliExpressConfig) {
  const syncUrl = (config.syncUrl || DEFAULT_SYNC_URL).replace(/\/$/, "");
  const authUrl = (config.authUrl || DEFAULT_AUTH_URL).replace(/\/$/, "");
  const fetchImpl = config.fetchImpl ?? fetch;
  const now = config.now ?? (() => Date.now());
  const currency = (config.targetCurrency || "USD").toUpperCase();
  const language = (config.targetLanguage || "EN").toUpperCase();

  async function callAuth(apiPath: "/auth/token/create" | "/auth/token/refresh", extra: Record<string, string>): Promise<AliExpressTokenResponse> {
    const params: Record<string, string> = {
      app_key: config.appKey,
      sign_method: "sha256",
      timestamp: String(now()),
      ...extra,
    };
    params.sign = signAliExpressRequest(params, config.appSecret, apiPath);
    const body = new URLSearchParams(params).toString();
    const res = await fetchImpl(`${authUrl}${apiPath}`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded;charset=utf-8" },
      body,
    });
    const text = await res.text();
    const parsed = safeJson(text);
    if (!res.ok) {
      throw new AliExpressError(`AliExpress OAuth ${apiPath} failed with HTTP ${res.status}.`, String(res.status));
    }
    const err = parsed?.error_response as { code?: string; msg?: string } | undefined;
    if (err) {
      throw new AliExpressError(`AliExpress OAuth error: ${err.msg || err.code || "unknown"}`, err.code);
    }
    const accessToken = String(parsed?.access_token ?? "");
    if (!accessToken) {
      throw new AliExpressError("AliExpress OAuth response did not include an access_token.");
    }
    return {
      accessToken,
      refreshToken: parsed?.refresh_token ? String(parsed.refresh_token) : undefined,
      expiresIn: parsed?.expires_in != null ? Number(parsed.expires_in) : undefined,
      refreshExpiresIn: parsed?.refresh_expires_in != null ? Number(parsed.refresh_expires_in) : undefined,
      userId: parsed?.user_id ? String(parsed.user_id) : undefined,
    };
  }

  async function callSync<T = Record<string, unknown>>(
    method: string,
    extra: Record<string, string | undefined>,
    requireToken = true,
  ): Promise<T> {
    if (requireToken && !config.accessToken) {
      throw new AliExpressError("ALIEXPRESS_ACCESS_TOKEN is not set. Authorize the AliExpress app and save the access token.");
    }
    const params: Record<string, string> = {
      app_key: config.appKey,
      method,
      sign_method: "sha256",
      timestamp: String(now()),
    };
    if (config.accessToken) params.access_token = config.accessToken;
    for (const [key, value] of Object.entries(extra)) {
      if (value !== undefined && value !== "") params[key] = value;
    }
    params.sign = signAliExpressRequest(params, config.appSecret);
    const body = new URLSearchParams(params).toString();
    const res = await fetchImpl(syncUrl, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded;charset=utf-8" },
      body,
    });
    const text = await res.text();
    const parsed = safeJson(text);
    if (!res.ok) {
      throw new AliExpressError(`AliExpress ${method} failed with HTTP ${res.status}.`, String(res.status));
    }
    const err = parsed?.error_response as { code?: string; msg?: string; sub_msg?: string } | undefined;
    if (err) {
      throw new AliExpressError(`AliExpress ${method} error: ${err.sub_msg || err.msg || err.code || "unknown"}`, err.code);
    }
    return parsed as T;
  }

  async function queryFreight(input: {
    productId: string;
    skuId?: string;
    quantity: number;
    shipToCountry: string;
  }): Promise<{ freightCents: number; logisticName?: string }> {
    const reqPayload = {
      quantity: input.quantity,
      shipToCountry: input.shipToCountry.toUpperCase(),
      productId: Number(input.productId) || input.productId,
      selectedSkuId: input.skuId || undefined,
      currency,
      language,
    };
    const data = await callSync<Record<string, unknown>>("aliexpress.ds.freight.query", {
      queryDeliveryReq: JSON.stringify(reqPayload),
    });
    const root = unwrapResponse(data, "aliexpress_ds_freight_query_response");
    const result = (root?.result ?? root) as Record<string, unknown> | undefined;
    const list = extractArray(result?.delivery_options, "delivery_option_d_t_o");
    if (!list.length) return { freightCents: 0 };
    const options = list
      .map((row) => ({
        freightCents: parseCents(row.shipping_fee_cent ?? row.shipping_fee_format ?? row.shipping_fee),
        logisticName: typeof row.code === "string" ? row.code : typeof row.company === "string" ? row.company : undefined,
      }))
      .sort((a, b) => a.freightCents - b.freightCents);
    return options[0] ?? { freightCents: 0 };
  }

  async function getProductRaw(productId: string, shipToCountry: string) {
    const data = await callSync<Record<string, unknown>>("aliexpress.ds.product.get", {
      product_id: productId,
      ship_to_country: shipToCountry.toUpperCase(),
      target_currency: currency,
      target_language: language,
    });
    const root = unwrapResponse(data, "aliexpress_ds_product_get_response");
    const result = (root?.result ?? root) as Record<string, unknown> | undefined;
    if (!result || (!result.ae_item_base_info_dto && !result.ae_item_sku_info_dtos)) {
      throw new AliExpressError(`AliExpress product "${productId}" was not found.`);
    }
    return result;
  }

  return {
    createToken(code: string) {
      return callAuth("/auth/token/create", { code });
    },
    refreshToken(refreshToken?: string) {
      const token = refreshToken || config.refreshToken;
      if (!token) throw new AliExpressError("ALIEXPRESS_REFRESH_TOKEN is not set.");
      return callAuth("/auth/token/refresh", { refresh_token: token });
    },
    async searchProducts(query: string, shipToCountry = "US"): Promise<SupplierSearchHit[]> {
      const data = await callSync<Record<string, unknown>>("aliexpress.ds.text.search", {
        keyWord: query,
        countryCode: shipToCountry.toUpperCase(),
        currency,
        local: language.toLowerCase(),
        pageIndex: "1",
        pageSize: "20",
      });
      const root = unwrapResponse(data, "aliexpress_ds_text_search_response");
      const inner = (root?.data ?? root) as Record<string, unknown> | undefined;
      const products = extractArray(inner?.products, "selection_search_product");
      return products.map((item) => ({
        externalId: String(item.itemId ?? item.product_id ?? ""),
        title: String(item.title ?? item.subject ?? "AliExpress product"),
        costCents: parseCents(item.targetSalePrice ?? item.salePrice ?? item.targetOriginalPrice),
        imageUrl: typeof item.itemMainPic === "string" ? item.itemMainPic : undefined,
        url: typeof item.itemUrl === "string" ? item.itemUrl : undefined,
      })).filter((hit) => Boolean(hit.externalId));
    },
    queryFreight,
    async importProduct(productId: string, shipToCountry = "US"): Promise<ImportedProduct> {
      const result = await getProductRaw(productId, shipToCountry);
      const base = (result.ae_item_base_info_dto ?? {}) as Record<string, unknown>;
      const multimedia = (result.ae_multimedia_info_dto ?? {}) as Record<string, unknown>;
      const pkg = (result.package_info_dto ?? {}) as Record<string, unknown>;
      const title = String(base.subject || `AliExpress product ${productId}`);
      const description = String(base.detail || base.mobile_detail || title);
      const imageUrls = String(multimedia.image_urls || "")
        .split(";")
        .map((url) => url.trim())
        .filter(Boolean);
      const skus = extractArray(result.ae_item_sku_info_dtos, "ae_item_sku_info_d_t_o");
      const firstSkuId = skus[0] ? String(skus[0].sku_id || skus[0].id || "") : undefined;
      const freight = await queryFreight({
        productId,
        skuId: firstSkuId,
        quantity: 1,
        shipToCountry,
      }).catch(() => ({ freightCents: 0, logisticName: undefined }));

      const weightGrams = parseWeightGrams(pkg.gross_weight);
      const variants: ImportedVariant[] = (skus.length ? skus : [{ sku_id: "default", offer_sale_price: base.avg_evaluation_rating ? "0" : "0", sku_available_stock: 0 }]).map((sku, index) => {
        const skuId = String(sku.sku_id || sku.id || `sku-${index + 1}`);
        const costCents = parseCents(sku.offer_sale_price ?? sku.sku_price ?? sku.offer_bulk_sale_price);
        const props = extractArray(sku.ae_sku_property_dtos, "ae_sku_property_d_t_o");
        const options: Record<string, string> = {};
        for (const prop of props) {
          const name = String(prop.sku_property_name || prop.sku_property_id || "Option");
          const val = String(prop.property_value_definition_name || prop.sku_property_value || "");
          if (val) options[name] = val;
        }
        const variantTitle = Object.values(options).join(" / ") || (skus.length === 1 ? "Default" : `Option ${index + 1}`);
        const propImg = props.find((p) => typeof p.sku_image === "string" && p.sku_image)?.sku_image;
        return {
          externalVariantId: formatAliExpressVid(productId, skuId),
          sku: String(sku.sku_code || `AE-${productId}-${skuId}`).slice(0, 60),
          title: variantTitle,
          options,
          costCents,
          landedCostCents: costCents + freight.freightCents,
          stock: Math.max(0, Math.round(Number(sku.sku_available_stock ?? sku.ipm_sku_stock ?? 0) || 0)),
          weightGrams,
          imageUrl: typeof propImg === "string" ? propImg : imageUrls[0],
        };
      });

      return {
        externalId: String(base.product_id || productId),
        title,
        description,
        images: imageUrls.map((url) => ({ url, alt: title })),
        warehouse: "AliExpress",
        shippingEstimateCents: freight.freightCents,
        variants,
      };
    },
    async syncStock(externalVariantIds: string[], shipToCountry = "US"): Promise<StockUpdate[]> {
      const byProduct = groupAliExpressVids(externalVariantIds);
      const updates: StockUpdate[] = [];
      for (const [productId, vids] of byProduct) {
        const result = await getProductRaw(productId, shipToCountry);
        const skus = extractArray(result.ae_item_sku_info_dtos, "ae_item_sku_info_d_t_o");
        for (const { raw, skuId } of vids) {
          const match = skus.find((sku) => String(sku.sku_id || sku.id || "") === skuId);
          updates.push({
            externalVariantId: raw,
            stock: match ? Math.max(0, Math.round(Number(match.sku_available_stock ?? match.ipm_sku_stock ?? 0) || 0)) : 0,
            warehouse: "AliExpress",
          });
        }
      }
      return updates;
    },
    async syncCost(externalVariantIds: string[], shipToCountry = "US"): Promise<CostUpdate[]> {
      const byProduct = groupAliExpressVids(externalVariantIds);
      const updates: CostUpdate[] = [];
      for (const [productId, vids] of byProduct) {
        const result = await getProductRaw(productId, shipToCountry);
        const skus = extractArray(result.ae_item_sku_info_dtos, "ae_item_sku_info_d_t_o");
        const freight = await queryFreight({
          productId,
          skuId: vids[0]?.skuId,
          quantity: 1,
          shipToCountry,
        }).catch(() => ({ freightCents: 0 }));
        for (const { raw, skuId } of vids) {
          const match = skus.find((sku) => String(sku.sku_id || sku.id || "") === skuId);
          if (!match) continue;
          const costCents = parseCents(match.offer_sale_price ?? match.sku_price);
          updates.push({
            externalVariantId: raw,
            costCents,
            landedCostCents: costCents + freight.freightCents,
          });
        }
      }
      return updates;
    },
    async pushOrder(order: SupplierOrder): Promise<{ supplierOrderId: string }> {
      const productItems = order.items.map((item) => {
        const parsed = parseAliExpressVid(item.supplierVid || "");
        const productId = parsed?.productId || item.supplierProductId;
        if (!productId) {
          throw new AliExpressError(`Item ${item.sku} is missing an AliExpress productId:skuId supplierVid.`);
        }
        return {
          product_count: item.quantity,
          product_id: Number(productId) || productId,
          sku_attr: parsed?.skuId || undefined,
          order_memo: order.remark || undefined,
        };
      });
      const phone = (order.address.phone || "0000000000").replace(/[^\d+]/g, "");
      const payload = {
        logistics_address: {
          address: order.address.line1,
          address2: order.address.line2 || undefined,
          city: order.address.city,
          contact_person: order.address.name,
          country: order.address.countryCode.toUpperCase(),
          full_name: order.address.name,
          mobile_no: phone,
          phone_country: "+1",
          province: order.address.state || order.address.city,
          zip: order.address.postalCode || "00000",
        },
        product_items: productItems,
      };
      const data = await callSync<Record<string, unknown>>("aliexpress.ds.order.create", {
        param_place_order_request4_open_api_d_t_o: JSON.stringify(payload),
      });
      const root = unwrapResponse(data, "aliexpress_ds_order_create_response");
      const result = (root?.result ?? root) as Record<string, unknown> | undefined;
      if (result?.is_success === false) {
        throw new AliExpressError(`AliExpress order creation failed: ${String(result.error_msg || result.error_code || "unknown")}`);
      }
      const orderList = extractPrimitiveList(result?.order_list, "number");
      const supplierOrderId = orderList[0] ? String(orderList[0]) : String(result?.order_id ?? "");
      if (!supplierOrderId) {
        throw new AliExpressError("AliExpress order creation succeeded but returned no order id.");
      }
      return { supplierOrderId };
    },
    async getOrderStatus(supplierOrderId: string): Promise<SupplierOrderStatus> {
      const orderData = await callSync<Record<string, unknown>>("aliexpress.trade.ds.order.get", {
        single_order_query: JSON.stringify({ order_id: Number(supplierOrderId) || supplierOrderId }),
      });
      const orderRoot = unwrapResponse(orderData, "aliexpress_trade_ds_order_get_response");
      const orderResult = (orderRoot?.result ?? orderRoot) as Record<string, unknown> | undefined;
      const status = String(orderResult?.order_status || orderResult?.logistics_status || "processing");
      const logisticsList = extractArray(orderResult?.logistics_info_list, "aeop_order_logistics_info");
      const firstLogistics = logisticsList[0];
      if (firstLogistics?.logistics_no) {
        return {
          status,
          tracking: {
            trackingNumber: String(firstLogistics.logistics_no),
            carrier: firstLogistics.logistics_service ? String(firstLogistics.logistics_service) : undefined,
          },
        };
      }
      const trackData = await callSync<Record<string, unknown>>("aliexpress.ds.order.tracking.get", {
        ae_order_id: supplierOrderId,
        language,
      }).catch(() => null);
      if (trackData) {
        const trackRoot = unwrapResponse(trackData, "aliexpress_ds_order_tracking_get_response");
        const trackResult = (trackRoot?.result ?? trackRoot) as Record<string, unknown> | undefined;
        const trackDataObj = (trackResult?.data && typeof trackResult.data === "object" ? trackResult.data : undefined) as Record<string, unknown> | undefined;
        const lines = extractArray(trackDataObj?.tracking_detail_line_list ?? trackResult?.tracking_detail_line_list, "tracking_detail");
        const mailNo = lines[0]?.mail_no ?? trackResult?.mail_no;
        if (mailNo) {
          return {
            status,
            tracking: {
              trackingNumber: String(mailNo),
              carrier: typeof lines[0]?.carrier_name === "string" ? lines[0].carrier_name : undefined,
            },
          };
        }
      }
      return { status };
    },
    async pullTracking(supplierOrderId: string): Promise<TrackingInfo | null> {
      const result = await this.getOrderStatus(supplierOrderId);
      return result.tracking ?? null;
    },
  };
}

export function createAliExpressAdapter(): SupplierAdapter {
  return {
    id: "aliexpress",
    name: "AliExpress Dropshipping",
    async getProduct(externalId, ctx) {
      return clientFor(ctx).importProduct(externalId, ctx.shipToCountry || "US");
    },
    async getStockAndFreight(externalVariantId, ctx): Promise<SupplierStockQuote> {
      const client = clientFor(ctx);
      const parsed = parseAliExpressVid(externalVariantId);
      const shipTo = ctx.shipToCountry || "US";
      const [stock] = await client.syncStock([externalVariantId], shipTo);
      const freight = parsed
        ? await client.queryFreight({ productId: parsed.productId, skuId: parsed.skuId, quantity: 1, shipToCountry: shipTo })
        : { freightCents: 0, logisticName: undefined };
      return {
        stock: stock?.stock ?? 0,
        freightCents: freight.freightCents,
        warehouse: "AliExpress",
        logisticName: freight.logisticName,
      };
    },
    async createOrder(order, ctx): Promise<SupplierOrderResult> {
      const res = await clientFor(ctx).pushOrder(order);
      return { supplierOrderId: res.supplierOrderId, status: "created" };
    },
    async getOrderStatus(supplierOrderId, ctx): Promise<SupplierOrderStatus> {
      return clientFor(ctx).getOrderStatus(supplierOrderId);
    },
  };
}

export function createAliExpressConnector(): SupplierConnector {
  return {
    id: "aliexpress",
    name: "AliExpress Dropshipping",
    searchProducts(query, ctx) {
      return clientFor(ctx).searchProducts(query, ctx.shipToCountry || "US");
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
    pushOrder(order, ctx) {
      return clientFor(ctx).pushOrder(order);
    },
    pullTracking(supplierOrderId, ctx) {
      return clientFor(ctx).pullTracking(supplierOrderId);
    },
  };
}

function clientFor(ctx: ConnectorContext | AdapterContext) {
  const appKey = ctx.env.ALIEXPRESS_APP_KEY;
  const appSecret = ctx.env.ALIEXPRESS_APP_SECRET;
  if (!appKey || !appSecret) {
    throw new AliExpressError("ALIEXPRESS_APP_KEY and ALIEXPRESS_APP_SECRET are required.");
  }
  return createAliExpressClient({
    appKey,
    appSecret,
    accessToken: ctx.env.ALIEXPRESS_ACCESS_TOKEN,
    refreshToken: ctx.env.ALIEXPRESS_REFRESH_TOKEN,
    syncUrl: ctx.env.ALIEXPRESS_API_BASE_URL,
    authUrl: ctx.env.ALIEXPRESS_AUTH_BASE_URL,
    targetCurrency: ctx.env.ALIEXPRESS_TARGET_CURRENCY || "USD",
    targetLanguage: ctx.env.ALIEXPRESS_TARGET_LANGUAGE || "EN",
    fetchImpl: ctx.fetchImpl,
  });
}

export function formatAliExpressVid(productId: string, skuId: string): string {
  return `${productId}:${skuId}`;
}

export function parseAliExpressVid(vid: string): { productId: string; skuId: string } | null {
  const idx = vid.indexOf(":");
  if (idx <= 0) return null;
  return { productId: vid.slice(0, idx), skuId: vid.slice(idx + 1) };
}

function groupAliExpressVids(vids: string[]): Map<string, { raw: string; skuId: string }[]> {
  const map = new Map<string, { raw: string; skuId: string }[]>();
  for (const raw of vids) {
    const parsed = parseAliExpressVid(raw);
    if (!parsed) continue;
    map.set(parsed.productId, [...(map.get(parsed.productId) ?? []), { raw, skuId: parsed.skuId }]);
  }
  return map;
}

function unwrapResponse(data: Record<string, unknown>, wrapperKey: string): Record<string, unknown> | undefined {
  const wrapped = data?.[wrapperKey];
  if (wrapped && typeof wrapped === "object") return wrapped as Record<string, unknown>;
  return data;
}

function extractArray(value: unknown, nestedKey: string): Record<string, unknown>[] {
  if (Array.isArray(value)) return value.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"));
  if (value && typeof value === "object") {
    const inner = (value as Record<string, unknown>)[nestedKey];
    if (Array.isArray(inner)) return inner.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"));
  }
  return [];
}

function extractPrimitiveList(value: unknown, nestedKey: string): (string | number)[] {
  if (Array.isArray(value)) return value as (string | number)[];
  if (value && typeof value === "object") {
    const inner = (value as Record<string, unknown>)[nestedKey];
    if (Array.isArray(inner)) return inner as (string | number)[];
  }
  return [];
}

function parseCents(raw: unknown): number {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return Math.max(0, Math.round(raw * 100));
  }
  if (typeof raw === "string") {
    const match = raw.match(/\d+(?:\.\d+)?/);
    if (match) return Math.max(0, Math.round(Number(match[0]) * 100));
  }
  return 0;
}

function parseWeightGrams(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return 0;
  // AliExpress package gross_weight is in kg (e.g. "0.250")
  return num < 50 ? Math.round(num * 1000) : Math.round(num);
}

function safeJson(text: string): Record<string, unknown> | null {
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return null;
  }
}
