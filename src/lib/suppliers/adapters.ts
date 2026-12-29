import { createAliExpressAdapter } from "./aliexpress";
import { createCjAdapter } from "./cj-adapter";
import { createGelatoAdapter } from "./gelato";
import { createManualAdapter } from "./manual";
import { createPrintfulAdapter } from "./printful";
import { createPrintifyAdapter } from "./printify";
import type { SupplierAdapter } from "./adapter";

const adapters: SupplierAdapter[] = [
  createCjAdapter(),
  createManualAdapter(),
  createAliExpressAdapter(),
  createPrintfulAdapter(),
  createPrintifyAdapter(),
  createGelatoAdapter(),
];

export function listAdapters(): { id: string; name: string }[] {
  return adapters.map((adapter) => ({ id: adapter.id, name: adapter.name }));
}

export function getAdapter(id: string): SupplierAdapter {
  const adapter = adapters.find((item) => item.id === id);
  if (!adapter) {
    throw new Error(`Unknown supplier adapter "${id}". Known adapters: ${adapters.map((item) => item.id).join(", ")}.`);
  }
  return adapter;
}
