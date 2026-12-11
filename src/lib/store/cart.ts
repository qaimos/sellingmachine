export type Cart = { items: { variantId: string; quantity: number }[] };

export function parseCart(raw: string | undefined): Cart {
  if (!raw) return { items: [] };
  try {
    const json = JSON.parse(raw) as { items?: { variantId?: string; quantity?: number }[] };
    if (!Array.isArray(json.items)) return { items: [] };
    return {
      items: json.items
        .filter((item) => typeof item.variantId === "string" && Number.isInteger(item.quantity))
        .map((item) => ({ variantId: item.variantId as string, quantity: Math.min(10, Math.max(1, item.quantity as number)) }))
        .slice(0, 20),
    };
  } catch {
    return { items: [] };
  }
}
