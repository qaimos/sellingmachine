import { headers } from "next/headers";
import { agentHeaders, toPublicProduct } from "@/lib/catalog/public";
import { requestOrigin } from "@/lib/host";
import { getCurrentStore, visibleProduct } from "@/lib/store/current";

export const dynamic = "force-dynamic";

export function OPTIONS() {
  return agentHeaders(new Response(null, { status: 204 }));
}

export async function GET(_request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const store = await getCurrentStore();
  if (!store) return agentHeaders(Response.json({ error: "Store not found" }, { status: 404 }));
  const product = await visibleProduct(store.id, slug);
  if (!product) return agentHeaders(Response.json({ error: "Product not found" }, { status: 404 }));
  return agentHeaders(Response.json(toPublicProduct(store, product, requestOrigin(await headers()))));
}
