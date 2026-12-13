import { headers } from "next/headers";
import { countryFromHeaders } from "@/lib/analytics/country";
import { agentHeaders } from "@/lib/catalog/public";
import { requestOrigin } from "@/lib/host";
import { startCheckout } from "@/lib/orders/checkout";
import { getCurrentStore } from "@/lib/store/current";

export const dynamic = "force-dynamic";

export function OPTIONS() {
  return agentHeaders(new Response(null, { status: 204 }));
}

export async function POST(request: Request) {
  const store = await getCurrentStore();
  if (!store) return agentHeaders(Response.json({ error: "Store not found" }, { status: 404 }));
  const body = (await request.json().catch(() => null)) as { email?: string; items?: { variantId?: string; sku?: string; quantity?: number }[] } | null;
  if (!body?.items?.length) return agentHeaders(Response.json({ error: "Send items." }, { status: 400 }));
  const items = [];
  for (const item of body.items) {
    let variantId = item.variantId;
    if (!variantId && item.sku) {
      const variant = await (await import("@/lib/db")).db().variant.findFirst({ where: { sku: item.sku, product: { storeId: store.id } } });
      variantId = variant?.id;
    }
    if (!variantId) return agentHeaders(Response.json({ error: "Each item needs a variantId or sku." }, { status: 400 }));
    items.push({ variantId, quantity: item.quantity || 1 });
  }
  const headerList = await headers();
  const result = await startCheckout({
    storeId: store.id,
    email: body.email,
    items,
    origin: requestOrigin(headerList),
    country: countryFromHeaders(headerList),
  });
  if ("error" in result) return agentHeaders(Response.json({ error: result.error }, { status: result.error.includes("Stripe") ? 503 : 400 }));
  return agentHeaders(Response.json({ url: result.url, orderId: result.orderId }));
}
