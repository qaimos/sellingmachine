import { db } from "../../db";
import { feedVariants } from "../../catalog/public";
import { shipTo } from "../../store/current";
import { readModuleConfig, recordModuleSync } from "../state";
import { syncGoogleMerchantCatalog } from "./sync";

export async function runStoreMerchantSync(storeId: string, origin: string, fetchImpl?: typeof fetch) {
  const store = await db().store.findUnique({ where: { id: storeId } });
  if (!store) return { ok: false as const, pushedCount: 0, errors: [] as string[], reason: "Store not found.", status: "" };
  const saved = await readModuleConfig(store.id, "google-merchant");
  const items = await feedVariants(store);
  const result = await syncGoogleMerchantCatalog({
    config: saved?.config ?? {},
    store: {
      name: store.name,
      currency: store.currency,
      shipTo: shipTo(store),
      shippingFlatCents: store.shippingFlatCents,
      freeShippingThresholdCents: store.freeShippingThresholdCents,
    },
    items,
    origin,
    fetchImpl,
  });
  await recordModuleSync(store.id, "google-merchant", { at: new Date(), status: result.status });
  return result;
}

export async function syncEnabledMerchantStores(originFor: (domain: string) => string) {
  const stores = await db().store.findMany({ select: { id: true, domain: true } });
  const results: { storeId: string; ok: boolean; pushedCount: number; reason?: string }[] = [];
  for (const store of stores) {
    const saved = await readModuleConfig(store.id, "google-merchant");
    if (!saved?.enabled) continue;
    const result = await runStoreMerchantSync(store.id, originFor(store.domain));
    results.push({ storeId: store.id, ok: result.ok, pushedCount: result.pushedCount, reason: result.reason });
  }
  return { stores: results.length, results };
}
