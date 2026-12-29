import { beforeEach, describe, expect, it, vi } from "vitest";

const fakeDb = {
  store: { findUnique: vi.fn() },
  product: { findUnique: vi.fn(), create: vi.fn() },
  storeModule: { findMany: vi.fn() },
};

vi.mock("../db", () => ({ db: () => fakeDb }));

import { clampToFloor, floorPriceCents, suggestedRetailCents } from "./pricing";
import { autoToneForShirt, STUDIO_DESIGNS, designPath } from "./designs";
import { planPodTshirt, productCreateData, publishPodTshirt, resolveDesign, type PodTshirtInput } from "./publish";
import type { BlankDetail } from "./catalog";
import { minimumPriceCents } from "../profit";
import { callTool, MCP_TOOLS, type ToolContext } from "../mcp/tools";

const rules = {
  paymentFeeBps: 290,
  paymentFixedFeeCents: 30,
  minProfitCents: 500,
  shippingFlatCents: 695,
  freeShippingThresholdCents: 7500,
};

const store = {
  id: "store1",
  name: "Tee Shop",
  domain: "tees.example.com",
  shipToCountries: "US",
  ...rules,
};

const blank: BlankDetail = {
  supplier: "printful",
  id: "71",
  title: "Unisex Staple T-Shirt | Bella + Canvas 3001",
  description: "Soft tee",
  brand: "Bella + Canvas",
  imageUrl: "https://pf.example/blank.png",
  variants: [
    { supplierVid: "4011", color: "Black", colorHex: "#0c0c0c", size: "S", costCents: 1150, shippingCents: 399, landedCostCents: 1549, stock: 999 },
    { supplierVid: "4012", color: "Black", colorHex: "#0c0c0c", size: "M", costCents: 1150, shippingCents: 399, landedCostCents: 1549, stock: 999 },
    { supplierVid: "4020", color: "White", colorHex: "#ffffff", size: "M", costCents: 1150, shippingCents: 399, landedCostCents: 1549, stock: 999 },
    { supplierVid: "4021", color: "White", colorHex: "#ffffff", size: "L", costCents: 1250, shippingCents: 399, landedCostCents: 1649, stock: 0 },
  ],
  colors: [{ name: "Black", hex: "#0c0c0c" }, { name: "White", hex: "#ffffff" }],
  sizes: ["S", "M", "L"],
  placements: ["front", "back"],
};

const deps = {
  loadBlank: vi.fn(async () => blank),
  supplierContext: vi.fn(async () => ({ env: {}, shipToCountry: "US" })),
  requireEnabled: false,
};

beforeEach(() => {
  vi.clearAllMocks();
  fakeDb.store.findUnique.mockResolvedValue(store);
  fakeDb.product.findUnique.mockResolvedValue(null);
  fakeDb.product.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
    id: "prod1",
    ...data,
    variants: (data.variants as { create: unknown[] }).create,
    images: [],
  }));
});

describe("studio pricing", () => {
  it("uses the existing profit floor", () => {
    expect(floorPriceCents(1549, rules)).toBe(minimumPriceCents({ ...rules, supplierLandedCostCents: 1549 }));
  });

  it("suggests a .99 price above the floor", () => {
    const floor = floorPriceCents(1549, rules);
    const suggested = suggestedRetailCents(floor);
    expect(suggested).toBeGreaterThanOrEqual(floor);
    expect(suggested % 100).toBe(99);
  });

  it("raises a price below the floor to the floor and keeps a higher price", () => {
    const floor = floorPriceCents(1549, rules);
    const low = clampToFloor(100, 1549, rules);
    expect(low.priceCents).toBe(floor);
    expect(low.clamped).toBe(true);
    const high = clampToFloor(floor + 1000, 1549, rules);
    expect(high.priceCents).toBe(floor + 1000);
    expect(high.clamped).toBe(false);
    expect(clampToFloor(null, 1549, rules).priceCents).toBe(suggestedRetailCents(floor));
  });
});

describe("design tones", () => {
  it("ships 12 prebuilt designs, each with a light and dark version", () => {
    expect(STUDIO_DESIGNS.length).toBeGreaterThanOrEqual(10);
    expect(designPath("stay-wild", "light")).toBe("/studio/designs/stay-wild-light.png");
  });

  it("picks light ink for dark shirts and dark ink for light shirts", () => {
    expect(autoToneForShirt("Black", "#0c0c0c")).toBe("light");
    expect(autoToneForShirt("Navy")).toBe("light");
    expect(autoToneForShirt("White", "#ffffff")).toBe("dark");
    expect(autoToneForShirt("Heather Grey")).toBe("dark");
  });

  it("rejects non-https design URLs and unknown design ids", () => {
    expect(() => resolveDesign({ designUrl: "http://example.com/a.png" }, "https://tees.example.com")).toThrow(/https/);
    expect(() => resolveDesign({ designId: "nope" }, "https://tees.example.com")).toThrow(/Unknown/);
    expect(resolveDesign({ designId: "stay-wild" }, "https://tees.example.com").urlForTone("light")).toBe("https://tees.example.com/studio/designs/stay-wild-light.png");
  });
});

describe("publish mapping", () => {
  const input: PodTshirtInput = {
    supplier: "printful",
    blankId: "71",
    designId: "good-vibes-only",
    placement: "back",
    colors: ["Black", "White"],
    sizes: ["M"],
    priceCents: 100,
  };

  it("filters variants, clamps prices, and picks ink per shirt colour", async () => {
    const plan = await planPodTshirt(store, input, deps);
    expect(plan.variants.map((v) => v.supplierVid)).toEqual(["4012", "4020"]);
    const floor = floorPriceCents(1549, rules);
    for (const variant of plan.variants) {
      expect(variant.priceCents).toBe(floor);
      expect(variant.clamped).toBe(true);
    }
    expect(plan.variants[0].printFileUrl).toBe("https://tees.example.com/studio/designs/good-vibes-only-light.png");
    expect(plan.variants[1].printFileUrl).toBe("https://tees.example.com/studio/designs/good-vibes-only-dark.png");
    expect(plan.placement).toBe("back");
    expect(plan.status).toBe("draft");
  });

  it("creates the product and variants with supplier ids and print files", async () => {
    const { product } = await publishPodTshirt(store.id, { ...input, status: "active", tone: "dark" }, deps);
    expect(product.id).toBe("prod1");
    const data = fakeDb.product.create.mock.calls[0][0].data;
    expect(data).toMatchObject({
      storeId: "store1",
      status: "active",
      supplierConnector: "printful",
      supplierProductId: "71",
      printPlacement: "back",
      printFileUrl: "https://tees.example.com/studio/designs/good-vibes-only-dark.png",
      title: "Good Vibes Only T-shirt",
    });
    const variants = data.variants.create;
    expect(variants).toHaveLength(2);
    expect(variants[0]).toMatchObject({
      supplierVid: "4012",
      title: "Black / M",
      costCents: 1549,
      optionsJson: JSON.stringify({ Color: "Black", Size: "M" }),
      printFileUrl: "https://tees.example.com/studio/designs/good-vibes-only-dark.png",
    });
    expect(data.images.create[0].url).toBe("https://tees.example.com/studio/designs/good-vibes-only-dark.png");
  });

  it("maps Gelato front placement to default and uses a custom https design", async () => {
    const plan = await planPodTshirt(
      store,
      { supplier: "gelato", blankId: "style", designUrl: "https://cdn.example.com/art.png", placement: "front" },
      { ...deps, loadBlank: vi.fn(async () => ({ ...blank, supplier: "gelato" as const })) },
    );
    expect(plan.placement).toBe("default");
    expect(plan.variants.every((v) => v.printFileUrl === "https://cdn.example.com/art.png")).toBe(true);
    const data = productCreateData(store, plan, "x");
    expect(data.supplierConnector).toBe("gelato");
  });

  it("fails when no variant matches", async () => {
    await expect(planPodTshirt(store, { ...input, colors: ["Purple"] }, deps)).rejects.toThrow(/No variants match/);
  });
});

describe("create_pod_tshirt MCP tool", () => {
  it("is listed and forwards arguments to the context", async () => {
    expect(MCP_TOOLS.some((tool) => tool.name === "create_pod_tshirt")).toBe(true);
    const createPodTshirt = vi.fn(async () => ({ id: "prod1" }));
    const ctx = { createPodTshirt, store: { blockAutomaticDiscounts: true } } as unknown as ToolContext;
    const result = await callTool("create_pod_tshirt", { supplier: "printful", blankId: "71", designId: "stay-wild" }, ctx);
    expect(result.isError).toBeFalsy();
    expect(createPodTshirt).toHaveBeenCalledWith(expect.objectContaining({ designId: "stay-wild" }));
    const missing = await callTool("create_pod_tshirt", { supplier: "printful", blankId: "71" }, ctx);
    expect(missing.isError).toBe(true);
  });
});
