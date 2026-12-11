/**
 * Profit for one sale.
 *
 * (price + customer shipping) * (1 - payment fee %) - fixed fee - supplier landed cost
 *
 * Basis points keep this in integer cents. 290 bps is 2.90%.
 */
export type ProfitInput = {
  priceCents: number;
  customerShippingCents: number;
  paymentFeeBps: number;
  paymentFixedFeeCents: number;
  supplierLandedCostCents: number;
};

export function profitCents(input: ProfitInput): number {
  const gross = input.priceCents + input.customerShippingCents;
  const retained = Math.round((gross * (10_000 - input.paymentFeeBps)) / 10_000);
  return retained - input.paymentFixedFeeCents - input.supplierLandedCostCents;
}

/** Smallest merchandise gross that still clears `neededNet` after the percentage fee. */
export function minimumGrossCents(neededNet: number, paymentFeeBps: number): number {
  const rate = 10_000 - paymentFeeBps;
  if (rate <= 0) {
    throw new Error("Payment fee must be under 100%.");
  }
  let gross = Math.ceil((neededNet * 10_000) / rate);
  while (Math.round((gross * rate) / 10_000) < neededNet) gross += 1;
  return gross;
}

export function customerShippingCents(
  subtotalCents: number,
  flatCents: number,
  freeShippingThresholdCents: number | null,
): number {
  if (freeShippingThresholdCents != null && subtotalCents >= freeShippingThresholdCents) return 0;
  return Math.max(0, flatCents);
}

export type FloorInput = {
  supplierLandedCostCents: number;
  paymentFeeBps: number;
  paymentFixedFeeCents: number;
  minProfitCents: number;
  shippingFlatCents: number;
  freeShippingThresholdCents: number | null;
};

/**
 * Lowest product price that still clears the minimum profit after Stripe's fee
 * and the shipping the customer would actually pay at that price.
 */
export function minimumPriceCents(input: FloorInput): number {
  const needed =
    input.minProfitCents + input.paymentFixedFeeCents + input.supplierLandedCostCents;
  const gross = minimumGrossCents(Math.max(0, needed), input.paymentFeeBps);
  const priceIfShippingCharged = gross - input.shippingFlatCents;
  let price =
    input.freeShippingThresholdCents == null ||
    priceIfShippingCharged < input.freeShippingThresholdCents
      ? priceIfShippingCharged
      : gross;
  if (price < 0) price = 0;
  let guard = 0;
  while (!priceMeetsFloor(price, input) && guard < 20_000) {
    price += 1;
    guard += 1;
  }
  return price;
}

export function priceMeetsFloor(priceCents: number, input: FloorInput): boolean {
  const shipping = customerShippingCents(
    priceCents,
    input.shippingFlatCents,
    input.freeShippingThresholdCents,
  );
  return (
    profitCents({
      priceCents,
      customerShippingCents: shipping,
      paymentFeeBps: input.paymentFeeBps,
      paymentFixedFeeCents: input.paymentFixedFeeCents,
      supplierLandedCostCents: input.supplierLandedCostCents,
    }) >= input.minProfitCents
  );
}

export function orderProfitCents(input: {
  subtotalCents: number;
  shippingCents: number;
  paymentFeeBps: number;
  paymentFixedFeeCents: number;
  supplierLandedCostCents: number;
}): number {
  return profitCents({
    priceCents: input.subtotalCents,
    customerShippingCents: input.shippingCents,
    paymentFeeBps: input.paymentFeeBps,
    paymentFixedFeeCents: input.paymentFixedFeeCents,
    supplierLandedCostCents: input.supplierLandedCostCents,
  });
}
