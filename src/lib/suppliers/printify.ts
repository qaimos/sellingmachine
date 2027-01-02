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

const DEFAULT_BASE_URL = "https://api.printify.com/v1";

export type PrintifyConfig = {
  apiToken: string;
  shopId?: string;
  baseUrl?: string;
  sendToProduction?: boolean;
  defaultPrintFileUrl?: string;
  fetchImpl?: typeof fetch;
};

export class PrintifyError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = "PrintifyError";
  }
}

type PrintifyBlueprint = {
  id: number;
  title?: string;
  description?: string;
  brand?: string;
  model?: string;
  images?: string[];
};

type PrintifyProvider = {
  id: number;
  title?: string;
};

type PrintifyCatalogVariant = {
  id: number;
  title?: string;
  options?: Record<string, string>;
  placeholders?: { position?: string }[];
  cost?: number;
};

type PrintifyShippingProfile = {
  variant_ids?: number[];
  first_item?: { cost?: number; currency?: string };
  additional_items?: { cost?: number; currency?: string };
  countries?: string[];
};

type PrintifyShopProduct = {
  id: string;
  title?: string;
  description?: string;
  blueprint_id?: number;
  print_provider_id?: number;
  images?: { src?: string }[];
  variants?: {
    id: number;
    sku?: string;
    title?: string;
    cost?: number;
    price?: number;
    is_enabled?: boolean;
    is_available?: boolean;
  }[];
};

type PrintifyOrderRecord = {
  id: string;
  status?: string;
  shipments?: {
    carrier?: string;
    number?: string;
    url?: string;
  }[];
};

export function createPrintifyClient(config: PrintifyConfig) {
  const baseUrl = (config.baseUrl || DEFAULT_BASE_URL).replace(/\/$/, "");
  const fetchImpl = config.fetchImpl ?? fetch;

  async function request<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
    const res = await fetchImpl(`${baseUrl}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${config.apiToken}`,
        "content-type": "application/json",
        "user-agent": "SellingMachine/1.0",
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    const parsed = safeJson(text);
    if (!res.ok) {
      const msg = (parsed && typeof parsed === "object" && "message" in parsed && typeof (parsed as { message?: unknown }).message === "string")
        ? (parsed as { message: string }).message
        : `HTTP ${res.status}`;
      throw new PrintifyError(`Printify ${method} ${path} failed: ${msg}`, res.status);
    }
    return parsed as T;
  }

  function requireShopId(): string {
    if (!config.shopId) throw new PrintifyError("PRINTIFY_SHOP_ID is required for Printify shop products and orders.");
    return config.shopId;
  }

  async function getShippingByVariant(blueprintId: number, providerId: number, shipToCountry: string): Promise<Map<number, number>> {
    const data = await request<{ profiles?: PrintifyShippingProfile[] }>(
      "GET",
      `/catalog/blueprints/${blueprintId}/print_providers/${providerId}/shipping.json`,
    ).catch(() => ({ profiles: [] }));
    const country = shipToCountry.toUpperCase();
    const map = new Map<number, number>();
    const profiles = data.profiles ?? [];
    for (const profile of profiles) {
      const countries = (profile.countries ?? []).map((c) => c.toUpperCase());
      const matchesCountry = countries.includes(country);
      const isFallback = countries.includes("REST_OF_THE_WORLD");
      if (!matchesCountry && !isFallback) continue;
      const costCents = Math.max(0, Math.round(Number(profile.first_item?.cost ?? 0) || 0));
      for (const vid of profile.variant_ids ?? []) {
        if (matchesCountry || !map.has(vid)) {
          map.set(vid, costCents);
        }
      }
    }
    return map;
  }

  async function resolveBlueprintProvider(externalId: string): Promise<{ blueprintId: number; providerId: number }> {
    const parts = externalId.split(":");
    const blueprintId = Number(parts[0]);
    if (!Number.isInteger(blueprintId) || blueprintId <= 0) {
      throw new PrintifyError(`Invalid Printify blueprint id "${externalId}". Use "<blueprintId>" or "<blueprintId>:<printProviderId>" (or "shop:<productId>").`);
    }
    if (parts[1]) {
      const providerId = Number(parts[1]);
      if (!Number.isInteger(providerId) || providerId <= 0) {
        throw new PrintifyError(`Invalid Printify printProviderId in "${externalId}".`);
      }
      return { blueprintId, providerId };
    }
    const providers = await request<PrintifyProvider[]>("GET", `/catalog/blueprints/${blueprintId}/print_providers.json`);
    if (!providers.length) {
      throw new PrintifyError(`Printify blueprint ${blueprintId} has no available print providers.`);
    }
    return { blueprintId, providerId: providers[0].id };
  }

  return {
    async searchProducts(query: string): Promise<SupplierSearchHit[]> {
      const blueprints = await request<PrintifyBlueprint[]>("GET", "/catalog/blueprints.json");
      const needle = query.trim().toLowerCase();
      return blueprints
        .filter((item) => {
          if (!needle) return true;
          const haystack = `${item.title ?? ""} ${item.brand ?? ""} ${item.model ?? ""} ${item.description ?? ""}`.toLowerCase();
          return haystack.includes(needle);
        })
        .slice(0, 20)
        .map((item) => ({
          externalId: String(item.id),
          title: item.title || `Printify Blueprint ${item.id}`,
          imageUrl: item.images?.[0],
        }));
    },
    async importProduct(externalId: string, shipToCountry = "US"): Promise<ImportedProduct> {
      if (externalId.startsWith("shop:")) {
        const shopId = requireShopId();
        const productId = externalId.slice("shop:".length);
        const product = await request<PrintifyShopProduct>("GET", `/shops/${encodeURIComponent(shopId)}/products/${encodeURIComponent(productId)}.json`);
        const shippingMap = product.blueprint_id && product.print_provider_id
          ? await getShippingByVariant(product.blueprint_id, product.print_provider_id, shipToCountry)
          : new Map<number, number>();
        const enabledVariants = (product.variants ?? []).filter((v) => v.is_enabled !== false);
        const title = product.title || `Printify Product ${productId}`;
        const variants: ImportedVariant[] = enabledVariants.map((variant) => {
          const costCents = Math.max(0, Math.round(Number(variant.cost ?? 0) || 0));
          const freight = shippingMap.get(variant.id) ?? 0;
          return {
            externalVariantId: `shop:${product.id}:${variant.id}`,
            sku: (variant.sku || `PI-${product.id}-${variant.id}`).slice(0, 60),
            title: variant.title || String(variant.id),
            options: {},
            costCents,
            landedCostCents: costCents + freight,
            stock: variant.is_available === false ? 0 : 999,
            weightGrams: 0,
          };
        });
        const firstFreight = variants[0] ? Math.max(0, variants[0].landedCostCents - variants[0].costCents) : 0;
        return {
          externalId: `shop:${product.id}`,
          title,
          description: product.description || title,
          images: (product.images ?? []).map((img) => img.src).filter((u): u is string => Boolean(u)).map((url) => ({ url, alt: title })),
          warehouse: "Printify POD",
          shippingEstimateCents: firstFreight,
          variants,
        };
      }

      const { blueprintId, providerId } = await resolveBlueprintProvider(externalId);
      const [blueprint, variantData, shippingMap] = await Promise.all([
        request<PrintifyBlueprint>("GET", `/catalog/blueprints/${blueprintId}.json`),
        request<{ id?: number; title?: string; variants?: PrintifyCatalogVariant[] }>(
          "GET",
          `/catalog/blueprints/${blueprintId}/print_providers/${providerId}/variants.json`,
        ),
        getShippingByVariant(blueprintId, providerId, shipToCountry),
      ]);
      const rawVariants = variantData.variants ?? [];
      if (!rawVariants.length) {
        throw new PrintifyError(`Printify blueprint ${blueprintId} / provider ${providerId} returned no variants.`);
      }
      const title = blueprint.title || `Printify Blueprint ${blueprintId}`;
      const variants: ImportedVariant[] = rawVariants.map((variant) => {
        const costCents = Math.max(0, Math.round(Number(variant.cost ?? 0) || 0));
        const freight = shippingMap.get(variant.id) ?? 0;
        return {
          externalVariantId: `${blueprintId}:${providerId}:${variant.id}`,
          sku: `PI-${blueprintId}-${providerId}-${variant.id}`,
          title: variant.title || Object.values(variant.options ?? {}).join(" / ") || String(variant.id),
          options: variant.options ?? {},
          costCents,
          landedCostCents: costCents + freight,
          stock: 999,
          weightGrams: 0,
          imageUrl: blueprint.images?.[0],
        };
      });
      const firstFreight = variants[0] ? Math.max(0, variants[0].landedCostCents - variants[0].costCents) : 0;
      return {
        externalId: `${blueprintId}:${providerId}`,
        title,
        description: blueprint.description || title,
        images: (blueprint.images ?? []).map((url) => ({ url, alt: title })),
        brand: blueprint.brand || undefined,
        warehouse: variantData.title ? `Printify (${variantData.title})` : "Printify POD",
        shippingEstimateCents: firstFreight,
        variants,
      };
    },
    async syncStock(externalVariantIds: string[]): Promise<StockUpdate[]> {
      const updates: StockUpdate[] = [];
      const seenProviders = new Map<string, Set<number>>();
      for (const raw of externalVariantIds) {
        const parsed = parsePrintifyVid(raw);
        if (!parsed) continue;
        if (parsed.kind === "shop") {
          const shopId = requireShopId();
          const product = await request<PrintifyShopProduct>("GET", `/shops/${encodeURIComponent(shopId)}/products/${encodeURIComponent(parsed.productId)}.json`);
          const match = product.variants?.find((v) => v.id === parsed.variantId);
          updates.push({
            externalVariantId: raw,
            stock: match && match.is_available !== false && match.is_enabled !== false ? 999 : 0,
            warehouse: "Printify POD",
          });
          continue;
        }
        const key = `${parsed.blueprintId}:${parsed.providerId}`;
        let validIds = seenProviders.get(key);
        if (!validIds) {
          const data = await request<{ variants?: PrintifyCatalogVariant[] }>(
            "GET",
            `/catalog/blueprints/${parsed.blueprintId}/print_providers/${parsed.providerId}/variants.json`,
          );
          validIds = new Set((data.variants ?? []).map((v) => v.id));
          seenProviders.set(key, validIds);
        }
        updates.push({
          externalVariantId: raw,
          stock: validIds.has(parsed.variantId) ? 999 : 0,
          warehouse: "Printify POD",
        });
      }
      return updates;
    },
    async syncCost(externalVariantIds: string[], shipToCountry = "US"): Promise<CostUpdate[]> {
      const updates: CostUpdate[] = [];
      const shippingCache = new Map<string, Map<number, number>>();
      const variantCache = new Map<string, Map<number, number>>();
      for (const raw of externalVariantIds) {
        const parsed = parsePrintifyVid(raw);
        if (!parsed) continue;
        if (parsed.kind === "shop") {
          const shopId = requireShopId();
          const product = await request<PrintifyShopProduct>("GET", `/shops/${encodeURIComponent(shopId)}/products/${encodeURIComponent(parsed.productId)}.json`);
          const match = product.variants?.find((v) => v.id === parsed.variantId);
          if (!match) continue;
          const costCents = Math.max(0, Math.round(Number(match.cost ?? 0) || 0));
          const freight = product.blueprint_id && product.print_provider_id
            ? (await getShippingByVariant(product.blueprint_id, product.print_provider_id, shipToCountry)).get(parsed.variantId) ?? 0
            : 0;
          updates.push({ externalVariantId: raw, costCents, landedCostCents: costCents + freight });
          continue;
        }
        const key = `${parsed.blueprintId}:${parsed.providerId}`;
        let costs = variantCache.get(key);
        if (!costs) {
          const data = await request<{ variants?: PrintifyCatalogVariant[] }>(
            "GET",
            `/catalog/blueprints/${parsed.blueprintId}/print_providers/${parsed.providerId}/variants.json`,
          );
          costs = new Map((data.variants ?? []).map((v) => [v.id, Math.max(0, Math.round(Number(v.cost ?? 0) || 0))]));
          variantCache.set(key, costs);
        }
        let shipMap = shippingCache.get(key);
        if (!shipMap) {
          shipMap = await getShippingByVariant(parsed.blueprintId, parsed.providerId, shipToCountry);
          shippingCache.set(key, shipMap);
        }
        const costCents = costs.get(parsed.variantId) ?? 0;
        const freight = shipMap.get(parsed.variantId) ?? 0;
        updates.push({ externalVariantId: raw, costCents, landedCostCents: costCents + freight });
      }
      return updates;
    },
    async pushOrder(order: SupplierOrder): Promise<{ supplierOrderId: string; status: string }> {
      const shopId = requireShopId();
      const lineItems = order.items.map((item) => {
        const parsed = parsePrintifyVid(item.supplierVid || "");
        if (!parsed) {
          throw new PrintifyError(`Item ${item.sku} has an invalid Printify supplierVid "${item.supplierVid || ""}".`);
        }
        if (parsed.kind === "shop") {
          return {
            product_id: parsed.productId,
            variant_id: parsed.variantId,
            quantity: item.quantity,
          };
        }
        const fileUrl = item.printFileUrl || config.defaultPrintFileUrl;
        if (!fileUrl) {
          throw new PrintifyError(`Item ${item.sku} is missing a printFileUrl for Printify fulfillment.`);
        }
        const placement = item.printPlacement || "front";
        return {
          print_provider_id: parsed.providerId,
          blueprint_id: parsed.blueprintId,
          variant_id: parsed.variantId,
          print_areas: { [placement]: fileUrl },
          quantity: item.quantity,
        };
      });

      const [firstName, ...restName] = order.address.name.trim().split(/\s+/);
      const created = await request<{ id: string }>("POST", `/shops/${encodeURIComponent(shopId)}/orders.json`, {
        external_id: order.orderNumber,
        label: order.orderNumber,
        line_items: lineItems,
        shipping_method: 1,
        send_shipping_notification: false,
        address_to: {
          first_name: firstName || "Customer",
          last_name: restName.join(" ") || "-",
          email: order.email || "",
          phone: order.address.phone || "",
          country: order.address.countryCode.toUpperCase(),
          region: order.address.state || "",
          address1: order.address.line1,
          address2: order.address.line2 || "",
          city: order.address.city,
          zip: order.address.postalCode || "",
        },
      });
      if (!created?.id) {
        throw new PrintifyError("Printify order creation did not return an order id.");
      }
      if (config.sendToProduction) {
        await request("POST", `/shops/${encodeURIComponent(shopId)}/orders/${encodeURIComponent(created.id)}/send_to_production.json`);
        return { supplierOrderId: created.id, status: "in-production" };
      }
      return { supplierOrderId: created.id, status: "on-hold" };
    },
    async sendToProduction(supplierOrderId: string): Promise<void> {
      const shopId = requireShopId();
      await request("POST", `/shops/${encodeURIComponent(shopId)}/orders/${encodeURIComponent(supplierOrderId)}/send_to_production.json`);
    },
    /** Cancels a Printify order that has not been paid/sent to production (POST .../cancel.json). */
    async cancelOrder(supplierOrderId: string): Promise<{ supplierOrderId: string; status: string }> {
      const shopId = requireShopId();
      const path = `/shops/${encodeURIComponent(shopId)}/orders/${encodeURIComponent(supplierOrderId)}`;
      const current = await request<PrintifyOrderRecord>("GET", `${path}.json`);
      if (current.status === "canceled") return { supplierOrderId, status: "canceled" };
      const cancelled = await request<PrintifyOrderRecord | null>("POST", `${path}/cancel.json`);
      return { supplierOrderId, status: cancelled?.status || "canceled" };
    },
    async getOrderStatus(supplierOrderId: string): Promise<SupplierOrderStatus> {
      const shopId = requireShopId();
      const order = await request<PrintifyOrderRecord>("GET", `/shops/${encodeURIComponent(shopId)}/orders/${encodeURIComponent(supplierOrderId)}.json`);
      const shipment = order.shipments?.find((row) => row.number);
      return {
        status: order.status || "processing",
        ...(shipment?.number
          ? {
              tracking: {
                trackingNumber: shipment.number,
                trackingUrl: shipment.url || undefined,
                carrier: shipment.carrier || undefined,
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

export function createPrintifyAdapter(): SupplierAdapter {
  return {
    id: "printify",
    name: "Printify (POD)",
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
        warehouse: "Printify POD",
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

export function createPrintifyConnector(): SupplierConnector {
  return {
    id: "printify",
    name: "Printify (POD)",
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

export function parsePrintifyVid(
  raw: string,
): { kind: "shop"; productId: string; variantId: number } | { kind: "blueprint"; blueprintId: number; providerId: number; variantId: number } | null {
  const parts = raw.split(":");
  if (parts.length !== 3) return null;
  if (parts[0] === "shop") {
    const variantId = Number(parts[2]);
    if (!parts[1] || !Number.isInteger(variantId)) return null;
    return { kind: "shop", productId: parts[1], variantId };
  }
  const blueprintId = Number(parts[0]);
  const providerId = Number(parts[1]);
  const variantId = Number(parts[2]);
  if (!Number.isInteger(blueprintId) || !Number.isInteger(providerId) || !Number.isInteger(variantId)) return null;
  return { kind: "blueprint", blueprintId, providerId, variantId };
}

function clientFor(ctx: ConnectorContext | AdapterContext) {
  const apiToken = ctx.env.PRINTIFY_API_TOKEN;
  if (!apiToken) throw new PrintifyError("PRINTIFY_API_TOKEN is not set.");
  return createPrintifyClient({
    apiToken,
    shopId: ctx.env.PRINTIFY_SHOP_ID || undefined,
    baseUrl: ctx.env.PRINTIFY_API_BASE_URL || undefined,
    sendToProduction: ctx.env.PRINTIFY_SEND_TO_PRODUCTION === "true",
    defaultPrintFileUrl: ctx.env.PRINTIFY_DEFAULT_PRINT_FILE_URL || undefined,
    fetchImpl: ctx.fetchImpl,
  });
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
