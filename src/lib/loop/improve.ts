import { customerShippingCents, minimumPriceCents, profitCents } from "../profit";

export type LoopVariant = { id: string; priceCents: number; costCents: number; stock: number };

export type LoopProduct = {
  id: string;
  title: string;
  status: string;
  variants: LoopVariant[];
  views: number;
  sales: number;
  hasPendingCopy: boolean;
};

export type LoopCandidate = {
  id: string;
  title: string;
  connector: string;
  externalId: string;
  costCents: number;
  shippingCents: number;
  suggestedPriceCents: number;
};

export type LoopStore = {
  paymentFeeBps: number;
  paymentFixedFeeCents: number;
  minProfitCents: number;
  shippingFlatCents: number;
  freeShippingThresholdCents: number | null;
  retireAfterViews: number;
  neverPriceBelowCost: boolean;
  autoHideOutOfStock: boolean;
};

export type PlannedAction = {
  type: "supplier_candidate" | "copy_ab" | "retire" | "out_of_stock" | "price_change";
  productId?: string;
  dedupeKey: string;
  title: string;
  reason: string;
  payload: Record<string, unknown>;
  autoHide?: boolean;
};

export function planImprovements(
  store: LoopStore,
  products: LoopProduct[],
  candidates: LoopCandidate[],
): PlannedAction[] {
  const actions: PlannedAction[] = [];
  for (const product of products) {
    if (product.status === "retired") continue;
    const stocks = product.variants.map((variant) => variant.stock);
    if (product.status === "active" && stocks.length > 0 && stocks.every((stock) => stock <= 0)) {
      actions.push({
        type: "out_of_stock",
        productId: product.id,
        dedupeKey: `out_of_stock:${product.id}`,
        title: `Out of stock: ${product.title}`,
        reason: "Every variant has zero stock. The storefront and product feed hide it while the guardrail is on.",
        payload: { productId: product.id },
        autoHide: store.autoHideOutOfStock,
      });
    }
    if (store.neverPriceBelowCost && product.status === "active") {
      for (const variant of product.variants) {
        const floor = floorFor(store, variant.costCents);
        if (variant.priceCents < floor) {
          actions.push({
            type: "price_change",
            productId: product.id,
            dedupeKey: `price_floor:${variant.id}`,
            title: `Price below floor: ${product.title}`,
            reason: "The live price is under cost plus the minimum profit. It stays hidden until a higher price is approved.",
            payload: { variantId: variant.id, proposedPriceCents: floor, currentPriceCents: variant.priceCents },
            autoHide: true,
          });
        }
      }
    }
    if (product.status === "active" && product.sales === 0 && product.views >= store.retireAfterViews) {
      actions.push({
        type: "retire",
        productId: product.id,
        dedupeKey: `retire:${product.id}`,
        title: `Retire ${product.title}?`,
        reason: `${product.views} views and no sales. Nothing is unpublished until you approve.`,
        payload: { productId: product.id },
      });
    }
    if (product.status === "active" && product.sales > 0 && product.views >= 40 && !product.hasPendingCopy) {
      actions.push({
        type: "copy_ab",
        productId: product.id,
        dedupeKey: `copy_ab:${product.id}`,
        title: `Try another description for ${product.title}`,
        reason: "This product has sales. A factual alternate title and description can be generated and held for approval.",
        payload: { productId: product.id },
      });
    }
  }
  for (const candidate of candidates) {
    const landed = candidate.costCents + candidate.shippingCents;
    const shipping = customerShippingCents(
      candidate.suggestedPriceCents,
      store.shippingFlatCents,
      store.freeShippingThresholdCents,
    );
    const profit = profitCents({
      priceCents: candidate.suggestedPriceCents,
      customerShippingCents: shipping,
      paymentFeeBps: store.paymentFeeBps,
      paymentFixedFeeCents: store.paymentFixedFeeCents,
      supplierLandedCostCents: landed,
    });
    if (profit < store.minProfitCents) continue;
    actions.push({
      type: "supplier_candidate",
      dedupeKey: `supplier:${candidate.connector}:${candidate.externalId}`,
      title: `Supplier candidate: ${candidate.title}`,
      reason: `Estimated profit is ${(profit / 100).toFixed(2)} ${"USD"} at the suggested price, above the minimum.`,
      payload: {
        candidateId: candidate.id,
        connector: candidate.connector,
        externalId: candidate.externalId,
        suggestedPriceCents: candidate.suggestedPriceCents,
        landedCostCents: landed,
      },
    });
  }
  return actions.filter((action) => action.type !== ("discount" as PlannedAction["type"]));
}

export function withoutExisting(actions: PlannedAction[], existingKeys: string[]): PlannedAction[] {
  const have = new Set(existingKeys);
  return actions.filter((action) => !have.has(action.dedupeKey));
}

function floorFor(store: LoopStore, costCents: number): number {
  return minimumPriceCents({
    supplierLandedCostCents: costCents,
    paymentFeeBps: store.paymentFeeBps,
    paymentFixedFeeCents: store.paymentFixedFeeCents,
    minProfitCents: store.minProfitCents,
    shippingFlatCents: store.shippingFlatCents,
    freeShippingThresholdCents: store.freeShippingThresholdCents,
  });
}

export const demoLoopStore: LoopStore = {
  paymentFeeBps: 290,
  paymentFixedFeeCents: 30,
  minProfitCents: 500,
  shippingFlatCents: 695,
  freeShippingThresholdCents: 7500,
  retireAfterViews: 200,
  neverPriceBelowCost: true,
  autoHideOutOfStock: true,
};
