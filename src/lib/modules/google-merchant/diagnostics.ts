import { visibleFeedItems, type FeedStore, type FeedVariant } from "../../feed/google";
import { formatFeedPrice } from "../../money";

export type FeedWarning = { sku: string; code: "missing_identifier" | "missing_image"; message: string };

export type MerchantDiagnostics = {
  itemCount: number;
  missingIdentifier: number;
  missingImage: number;
  outOfStockOrHidden: number;
  shippingSummary: string;
  warnings: FeedWarning[];
};

function digits(value: string | null | undefined): string {
  return (value ?? "").replace(/\D/g, "");
}

export function diagnoseMerchantFeed(store: FeedStore, items: FeedVariant[], autoHideOutOfStock: boolean): MerchantDiagnostics {
  const visible = visibleFeedItems(items, autoHideOutOfStock);
  const warnings: FeedWarning[] = [];
  let missingIdentifier = 0;
  let missingImage = 0;
  let outOfStockOrHidden = 0;
  for (const item of items) {
    const hidden = item.status !== "active";
    const outOfStock = item.stock <= 0;
    if (hidden || (autoHideOutOfStock && outOfStock)) {
      outOfStockOrHidden += 1;
      continue;
    }
    if (!item.imageUrl?.trim()) {
      missingImage += 1;
      warnings.push({ sku: item.sku, code: "missing_image", message: "Missing image." });
    }
    const gtin = digits(item.gtin);
    const hasGtin = gtin.length >= 8 && gtin.length <= 14;
    if (!hasGtin && !item.mpn?.trim()) {
      missingIdentifier += 1;
      warnings.push({ sku: item.sku, code: "missing_identifier", message: "Missing GTIN and MPN." });
    }
  }
  const countries = store.shipTo.length ? store.shipTo.join(", ") : "no countries";
  const flat = formatFeedPrice(store.shippingFlatCents, store.currency);
  const shippingSummary =
    store.freeShippingThresholdCents == null
      ? `Flat ${flat} to ${countries}.`
      : `Flat ${flat} to ${countries}. Free at ${formatFeedPrice(store.freeShippingThresholdCents, store.currency)}.`;
  return {
    itemCount: visible.length,
    missingIdentifier,
    missingImage,
    outOfStockOrHidden,
    shippingSummary,
    warnings: warnings.slice(0, 50),
  };
}
