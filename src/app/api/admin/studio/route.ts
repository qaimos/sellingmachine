import { NextResponse } from "next/server";
import { adminAuthed } from "@/lib/auth";
import { db } from "@/lib/db";
import { shipTo } from "@/lib/store/current";
import { supplierEnvForStore } from "@/lib/suppliers/context";
import { isPodSupplier, listBlanks, loadBlank, podSupplierStatuses, type BlankDetail } from "@/lib/studio/catalog";
import { generateSupplierMockup } from "@/lib/studio/mockups";
import { clampToFloor, floorRulesForStore, suggestedRetailCents, floorPriceCents } from "@/lib/studio/pricing";
import { planPodTshirt, publishPodTshirt, StudioError, type PodTshirtInput } from "@/lib/studio/publish";

export const dynamic = "force-dynamic";

function fail(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

async function storeFor(storeId: string | null) {
  if (storeId) return db().store.findUnique({ where: { id: storeId } });
  return db().store.findFirst();
}

async function contextFor(store: { id: string; shipToCountries: string }, supplier: string) {
  return { env: await supplierEnvForStore(store.id, supplier), shipToCountry: shipTo(store)[0] || "US" };
}

function priceBlank(store: Parameters<typeof floorRulesForStore>[0], blank: BlankDetail) {
  const rules = floorRulesForStore(store);
  return {
    ...blank,
    variants: blank.variants.map((variant) => {
      const floorCents = floorPriceCents(variant.landedCostCents, rules);
      return { ...variant, floorCents, suggestedCents: suggestedRetailCents(floorCents) };
    }),
  };
}

export async function GET(request: Request) {
  if (!(await adminAuthed())) return fail("Not signed in.", 401);
  const url = new URL(request.url);
  const action = url.searchParams.get("action") || "suppliers";
  const store = await storeFor(url.searchParams.get("storeId"));
  if (!store) return fail("Store not found.", 404);
  try {
    if (action === "suppliers") {
      return NextResponse.json({ suppliers: await podSupplierStatuses(store.id) });
    }
    const supplier = url.searchParams.get("supplier");
    if (!isPodSupplier(supplier)) return fail("supplier must be printful, printify or gelato.");
    const ctx = await contextFor(store, supplier);
    if (action === "blanks") {
      return NextResponse.json({ blanks: await listBlanks(supplier, url.searchParams.get("q") || "", ctx) });
    }
    if (action === "blank") {
      const blankId = url.searchParams.get("blankId") || "";
      if (!blankId) return fail("blankId is required.");
      return NextResponse.json({ blank: priceBlank(store, await loadBlank(supplier, blankId, ctx)) });
    }
    return fail("Unknown action.");
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Supplier request failed.", 502);
  }
}

export async function POST(request: Request) {
  if (!(await adminAuthed())) return fail("Not signed in.", 401);
  const body = (await request.json().catch(() => ({}))) as PodTshirtInput & {
    action?: string;
    storeId?: string;
    variantIds?: string[];
    designUrl?: string;
  };
  const store = await storeFor(body.storeId ?? null);
  if (!store) return fail("Store not found.", 404);
  const origin = new URL(request.url).origin;
  const forwardedProto = request.headers.get("x-forwarded-proto");
  const forwardedHost = request.headers.get("x-forwarded-host") || request.headers.get("host");
  const requestOrigin = forwardedHost ? `${forwardedProto || "https"}://${forwardedHost}` : origin;
  try {
    if (body.action === "preview") {
      const plan = await planPodTshirt(store, { ...body, origin: body.origin || requestOrigin });
      return NextResponse.json({
        title: plan.title,
        placement: plan.placement,
        warnings: plan.warnings,
        variants: plan.variants.map((v) => ({
          supplierVid: v.supplierVid,
          color: v.color,
          size: v.size,
          tone: v.tone,
          printFileUrl: v.printFileUrl,
          costCents: v.costCents,
          shippingCents: v.shippingCents,
          landedCostCents: v.landedCostCents,
          floorCents: v.floorCents,
          suggestedCents: v.suggestedCents,
          priceCents: v.priceCents,
          clamped: v.clamped,
        })),
      });
    }
    if (body.action === "mockup") {
      if (!isPodSupplier(body.supplier)) return fail("supplier must be printful, printify or gelato.");
      const placement = body.placement === "back" ? "back" : "front";
      const designUrl = String(body.designUrl || "");
      if (!/^https:\/\//i.test(designUrl)) return fail("The mockup needs a public https design URL.");
      const ctx = await contextFor(store, body.supplier);
      const result = await generateSupplierMockup(
        { supplier: body.supplier, blankId: String(body.blankId || ""), designUrl, placement, variantIds: Array.isArray(body.variantIds) ? body.variantIds.map(String) : [] },
        ctx,
      );
      return NextResponse.json(result);
    }
    if (body.action === "publish") {
      const { product, plan } = await publishPodTshirt(store.id, { ...body, origin: body.origin || requestOrigin });
      return NextResponse.json({
        id: product.id,
        slug: product.slug,
        title: product.title,
        status: product.status,
        variants: product.variants.length,
        warnings: plan.warnings,
      });
    }
    if (body.action === "clamp") {
      const rules = floorRulesForStore(store);
      return NextResponse.json(clampToFloor(body.priceCents ?? null, Number((body as { landedCostCents?: number }).landedCostCents ?? 0), rules));
    }
    return fail("Unknown action.");
  } catch (error) {
    const status = error instanceof StudioError ? 400 : 502;
    return fail(error instanceof Error ? error.message : "Request failed.", status);
  }
}
