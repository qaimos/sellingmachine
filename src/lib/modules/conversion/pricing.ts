import { customerShippingCents, profitCents } from "../../profit";
import { conversionConfigSchema, conversionRulesEnabled, type ConversionConfig } from "./config";

export type PricingFees = {
  paymentFeeBps: number;
  paymentFixedFeeCents: number;
  minProfitCents: number;
  shippingFlatCents: number;
  freeShippingThresholdCents: number | null;
  neverPriceBelowCost: boolean;
};

export type PricingLineInput = {
  variantId: string;
  quantity: number;
  priceCents: number;
  costCents: number;
  role?: "upsell";
};

export type PricedLine = PricingLineInput & {
  unitPriceCents: number;
  adjustment: "none" | "quantity_break" | "bundle" | "upsell";
  label?: string;
};

export type PricingResult = {
  lines: PricedLine[];
  subtotalCents: number;
  warnings: string[];
  applied: boolean;
};

export function conversionIsActive(moduleEnabled: boolean, config: ConversionConfig, blockAutomaticDiscounts: boolean): boolean {
  return moduleEnabled && !blockAutomaticDiscounts && conversionRulesEnabled(config);
}

export function priceCart(input: {
  moduleEnabled: boolean;
  config: unknown;
  blockAutomaticDiscounts: boolean;
  fees: PricingFees;
  lines: PricingLineInput[];
}): PricingResult {
  const config = conversionConfigSchema.parse(input.config ?? {});
  const base = baseResult(input.lines);
  if (!input.moduleEnabled || !conversionRulesEnabled(config)) return base;
  if (input.blockAutomaticDiscounts) {
    return {
      ...base,
      warnings: ["This store blocks automatic discounts, so quantity breaks, bundles, and upsells stay off."],
    };
  }
  const warnings: string[] = [];
  const present = new Set(input.lines.map((line) => line.variantId));
  const discounted = input.lines.map((line) => discountLine(line, config, present, input.fees, warnings));
  const applied = discounted.some((line) => line.adjustment !== "none");
  const subtotal = sum(discounted);
  if (!applied) return { lines: discounted, subtotalCents: subtotal, warnings, applied: false };
  const shipping = customerShippingCents(subtotal, input.fees.shippingFlatCents, input.fees.freeShippingThresholdCents);
  const profit = cartProfit(discounted, shipping, input.fees);
  const belowMin = input.fees.neverPriceBelowCost && profit < input.fees.minProfitCents;
  if (profit < 0 || belowMin) {
    return {
      ...base,
      warnings: [
        ...warnings,
        profit < 0
          ? "Conversion pricing was not applied because the cart would have a negative margin."
          : "Conversion pricing was not applied because the order would drop under the minimum profit.",
      ],
    };
  }
  if (applied && profit < input.fees.minProfitCents) {
    warnings.push("Applied pricing clears cost but is under the store minimum profit.");
  }
  return { lines: discounted, subtotalCents: subtotal, warnings, applied };
}

function discountLine(
  line: PricingLineInput,
  config: ConversionConfig,
  present: Set<string>,
  fees: PricingFees,
  warnings: string[],
): PricedLine {
  const options: { percent: number; adjustment: PricedLine["adjustment"]; label: string }[] = [];
  if (config.quantityBreaks.enabled) {
    const tier = bestTier(config.quantityBreaks.tiers, line.quantity);
    if (tier) options.push({ percent: tier.percentOff, adjustment: "quantity_break", label: `Buy ${tier.minQuantity}, save ${tier.percentOff}%` });
  }
  if (config.bundles.enabled) {
    for (const offer of config.bundles.offers) {
      if (!offer.variantIds.includes(line.variantId)) continue;
      if (!offer.variantIds.every((id) => present.has(id))) continue;
      options.push({ percent: offer.percentOff, adjustment: "bundle", label: offer.title });
    }
  }
  if (config.upsells.enabled && line.role === "upsell") {
    for (const offer of config.upsells.offers) {
      if (offer.variantId !== line.variantId || offer.percentOff <= 0) continue;
      options.push({ percent: offer.percentOff, adjustment: "upsell", label: offer.headline });
    }
  }
  const best = options.sort((a, b) => b.percent - a.percent)[0];
  if (!best || best.percent <= 0) return { ...line, unitPriceCents: line.priceCents, adjustment: "none" };
  const unitPriceCents = Math.round((line.priceCents * (100 - best.percent)) / 100);
  if (!lineClearsCost(unitPriceCents, line, fees)) {
    warnings.push(`Skipped ${best.percent}% off ${line.variantId} because that price would sell below cost.`);
    return { ...line, unitPriceCents: line.priceCents, adjustment: "none" };
  }
  return { ...line, unitPriceCents, adjustment: best.adjustment, label: best.label };
}

function bestTier(tiers: { minQuantity: number; percentOff: number }[], quantity: number) {
  return tiers
    .filter((tier) => quantity >= tier.minQuantity && tier.percentOff > 0)
    .sort((a, b) => b.minQuantity - a.minQuantity || b.percentOff - a.percentOff)[0];
}

function lineClearsCost(unitPriceCents: number, line: PricingLineInput, fees: PricingFees): boolean {
  if (unitPriceCents < 1) return false;
  const profit = profitCents({
    priceCents: unitPriceCents * line.quantity,
    customerShippingCents: 0,
    paymentFeeBps: fees.paymentFeeBps,
    paymentFixedFeeCents: 0,
    supplierLandedCostCents: line.costCents * line.quantity,
  });
  return profit >= 0 && unitPriceCents >= line.costCents;
}

function cartProfit(lines: PricedLine[], shippingCents: number, fees: PricingFees): number {
  const subtotal = sum(lines);
  const cost = lines.reduce((total, line) => total + line.costCents * line.quantity, 0);
  return profitCents({
    priceCents: subtotal,
    customerShippingCents: shippingCents,
    paymentFeeBps: fees.paymentFeeBps,
    paymentFixedFeeCents: fees.paymentFixedFeeCents,
    supplierLandedCostCents: cost,
  });
}

function sum(lines: { unitPriceCents: number; quantity: number }[]): number {
  return lines.reduce((total, line) => total + line.unitPriceCents * line.quantity, 0);
}

function baseResult(lines: PricingLineInput[]): PricingResult {
  const priced = lines.map((line) => ({ ...line, unitPriceCents: line.priceCents, adjustment: "none" as const }));
  return { lines: priced, subtotalCents: sum(priced), warnings: [], applied: false };
}

export type StorefrontBreak = { variantId: string; variantTitle: string; minQuantity: number; percentOff: number; unitPriceCents: number };
export type StorefrontBundle = { id: string; title: string; percentOff: number };
export type StorefrontUpsell = { id: string; variantId: string; headline: string; percentOff: number; unitPriceCents: number };

export function productConversionCopy(input: {
  active: boolean;
  config: ConversionConfig;
  variants: { id: string; title: string; priceCents: number; costCents: number }[];
  fees: PricingFees;
}): { breaks: StorefrontBreak[]; bundles: StorefrontBundle[] } {
  if (!input.active) return { breaks: [], bundles: [] };
  const ids = new Set(input.variants.map((variant) => variant.id));
  const breaks: StorefrontBreak[] = [];
  if (input.config.quantityBreaks.enabled) {
    for (const variant of input.variants) {
      for (const tier of input.config.quantityBreaks.tiers) {
        const unitPriceCents = Math.round((variant.priceCents * (100 - tier.percentOff)) / 100);
        const sample = { variantId: variant.id, quantity: tier.minQuantity, priceCents: variant.priceCents, costCents: variant.costCents };
        if (!lineClearsCost(unitPriceCents, sample, input.fees)) continue;
        breaks.push({ variantId: variant.id, variantTitle: variant.title, minQuantity: tier.minQuantity, percentOff: tier.percentOff, unitPriceCents });
      }
    }
  }
  const bundles = input.config.bundles.enabled
    ? input.config.bundles.offers
        .filter((offer) => offer.variantIds.some((id) => ids.has(id)))
        .map((offer) => ({ id: offer.id, title: offer.title, percentOff: offer.percentOff }))
    : [];
  return { breaks, bundles };
}

export function upsellOfferPrice(input: {
  active: boolean;
  config: ConversionConfig;
  offer: { id: string; variantId: string; headline: string; percentOff: number };
  priceCents: number;
  costCents: number;
  fees: PricingFees;
}): StorefrontUpsell | null {
  if (!input.active || !input.config.upsells.enabled) return null;
  const unitPriceCents = Math.round((input.priceCents * (100 - input.offer.percentOff)) / 100);
  const sample = { variantId: input.offer.variantId, quantity: 1, priceCents: input.priceCents, costCents: input.costCents };
  if (input.offer.percentOff > 0 && !lineClearsCost(unitPriceCents, sample, input.fees)) return null;
  return { ...input.offer, unitPriceCents: input.offer.percentOff > 0 ? unitPriceCents : input.priceCents };
}
