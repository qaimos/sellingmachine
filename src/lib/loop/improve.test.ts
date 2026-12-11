import { describe, expect, it } from "vitest";
import { demoLoopStore, planImprovements, withoutExisting, type LoopProduct } from "./improve";

function product(overrides: Partial<LoopProduct> = {}): LoopProduct {
  return {
    id: "p1",
    title: "Dripper",
    status: "active",
    variants: [{ id: "v1", priceCents: 3200, costCents: 1100, stock: 5 }],
    views: 10,
    sales: 0,
    hasPendingCopy: false,
    ...overrides,
  };
}

describe("planImprovements", () => {
  it("proposes stock, retire, copy, and only profitable supplier candidates", () => {
    const actions = planImprovements(
      demoLoopStore,
      [
        product({ id: "oos", title: "Wool balls", variants: [{ id: "v0", priceCents: 1800, costCents: 400, stock: 0 }] }),
        product({ id: "quiet", title: "Quiet lamp", views: 240, sales: 0 }),
        product({ id: "seller", title: "Tote", views: 80, sales: 3 }),
        product({ id: "seller", title: "Tote", views: 80, sales: 3, hasPendingCopy: true }),
      ],
      [
        {
          id: "c1",
          title: "Mug",
          connector: "example",
          externalId: "EX-MUG-01",
          costCents: 480,
          shippingCents: 450,
          suggestedPriceCents: 2800,
        },
        {
          id: "c2",
          title: "Loss leader",
          connector: "example",
          externalId: "EX-LOSS",
          costCents: 4000,
          shippingCents: 800,
          suggestedPriceCents: 4200,
        },
      ],
    );
    expect(actions.map((action) => action.type)).toEqual([
      "out_of_stock",
      "retire",
      "copy_ab",
      "supplier_candidate",
    ]);
    expect(actions.find((action) => action.type === "out_of_stock")?.autoHide).toBe(true);
    expect(actions.some((action) => action.type === ("discount" as never) || JSON.stringify(action).includes("discount"))).toBe(
      false,
    );
    expect(actions.find((action) => action.type === "supplier_candidate")?.payload.externalId).toBe("EX-MUG-01");
  });

  it("flags a below-floor price for approval and hides it, without changing the price itself", () => {
    const [action] = planImprovements(
      demoLoopStore,
      [product({ variants: [{ id: "v1", priceCents: 100, costCents: 1100, stock: 4 }] })],
      [],
    );
    expect(action?.type).toBe("price_change");
    expect(action?.autoHide).toBe(true);
    expect(action?.payload.proposedPriceCents).toBeGreaterThan(100);
    expect(action?.payload).not.toHaveProperty("applied");
  });

  it("skips suggestions that are already pending", () => {
    const planned = planImprovements(demoLoopStore, [product({ id: "quiet", views: 300 })], []);
    expect(withoutExisting(planned, ["retire:quiet"])).toEqual([]);
  });
});
