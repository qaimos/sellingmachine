import { headers } from "next/headers";
import { feedVariants } from "@/lib/catalog/public";
import { buildGoogleFeedTsv } from "@/lib/feed/google";
import { requestOrigin } from "@/lib/host";
import { getCurrentStore, shipTo } from "@/lib/store/current";

export const dynamic = "force-dynamic";

export async function GET() {
  const store = await getCurrentStore();
  if (!store) return new Response("Store not found", { status: 404 });
  const tsv = buildGoogleFeedTsv(
    {
      name: store.name,
      currency: store.currency,
      shipTo: shipTo(store),
      shippingFlatCents: store.shippingFlatCents,
      freeShippingThresholdCents: store.freeShippingThresholdCents,
    },
    await feedVariants(store),
    requestOrigin(await headers()),
    store.autoHideOutOfStock,
  );
  return new Response(tsv, { headers: { "content-type": "text/tab-separated-values; charset=utf-8" } });
}
