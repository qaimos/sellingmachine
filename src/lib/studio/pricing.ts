import { minimumPriceCents, type FloorInput } from "../profit";

export type StoreFloorRules = Omit<FloorInput, "supplierLandedCostCents">;

/** Lowest price that clears the store's profit floor for this landed cost. */
export function floorPriceCents(landedCostCents: number, rules: StoreFloorRules): number {
  return minimumPriceCents({ ...rules, supplierLandedCostCents: Math.max(0, Math.round(landedCostCents)) });
}

/**
 * Suggested retail price: the profit floor plus a 30% margin, rounded up to a .99 ending.
 * Never below the floor.
 */
export function suggestedRetailCents(floorCents: number): number {
  const target = Math.ceil(floorCents * 1.3);
  let price = Math.ceil((target + 1) / 100) * 100 - 1;
  if (price < target) price += 100;
  while (price < floorCents) price += 100;
  return price;
}

export type ClampedPrice = { priceCents: number; floorCents: number; suggestedCents: number; clamped: boolean };

/**
 * Resolves the retail price for one variant. With no requested price the suggestion is used.
 * A requested price below the floor is raised to the floor.
 */
export function clampToFloor(requestedCents: number | null | undefined, landedCostCents: number, rules: StoreFloorRules): ClampedPrice {
  const floorCents = floorPriceCents(landedCostCents, rules);
  const suggestedCents = suggestedRetailCents(floorCents);
  if (requestedCents == null || !Number.isFinite(requestedCents)) {
    return { priceCents: suggestedCents, floorCents, suggestedCents, clamped: false };
  }
  const requested = Math.round(requestedCents);
  if (requested < floorCents) return { priceCents: floorCents, floorCents, suggestedCents, clamped: true };
  return { priceCents: requested, floorCents, suggestedCents, clamped: false };
}

export function floorRulesForStore(store: {
  paymentFeeBps: number;
  paymentFixedFeeCents: number;
  minProfitCents: number;
  shippingFlatCents: number;
  freeShippingThresholdCents: number | null;
}): StoreFloorRules {
  return {
    paymentFeeBps: store.paymentFeeBps,
    paymentFixedFeeCents: store.paymentFixedFeeCents,
    minProfitCents: store.minProfitCents,
    shippingFlatCents: store.shippingFlatCents,
    freeShippingThresholdCents: store.freeShippingThresholdCents,
  };
}
