import { describe, expect, it } from "vitest";
import {
  customerShippingCents,
  minimumPriceCents,
  orderProfitCents,
  profitCents,
} from "./profit";

const fees = {
  paymentFeeBps: 290,
  paymentFixedFeeCents: 30,
};

describe("profitCents", () => {
  it("applies the documented formula in integer cents", () => {
    // gross 3895, 2.90% is 112.955 cents, retained rounds to 3782
    expect(
      profitCents({
        priceCents: 3200,
        customerShippingCents: 695,
        ...fees,
        supplierLandedCostCents: 1100,
      }),
    ).toBe(2652);
  });

  it("uses order merchandise as price and customer shipping once", () => {
    expect(
      orderProfitCents({
        subtotalCents: 3200,
        shippingCents: 0,
        ...fees,
        supplierLandedCostCents: 1100,
      }),
    ).toBe(profitCents({ priceCents: 3200, customerShippingCents: 0, ...fees, supplierLandedCostCents: 1100 }));
  });
});

describe("customerShippingCents", () => {
  it("drops the flat rate once the threshold is met", () => {
    expect(customerShippingCents(7499, 695, 7500)).toBe(695);
    expect(customerShippingCents(7500, 695, 7500)).toBe(0);
    expect(customerShippingCents(100, 695, null)).toBe(695);
  });
});

describe("minimumPriceCents", () => {
  const floorInput = {
    supplierLandedCostCents: 1100,
    ...fees,
    minProfitCents: 500,
    shippingFlatCents: 695,
    freeShippingThresholdCents: 7500,
  };

  it("clears the minimum profit at the floor and not a cent below", () => {
    const price = minimumPriceCents(floorInput);
    const shipping = customerShippingCents(price, 695, 7500);
    expect(
      profitCents({
        priceCents: price,
        customerShippingCents: shipping,
        ...fees,
        supplierLandedCostCents: 1100,
      }),
    ).toBeGreaterThanOrEqual(500);
    const below = customerShippingCents(price - 1, 695, 7500);
    expect(
      profitCents({
        priceCents: price - 1,
        customerShippingCents: below,
        ...fees,
        supplierLandedCostCents: 1100,
      }),
    ).toBeLessThan(500);
  });

  it("raises the floor when free shipping means the customer pays no shipping", () => {
    const withFreeShipping = minimumPriceCents({ ...floorInput, freeShippingThresholdCents: 500 });
    const withFlat = minimumPriceCents(floorInput);
    expect(withFreeShipping).toBeGreaterThan(withFlat);
  });
});
