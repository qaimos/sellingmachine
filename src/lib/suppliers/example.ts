import type { ConnectorContext, ImportedProduct, SupplierConnector, SupplierOrder, TrackingInfo } from "./types";

/**
 * In-memory sample connector. It shows the plug-in shape without calling a network.
 * Tracking stays empty unless `stubTracking` is set, so a demo store never emails a made-up number.
 */
export function createExampleConnector(options?: { stubTracking?: boolean }): SupplierConnector {
  const catalog: Record<string, ImportedProduct> = {
    "EX-MUG-01": {
      externalId: "EX-MUG-01",
      title: "Speckled sample mug",
      description: "A 300ml stoneware mug from the example supplier. Sample data, not a live wholesaler.",
      warehouse: "Example warehouse",
      shippingEstimateCents: 450,
      images: [{ url: "/products/mug.png", alt: "Speckled sample mug" }],
      brand: "Example Supply",
      variants: [
        {
          externalVariantId: "EX-MUG-01-CLAY",
          sku: "EX-MUG-01-CLAY",
          title: "Clay",
          options: { Color: "Clay" },
          costCents: 480,
          landedCostCents: 930,
          stock: 40,
          weightGrams: 380,
          barcode: "00012345678905",
        },
      ],
    },
  };

  return {
    id: "example",
    name: "Example supplier (stub)",
    async importProduct(externalId: string) {
      const product = catalog[externalId];
      if (!product) throw new Error(`Example supplier has no product ${externalId}. Try EX-MUG-01.`);
      return structuredClone(product);
    },
    async syncStock(externalVariantIds: string[]) {
      return externalVariantIds.map((id) => ({
        externalVariantId: id,
        stock: id.startsWith("EX-") ? 40 : 0,
        warehouse: "Example warehouse",
      }));
    },
    async syncCost(externalVariantIds: string[]) {
      return externalVariantIds.map((id) => ({
        externalVariantId: id,
        costCents: 480,
        landedCostCents: 930,
      }));
    },
    async pushOrder(order: SupplierOrder) {
      if (!order.items.length) throw new Error("Example supplier received an empty order.");
      return { supplierOrderId: `ex_${order.orderNumber}` };
    },
    async pullTracking(supplierOrderId: string, ctx: ConnectorContext): Promise<TrackingInfo | null> {
      const enabled = options?.stubTracking || ctx.env.EXAMPLE_SUPPLIER_STUB_TRACKING === "true";
      if (!enabled || !supplierOrderId.startsWith("ex_")) return null;
      return {
        trackingNumber: `EX${supplierOrderId.slice(3, 12)}`,
        carrier: "Example Parcel",
        trackingUrl: `https://example.com/track/${supplierOrderId}`,
      };
    },
  };
}
