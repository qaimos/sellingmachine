import { headers } from "next/headers";
import { feedVariants } from "@/lib/catalog/public";
import { buildGoogleFeedXml } from "@/lib/feed/google";
import { requestOrigin } from "@/lib/host";
import { shipTo, getCurrentStore } from "@/lib/store/current";

export const dynamic = "force-dynamic";

export async function GET() {
  const store = await getCurrentStore();
  if (!store) return new Response("Store not found", { status: 404 });
  const origin = requestOrigin(await headers());
  const xml = buildGoogleFeedXml(
    {
      name: store.name,
      currency: store.currency,
      shipTo: shipTo(store),
      shippingFlatCents: store.shippingFlatCents,
      freeShippingThresholdCents: store.freeShippingThresholdCents,
    },
    await feedVariants(store),
    origin,
    store.autoHideOutOfStock,
  );
  return new Response(xml, { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=300" } });
}
