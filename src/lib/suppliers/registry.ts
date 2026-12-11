import { createCjConnector } from "./cj";
import { createExampleConnector } from "./example";
import type { SupplierConnector } from "./types";

const connectors: SupplierConnector[] = [createCjConnector(), createExampleConnector()];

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
