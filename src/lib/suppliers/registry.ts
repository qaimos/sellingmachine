import { createAliExpressConnector } from "./aliexpress";
import { createCjConnector } from "./cj";
import { createExampleConnector } from "./example";
import { createGelatoConnector } from "./gelato";
import { createManualAdapter } from "./manual";
import { createPrintfulConnector } from "./printful";
import { createPrintifyConnector } from "./printify";
import type { SupplierConnector } from "./types";

function createManualConnector(): SupplierConnector {
  const adapter = createManualAdapter();
  return {
    id: adapter.id,
    name: adapter.name,
    importProduct(externalId, ctx) {
      return adapter.getProduct(externalId, ctx);
    },
    async syncStock() {
      return [];
    },
    async syncCost() {
      return [];
    },
    async pushOrder(order, ctx) {
      const result = await adapter.createOrder(order, ctx);
      return { supplierOrderId: result.supplierOrderId };
    },
    async pullTracking() {
      return null;
    },
  };
}

const connectors: SupplierConnector[] = [
  createCjConnector(),
  createExampleConnector(),
  createManualConnector(),
  createAliExpressConnector(),
  createPrintfulConnector(),
  createPrintifyConnector(),
  createGelatoConnector(),
];

export function listConnectors(): { id: string; name: string }[] {
  return connectors.map((connector) => ({ id: connector.id, name: connector.name }));
}

export function getConnector(id: string): SupplierConnector {
  const connector = connectors.find((item) => item.id === id);
  if (!connector) {
    throw new Error(`Unknown supplier connector "${id}". Known connectors: ${connectors.map((item) => item.id).join(", ")}.`);
  }
  return connector;
}
