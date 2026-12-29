export type ImportedVariant = {
  externalVariantId: string;
  sku: string;
  title: string;
  options: Record<string, string>;
  /** Supplier product price in cents, before freight. */
  costCents: number;
  /** Product cost plus the single-unit freight estimate. */
  landedCostCents: number;
  stock: number;
  weightGrams: number;
  imageUrl?: string;
  barcode?: string;
};

export type ImportedProduct = {
  externalId: string;
  title: string;
  description: string;
  images: { url: string; alt: string }[];
  brand?: string;
  warehouse?: string;
  shippingEstimateCents?: number;
  variants: ImportedVariant[];
};

export type SupplierSearchHit = {
  externalId: string;
  title: string;
  costCents?: number;
  imageUrl?: string;
  url?: string;
};

export type SupplierOrderItem = {
  supplierVid?: string;
  supplierProductId?: string;
  sku: string;
  quantity: number;
  title?: string;
  /** Print-ready artwork URL for print-on-demand suppliers (Printful, Printify, Gelato). */
  printFileUrl?: string;
  /** Optional placement name (e.g. "default", "front", "back"). */
  printPlacement?: string;
};

export type SupplierAddress = {
  name: string;
  phone?: string;
  line1: string;
  line2?: string;
  city: string;
  state?: string;
  postalCode?: string;
  countryCode: string;
};

export type SupplierOrder = {
  orderNumber: string;
  email?: string;
  currency?: string;
  address: SupplierAddress;
  items: SupplierOrderItem[];
  remark?: string;
  /** CJ warehouse country the items ship from. Defaults to CN. */
  fromCountryCode?: string;
};

export type StockUpdate = {
  externalVariantId: string;
  stock: number;
  warehouse?: string;
};

export type CostUpdate = {
  externalVariantId: string;
  costCents: number;
  landedCostCents: number;
};

export type TrackingInfo = {
  trackingNumber: string;
  trackingUrl?: string;
  carrier?: string;
};

export type ConnectorContext = {
  env: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  /** Destination used for a freight estimate. */
  shipToCountry?: string;
};

/**
 * Plug-in supplier. CJ, AliExpress, Printful, Printify, Gelato, and others
 * implement this same surface and register in `registry.ts`.
 */
export interface SupplierConnector {
  id: string;
  name: string;
  searchProducts?(query: string, ctx: ConnectorContext): Promise<SupplierSearchHit[]>;
  importProduct(externalId: string, ctx: ConnectorContext): Promise<ImportedProduct>;
  syncStock(externalVariantIds: string[], ctx: ConnectorContext): Promise<StockUpdate[]>;
  syncCost(externalVariantIds: string[], ctx: ConnectorContext): Promise<CostUpdate[]>;
  pushOrder(order: SupplierOrder, ctx: ConnectorContext): Promise<{ supplierOrderId: string }>;
  pullTracking(supplierOrderId: string, ctx: ConnectorContext): Promise<TrackingInfo | null>;
}
