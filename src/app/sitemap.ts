import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import { requestOrigin } from "@/lib/host";
import { db } from "@/lib/db";
import { getCurrentStore, visibleProducts } from "@/lib/store/current";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const store = await getCurrentStore();
  if (!store) return [];
  const origin = requestOrigin(await headers());
  const products = await visibleProducts(store.id);
  const collections = await db().collection.findMany({ where: { storeId: store.id } });
  return [
    { url: origin, changeFrequency: "daily", priority: 1 },
    ...collections.map((collection) => ({ url: `${origin}/collections/${collection.slug}`, changeFrequency: "weekly" as const, priority: 0.7 })),
    ...products.map((product) => ({ url: `${origin}/products/${product.slug}`, changeFrequency: "weekly" as const, priority: 0.8 })),
    ...["shipping", "returns", "privacy", "terms"].map((slug) => ({ url: `${origin}/policies/${slug}`, priority: 0.3 })),
  ];
}
