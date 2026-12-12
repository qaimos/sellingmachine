export type Scope = "admin" | "owner";

export type PriceDecision = "unchanged" | "reject" | "queue" | "apply";

/**
 * Price changes never go live below cost + minimum profit while that guardrail is on.
 * Anyone who is not an owner waits in the approval queue while approval is required.
 */
export function decidePriceChange(input: {
  currentCents: number;
  nextCents: number;
  floorCents: number;
  scope: Scope;
  neverPriceBelowCost: boolean;
  requireApprovalForPrice: boolean;
}): PriceDecision {
  if (!Number.isInteger(input.nextCents) || input.nextCents < 0) return "reject";
  if (input.nextCents === input.currentCents) return "unchanged";
  if (input.neverPriceBelowCost && input.nextCents < input.floorCents) return "reject";
  if (input.requireApprovalForPrice && input.scope !== "owner") return "queue";
  return "apply";
}

/** Ad spend is never charged from this app. The decision only records approval. */
export function decideSpendChange(input: {
  scope: Scope;
  requireApprovalForAdSpend: boolean;
}): "queue" | "apply" {
  if (input.requireApprovalForAdSpend && input.scope !== "owner") return "queue";
  return "apply";
}

/**
 * MCP requests that ask for a discount are rejected while the guardrail is on.
 * Turning the guardrail off still does not create one from this tool.
 * Store owners enable quantity breaks, bundles, and upsells in the conversion module.
 */
export function decideDiscount(input: { blockAutomaticDiscounts: boolean }): "reject" | "not_available" {
  if (input.blockAutomaticDiscounts) return "reject";
  return "not_available";
}

const DISCOUNT_KEY = /discount|coupon|promoCode|promotion/i;

export function containsDiscountRequest(value: unknown): boolean {
  if (Array.isArray(value)) return value.some((entry) => containsDiscountRequest(entry));
  if (!value || typeof value !== "object") return false;
  return Object.entries(value as Record<string, unknown>).some(([key, inner]) => {
    if (DISCOUNT_KEY.test(key)) return true;
    return containsDiscountRequest(inner);
  });
}

export function shouldHideForStock(stocks: number[], autoHideOutOfStock: boolean, status: string): boolean {
  return autoHideOutOfStock && status === "active" && stocks.length > 0 && stocks.every((stock) => stock <= 0);
}

export function allocateStock(stock: number, quantity: number): { ok: true; next: number } | { ok: false } {
  if (!Number.isInteger(quantity) || quantity < 1) return { ok: false };
  if (stock < quantity) return { ok: false };
  return { ok: true, next: stock - quantity };
}
