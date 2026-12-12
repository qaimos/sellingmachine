import { headers } from "next/headers";
import { feedVariants } from "../../catalog/public";
import { requestOrigin } from "../../host";
import { shipTo, getCurrentStore } from "../../store/current";
import { getModuleSnapshot } from "../state";
import { buildMetaCatalogCsv, buildPinterestFeedXml, buildTikTokCatalogCsv } from "./build";
import { socialFeedDecision, socialFeedsConfigSchema, type SocialChannel } from "./config";

export async function serveSocialFeed(channel: SocialChannel): Promise<Response> {
  const store = await getCurrentStore();
  if (!store) return new Response("Store not found", { status: 404 });
  const snapshot = await getModuleSnapshot(store.id, "social-feeds");
  const config = socialFeedsConfigSchema.parse(snapshot?.config ?? {});
  const decision = socialFeedDecision(Boolean(snapshot?.enabled), config[channel]);
  if (decision === "module_off") return new Response("Social feeds are off for this store.", { status: 404 });
  if (decision === "channel_off") return new Response("This catalog feed is off.", { status: 404 });
  const origin = requestOrigin(await headers());
  const feedStore = {
    name: store.name,
    currency: store.currency,
    shipTo: shipTo(store),
    shippingFlatCents: store.shippingFlatCents,
    freeShippingThresholdCents: store.freeShippingThresholdCents,
  };
  const items = await feedVariants(store);
  if (channel === "pinterest") {
    return xml(buildPinterestFeedXml(feedStore, items, origin, store.autoHideOutOfStock));
  }
  const csv = channel === "meta"
    ? buildMetaCatalogCsv(feedStore, items, origin, store.autoHideOutOfStock)
    : buildTikTokCatalogCsv(feedStore, items, origin, store.autoHideOutOfStock);
  return new Response(csv, {
    headers: { "content-type": "text/csv; charset=utf-8", "cache-control": "public, max-age=300" },
  });
}

function xml(body: string): Response {
  return new Response(body, { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=300" } });
}
