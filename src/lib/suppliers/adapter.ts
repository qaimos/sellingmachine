import type { ConnectorContext, ImportedProduct, SupplierOrder, TrackingInfo } from "./types";

export type AdapterContext = ConnectorContext & {
  inventories?: { countryCode?: string; totalInventory?: number }[];
  warehouse?: string;
  notifyEmail?: string;
  storeName?: string;
};

export type SupplierStockQuote = {
  stock: number;
  freightCents: number;
  warehouse?: string;
  logisticName?: string;
};

export type SupplierOrderResult = {
  supplierOrderId: string;
  status: string;
};

export type SupplierOrderStatus = {
  status: string;
  tracking?: TrackingInfo;
};

/**
 * Fulfillment adapter. Checkout keeps calling the connector registry.
 * New suppliers implement this surface and register in `adapters.ts`.
 */
export interface SupplierAdapter {
  id: string;
  name: string;
  getProduct(externalId: string, ctx: AdapterContext): Promise<ImportedProduct>;
  getStockAndFreight(externalVariantId: string, ctx: AdapterContext): Promise<SupplierStockQuote>;
  createOrder(order: SupplierOrder, ctx: AdapterContext): Promise<SupplierOrderResult>;
  getOrderStatus(supplierOrderId: string, ctx: AdapterContext): Promise<SupplierOrderStatus>;
}
