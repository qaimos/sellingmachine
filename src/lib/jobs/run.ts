import { planImprovements, withoutExisting, type LoopProduct } from "../loop/improve";
import { minimumPriceCents } from "../profit";
import { db } from "../db";
import { supplierEnvForStore } from "../suppliers/context";
import { getConnector } from "../suppliers/registry";
import { emailOrder, pushOrder } from "../orders/commit";
import { shipTo } from "../store/current";

export function assertCron(request: Request): Response | null {
  const secret = process.env.CRON_SECRET;
  if (!secret) return Response.json({ error: "CRON_SECRET is not set." }, { status: 500 });
  const header = request.headers.get("authorization");
  if (header !== `Bearer ${secret}`) return Response.json({ error: "Unauthorized." }, { status: 401 });
  return null;
}

export async function runImprovementLoop(): Promise<{ suggestions: number; hidden: number }> {
  const stores = await db().store.findMany();
  let suggestions = 0;
  let hidden = 0;
  for (const store of stores) {
    const products = await db().product.findMany({
      where: { storeId: store.id },
      include: { variants: true, metric: true, suggestions: { where: { status: "pending", type: "copy_ab" } } },
    });
    const candidates = await db().supplierCandidate.findMany({ where: { storeId: store.id, status: "new" } });
    const loopProducts: LoopProduct[] = products.map((product) => ({
      id: product.id,
      title: product.title,
      status: product.status,
      variants: product.variants.map((variant) => ({ id: variant.id, priceCents: variant.priceCents, costCents: variant.costCents, stock: variant.stock })),
      views: product.metric?.views ?? 0,
      sales: product.metric?.sales ?? 0,
      hasPendingCopy: product.suggestions.length > 0,
    }));
    const planned = planImprovements(
      {
        paymentFeeBps: store.paymentFeeBps,
        paymentFixedFeeCents: store.paymentFixedFeeCents,
        minProfitCents: store.minProfitCents,
        shippingFlatCents: store.shippingFlatCents,
        freeShippingThresholdCents: store.freeShippingThresholdCents,
        retireAfterViews: store.retireAfterViews,
        neverPriceBelowCost: store.neverPriceBelowCost,
        autoHideOutOfStock: store.autoHideOutOfStock,
      },
      loopProducts,
      candidates.map((candidate) => ({
        id: candidate.id,
        title: candidate.title,
        connector: candidate.connector,
        externalId: candidate.externalId,
        costCents: candidate.costCents,
        shippingCents: candidate.shippingCents,
        suggestedPriceCents: candidate.suggestedPriceCents,
      })),
    );
    const existing = await db().suggestion.findMany({
      where: { storeId: store.id, status: "pending", dedupeKey: { not: null } },
      select: { dedupeKey: true },
    });
    for (const action of withoutExisting(planned, existing.map((row) => row.dedupeKey || ""))) {
      await db().suggestion.create({
        data: {
          storeId: store.id,
          productId: action.productId,
          type: action.type,
          title: action.title,
          reason: action.reason,
          payloadJson: JSON.stringify(action.payload),
          dedupeKey: action.dedupeKey,
        },
      });
      suggestions += 1;
      if (action.autoHide && action.productId && store.autoHideOutOfStock) {
        await db().product.updateMany({ where: { id: action.productId, status: "active" }, data: { status: "hidden" } });
        hidden += 1;
      }
    }
    if (store.neverPriceBelowCost) {
      for (const product of products) {
        if (product.status !== "active") continue;
        const under = product.variants.some((variant) => variant.priceCents < floor(store, variant.costCents));
        if (under && store.autoHideOutOfStock) {
          await db().product.update({ where: { id: product.id }, data: { status: "hidden" } });
        }
      }
    }
  }
  return { suggestions, hidden };
}

export async function runTrackingSync(origin: string): Promise<{ tracking: number; pushed: number }> {
  const waiting = await db().order.findMany({
    where: { status: "paid", supplierOrderId: { not: null }, trackingNumber: null },
  });
  let tracking = 0;
  for (const order of waiting) {
    if (!order.supplierConnector || !order.supplierOrderId) continue;
    try {
      const env = await supplierEnvForStore(order.storeId, order.supplierConnector);
      const info = await getConnector(order.supplierConnector).pullTracking(order.supplierOrderId, { env });
      if (!info?.trackingNumber) continue;
      await db().order.update({
        where: { id: order.id },
        data: { trackingNumber: info.trackingNumber, trackingUrl: info.trackingUrl, carrier: info.carrier, status: "fulfilled" },
      });
      await emailOrder(order.id, origin, "shipping");
      tracking += 1;
    } catch (error) {
      await db().order.update({
        where: { id: order.id },
        data: { supplierError: error instanceof Error ? error.message.slice(0, 500) : "Tracking sync failed." },
      });
    }
  }
  const unpushed = await db().order.findMany({
    where: { status: "paid", supplierOrderId: null, supplierConnector: { not: null } },
  });
  let pushed = 0;
  for (const order of unpushed) {
    await pushOrder(order.id);
    const fresh = await db().order.findUnique({ where: { id: order.id } });
    if (fresh?.supplierOrderId) pushed += 1;
  }
  return { tracking, pushed };
}

export async function syncStoreStock(storeId: string): Promise<{ updated: number; hidden: number }> {
  const store = await db().store.findUnique({ where: { id: storeId } });
  if (!store) return { updated: 0, hidden: 0 };
  const products = await db().product.findMany({
    where: { storeId, supplierConnector: { not: null } },
    include: { variants: true },
  });
  let updated = 0;
  let hidden = 0;
  const groups = new Map<string, typeof products>();
  for (const product of products) {
    const key = product.supplierConnector || "";
    groups.set(key, [...(groups.get(key) ?? []), product]);
  }
  for (const [connectorId, group] of groups) {
    if (!connectorId) continue;
    const vids = group.flatMap((product) => product.variants.map((variant) => variant.supplierVid).filter((id): id is string => Boolean(id)));
    if (!vids.length) continue;
    const connector = getConnector(connectorId);
    const env = await supplierEnvForStore(storeId, connectorId);
    const ctx = { env, shipToCountry: shipTo(store)[0] || "US" };
    const stocks = await connector.syncStock(vids, ctx);
    const costs = await connector.syncCost(vids, ctx);
    const stockByVid = new Map(stocks.map((row) => [row.externalVariantId, row]));
    const costByVid = new Map(costs.map((row) => [row.externalVariantId, row]));
    for (const product of group) {
      for (const variant of product.variants) {
        if (!variant.supplierVid) continue;
        const stock = stockByVid.get(variant.supplierVid);
        const cost = costByVid.get(variant.supplierVid);
        await db().variant.update({
          where: { id: variant.id },
          data: {
            ...(stock ? { stock: stock.stock } : {}),
            ...(cost ? { costCents: cost.landedCostCents } : {}),
          },
        });
        updated += 1;
      }
      const fresh = await db().variant.findMany({ where: { productId: product.id } });
      if (store.autoHideOutOfStock && fresh.every((variant) => variant.stock <= 0) && product.status === "active") {
        await db().product.update({ where: { id: product.id }, data: { status: "hidden" } });
        hidden += 1;
      }
    }
  }
  return { updated, hidden };
}

function floor(store: { paymentFeeBps: number; paymentFixedFeeCents: number; minProfitCents: number; shippingFlatCents: number; freeShippingThresholdCents: number | null }, cost: number) {
  return minimumPriceCents({
    supplierLandedCostCents: cost,
    paymentFeeBps: store.paymentFeeBps,
    paymentFixedFeeCents: store.paymentFixedFeeCents,
    minProfitCents: store.minProfitCents,
    shippingFlatCents: store.shippingFlatCents,
    freeShippingThresholdCents: store.freeShippingThresholdCents,
  });
}
