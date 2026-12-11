import { describe, expect, it } from "vitest";
import {
  allocateStock,
  containsDiscountRequest,
  decideDiscount,
  decidePriceChange,
  decideSpendChange,
  shouldHideForStock,
} from "./guardrails";

const base = {
  currentCents: 3200,
  floorCents: 984,
  neverPriceBelowCost: true,
  requireApprovalForPrice: true,
};

describe("decidePriceChange", () => {
  it("rejects a price under cost plus minimum profit", () => {
    expect(
      decidePriceChange({ ...base, nextCents: base.floorCents - 1, scope: "owner" }),
    ).toBe("reject");
  });

  it("queues an admin price change and lets an owner apply one that clears the floor", () => {
    expect(decidePriceChange({ ...base, nextCents: 3600, scope: "admin" })).toBe("queue");
    expect(decidePriceChange({ ...base, nextCents: 3600, scope: "owner" })).toBe("apply");
  });

  it("lets an admin apply a price when the approval guardrail is turned off", () => {
    expect(
      decidePriceChange({
        ...base,
        nextCents: 3600,
        scope: "admin",
        requireApprovalForPrice: false,
      }),
    ).toBe("apply");
  });

  it("allows a below-floor price only when that guardrail is turned off", () => {
    expect(
      decidePriceChange({
        ...base,
        nextCents: 100,
        scope: "owner",
        neverPriceBelowCost: false,
      }),
    ).toBe("apply");
    expect(
      decidePriceChange({
        ...base,
        nextCents: 100,
        scope: "admin",
        neverPriceBelowCost: false,
      }),
    ).toBe("queue");
  });

  it("ignores an unchanged price and rejects a negative price", () => {
    expect(decidePriceChange({ ...base, nextCents: 3200, scope: "owner" })).toBe("unchanged");
    expect(decidePriceChange({ ...base, nextCents: -1, scope: "owner" })).toBe("reject");
  });
});

describe("spend and discounts", () => {
  it("queues ad spend unless the key is an owner or the guardrail is off", () => {
    expect(decideSpendChange({ scope: "admin", requireApprovalForAdSpend: true })).toBe("queue");
    expect(decideSpendChange({ scope: "owner", requireApprovalForAdSpend: true })).toBe("apply");
    expect(decideSpendChange({ scope: "admin", requireApprovalForAdSpend: false })).toBe("apply");
  });

  it("does not create discounts", () => {
    expect(decideDiscount({ blockAutomaticDiscounts: true })).toBe("reject");
    expect(decideDiscount({ blockAutomaticDiscounts: false })).toBe("not_available");
    expect(containsDiscountRequest({ priceCents: 100, discountPercent: 10 })).toBe(true);
    expect(containsDiscountRequest({ priceCents: 100 })).toBe(false);
  });
});

describe("stock guardrails", () => {
  it("hides an active product only when every variant is out of stock", () => {
    expect(shouldHideForStock([0, 0], true, "active")).toBe(true);
    expect(shouldHideForStock([0, 2], true, "active")).toBe(false);
    expect(shouldHideForStock([0], false, "active")).toBe(false);
    expect(shouldHideForStock([0], true, "retired")).toBe(false);
  });

  it("refuses to allocate more stock than is on hand", () => {
    expect(allocateStock(2, 2)).toEqual({ ok: true, next: 0 });
    expect(allocateStock(1, 2)).toEqual({ ok: false });
  });
});
