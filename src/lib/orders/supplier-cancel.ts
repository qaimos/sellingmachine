import { supplierEnvForStore } from "../suppliers/context";
import { createCjClient } from "../suppliers/cj";
import { createPrintfulClient } from "../suppliers/printful";
import { createPrintifyClient } from "../suppliers/printify";
import { createGelatoClient } from "../suppliers/gelato";

export type SupplierCancelOutcome = {
  /** cancelled: supplier confirmed; not_cancelled: could not cancel (warning); not_applicable: nothing at the supplier. */
  status: "cancelled" | "not_cancelled" | "not_applicable";
  note: string;
};

export type SupplierCancelInput = {
  storeId: string;
  supplierConnector: string | null;
  supplierOrderId: string | null;
  supplierError: string | null;
};

export type SupplierCanceller = (input: SupplierCancelInput) => Promise<SupplierCancelOutcome>;

/** CJ split orders are recorded as "Split into N CJ orders (one per warehouse): id1, id2". */
export function supplierOrderIds(input: Pick<SupplierCancelInput, "supplierOrderId" | "supplierError">): string[] {
  const split = input.supplierError?.match(/Split into \d+ CJ orders \(one per warehouse\): (.+)$/);
  if (split) return split[1].split(",").map((id) => id.trim()).filter(Boolean);
  return input.supplierOrderId ? [input.supplierOrderId] : [];
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export const cancelSupplierOrder: SupplierCanceller = async (input) => {
  const ids = supplierOrderIds(input);
  const connector = input.supplierConnector;
  if (!ids.length || !connector) {
    return { status: "not_applicable", note: "No supplier order was placed for this order." };
  }
  if (connector === "manual" || connector === "example") {
    return { status: "not_applicable", note: `Manual fulfillment (${ids.join(", ")}): make sure nobody ships it.` };
  }
  if (connector === "aliexpress") {
    return {
      status: "not_cancelled",
      note: `AliExpress order ${ids.join(", ")} cannot be cancelled through the API. Cancel it in AliExpress if it has not shipped.`,
    };
  }

  const env = await supplierEnvForStore(input.storeId, connector);
  const results: { id: string; ok: boolean; note: string }[] = [];
  for (const id of ids) {
    try {
      if (connector === "printful") {
        const token = env.PRINTFUL_API_TOKEN;
        if (!token) throw new Error("Printful API token is not set.");
        const client = createPrintfulClient({ apiToken: token, storeId: env.PRINTFUL_STORE_ID || undefined, baseUrl: env.PRINTFUL_API_BASE_URL || undefined });
        const result = await client.cancelOrder(id);
        results.push({ id, ok: true, note: `Printful order ${id} ${result.status}.` });
      } else if (connector === "cj") {
        const apiKey = env.CJ_API_KEY;
        if (!apiKey) throw new Error("CJ_API_KEY is not set.");
        const client = createCjClient({
          apiKey,
          baseUrl: env.CJ_API_BASE_URL,
          delayMs: env.CJ_MIN_INTERVAL_MS ? Number(env.CJ_MIN_INTERVAL_MS) : 1100,
        });
        const result = await client.cancelOrder(id);
        results.push({ id, ok: result.cancelled, note: result.cancelled ? `CJ order ${id} cancelled.` : `CJ order ${id}: ${result.message || "not cancelled"}` });
      } else if (connector === "printify") {
        const token = env.PRINTIFY_API_TOKEN;
        if (!token) throw new Error("Printify API token is not set.");
        const client = createPrintifyClient({ apiToken: token, shopId: env.PRINTIFY_SHOP_ID || undefined, baseUrl: env.PRINTIFY_API_BASE_URL || undefined });
        const result = await client.cancelOrder(id);
        results.push({ id, ok: true, note: `Printify order ${id} ${result.status}.` });
      } else if (connector === "gelato") {
        const apiKey = env.GELATO_API_KEY;
        if (!apiKey) throw new Error("Gelato API key is not set.");
        const client = createGelatoClient({ apiKey, orderBaseUrl: env.GELATO_ORDER_API_BASE_URL || undefined });
        const result = await client.cancelOrder(id);
        results.push({ id, ok: true, note: `Gelato order ${id} ${result.status}.` });
      } else {
        results.push({ id, ok: false, note: `Supplier "${connector}" has no cancellation support; cancel ${id} with the supplier.` });
      }
    } catch (error) {
      results.push({ id, ok: false, note: `${connector} order ${id} could not be cancelled: ${message(error)}` });
    }
  }
  const allOk = results.every((row) => row.ok);
  return { status: allOk ? "cancelled" : "not_cancelled", note: results.map((row) => row.note).join(" ") };
};
