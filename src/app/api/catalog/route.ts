import { headers } from "next/headers";
import { agentHeaders, toPublicProduct } from "@/lib/catalog/public";
import { requestOrigin } from "@/lib/host";
import { getCurrentStore, visibleProducts } from "@/lib/store/current";

export const dynamic = "force-dynamic";

export function OPTIONS() {
  return agentHeaders(new Response(null, { status: 204 }));
}

export async function GET(request: Request) {
  const store = await getCurrentStore();
  if (!store) return agentHeaders(Response.json({ error: "Store not found" }, { status: 404 }));
  const url = new URL(request.url);
  const q = (url.searchParams.get("q") || "").toLowerCase();
  const collection = url.searchParams.get("collection") || undefined;
  const products = await visibleProducts(store.id, collection);
  const origin = requestOrigin(await headers());
  const matched = products.filter((product) => {
    if (!q) return true;
    return `${product.title} ${product.description} ${product.brand}`.toLowerCase().includes(q);
  });
  return agentHeaders(Response.json({
    store: { name: store.name, currency: store.currency },
    products: matched.map((product) => toPublicProduct(store, product, origin)),
  }));
}
