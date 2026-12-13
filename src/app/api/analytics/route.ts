import { countryFromHeaders } from "@/lib/analytics/country";
import { db } from "@/lib/db";
import { getCurrentStore } from "@/lib/store/current";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const store = await getCurrentStore();
  if (!store) return new Response(null, { status: 204 });
  const body = (await request.json().catch(() => null)) as {
    type?: string;
    path?: string;
    productId?: string | null;
    referrer?: string | null;
    utmSource?: string | null;
    utmMedium?: string | null;
    utmCampaign?: string | null;
  } | null;
  if (!body || body.type !== "page_view" || typeof body.path !== "string") return new Response(null, { status: 204 });
  const path = body.path.slice(0, 300);
  const productId = body.productId && body.productId.length < 80 ? body.productId : null;
  await db().analyticsEvent.create({
    data: {
      storeId: store.id,
      type: "page_view",
      path,
      productId,
      referrer: clip(body.referrer),
      utmSource: clip(body.utmSource),
      utmMedium: clip(body.utmMedium),
      utmCampaign: clip(body.utmCampaign),
      country: countryFromHeaders(request.headers),
    },
  });
  if (productId) {
    const product = await db().product.findFirst({ where: { id: productId, storeId: store.id } });
    if (product) {
      await db().productMetric.upsert({
        where: { productId },
        update: { views: { increment: 1 } },
        create: { productId, views: 1 },
      });
    }
  }
  return new Response(null, { status: 204 });
}

function clip(value: string | null | undefined): string | null {
  if (!value) return null;
  return value.slice(0, 300);
}
