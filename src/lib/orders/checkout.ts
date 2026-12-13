import { customerShippingCents, orderProfitCents } from "../profit";
import { buildCheckoutSessionParams } from "../stripe/session";
import { getStripe } from "../stripe/client";
import { db } from "../db";
import { shipTo } from "../store/current";
import { priceCart, type PricingFees } from "../modules/conversion/pricing";
import { getModuleSnapshot } from "../modules/state";

export type CheckoutItem = { variantId: string; quantity: number; role?: "upsell" };

export async function startCheckout(input: {
  storeId: string;
  email?: string;
  items: CheckoutItem[];
  origin: string;
  country?: string | null;
}): Promise<{ url: string; orderId: string } | { error: string }> {
  if (!process.env.STRIPE_SECRET_KEY) {
    return { error: "Stripe is not configured. Add STRIPE_SECRET_KEY to the environment." };
  }
  const cleaned = input.items
    .filter((item) => item.variantId && Number.isInteger(item.quantity))
    .map((item) => ({
      variantId: item.variantId,
      quantity: Math.min(10, Math.max(1, item.quantity)),
      ...(item.role === "upsell" ? { role: "upsell" as const } : {}),
    }))
    .slice(0, 20);
  if (!cleaned.length) return { error: "The cart is empty." };

  const store = await db().store.findUnique({ where: { id: input.storeId } });
  if (!store) return { error: "Store not found." };
  const variants = await db().variant.findMany({
    where: { id: { in: cleaned.map((item) => item.variantId) } },
    include: { product: { include: { images: { orderBy: { position: "asc" }, take: 1 } } } },
  });
  if (variants.length !== cleaned.length) return { error: "A cart item is no longer available." };
  const byId = new Map(variants.map((variant) => [variant.id, variant]));

  let subtotal = 0;
  let supplierCost = 0;
  const lines: { variantId: string; title: string; sku: string; quantity: number; priceCents: number; costCents: number; supplierVid: string | null; imageUrl?: string; role?: "upsell" }[] = [];
  for (const item of cleaned) {
    const variant = byId.get(item.variantId);
    if (!variant || variant.product.storeId !== store.id || variant.product.status !== "active") {
      return { error: "A cart item is no longer available." };
    }
    if (store.autoHideOutOfStock && variant.stock < item.quantity) {
      return { error: `${variant.product.title} does not have enough stock.` };
    }
    subtotal += variant.priceCents * item.quantity;
    supplierCost += variant.costCents * item.quantity;
    lines.push({
      variantId: variant.id,
      title: `${variant.product.title} — ${variant.title}`,
      sku: variant.sku,
      quantity: item.quantity,
      priceCents: variant.priceCents,
      costCents: variant.costCents,
      supplierVid: variant.supplierVid,
      imageUrl: variant.imageUrl || variant.product.images[0]?.url,
      role: item.role,
    });
  }
  const priced = await applyConversionPrices(store, lines);
  subtotal = priced.subtotalCents;
  for (const line of lines) {
    const next = priced.lines.find((item) => item.variantId === line.variantId);
    if (next) line.priceCents = next.unitPriceCents;
  }
  const shippingCents = customerShippingCents(subtotal, store.shippingFlatCents, store.freeShippingThresholdCents);
  const totalCents = subtotal + shippingCents;
  const connector = unique(variants.map((variant) => variant.product.supplierConnector).filter((value): value is string => Boolean(value)));

  const last = await db().order.aggregate({ where: { storeId: store.id }, _max: { number: true } });
  const order = await db().order.create({
    data: {
      storeId: store.id,
      number: (last._max.number ?? 1000) + 1,
      email: input.email || "pending@checkout.invalid",
      status: "pending",
      currency: store.currency,
      subtotalCents: subtotal,
      shippingCents,
      totalCents,
      supplierCostCents: supplierCost,
      profitCents: orderProfitCents({
        subtotalCents: subtotal,
        shippingCents,
        paymentFeeBps: store.paymentFeeBps,
        paymentFixedFeeCents: store.paymentFixedFeeCents,
        supplierLandedCostCents: supplierCost,
      }),
      supplierConnector: connector.length === 1 ? connector[0] : connector[0] ?? null,
      items: {
        create: lines.map((line) => ({
          variantId: line.variantId,
          sku: line.sku,
          title: line.title,
          quantity: line.quantity,
          priceCents: line.priceCents,
          costCents: line.costCents,
          supplierVid: line.supplierVid,
        })),
      },
    },
  });

  const host = new URL(input.origin).hostname;
  const includeImages = host !== "localhost" && host !== "127.0.0.1";
  try {
    const session = await getStripe().checkout.sessions.create(
      buildCheckoutSessionParams({
        orderId: order.id,
        storeId: store.id,
        currency: store.currency,
        customerEmail: input.email,
        lines: lines.map((line) => ({
          name: line.title,
          sku: line.sku,
          unitAmountCents: line.priceCents,
          quantity: line.quantity,
          imageUrl: line.imageUrl && includeImages ? new URL(line.imageUrl, input.origin).toString() : undefined,
        })),
        shippingCents,
        allowedCountries: shipTo(store),
        successUrl: `${input.origin}/orders/${order.id}?session_id={CHECKOUT_SESSION_ID}`,
        cancelUrl: `${input.origin}/cart`,
        includeImages,
      }),
    );
    if (!session.url) throw new Error("Stripe did not return a Checkout URL.");
    await db().order.update({ where: { id: order.id }, data: { stripeSessionId: session.id } });
    await db().analyticsEvent.create({
      data: { storeId: store.id, type: "checkout", path: "/cart", productId: variants[0]?.productId, country: input.country ?? null },
    });
    for (const variant of variants) {
      await db().productMetric.upsert({
        where: { productId: variant.productId },
        update: { checkouts: { increment: 1 } },
        create: { productId: variant.productId, checkouts: 1 },
      });
    }
    return { url: session.url, orderId: order.id };
  } catch (error) {
    await db().order.delete({ where: { id: order.id } }).catch(() => undefined);
    return { error: error instanceof Error ? error.message : "Could not start checkout." };
  }
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

async function applyConversionPrices(
  store: {
    id: string;
    blockAutomaticDiscounts: boolean;
    paymentFeeBps: number;
    paymentFixedFeeCents: number;
    minProfitCents: number;
    shippingFlatCents: number;
    freeShippingThresholdCents: number | null;
    neverPriceBelowCost: boolean;
  },
  lines: { variantId: string; quantity: number; priceCents: number; costCents: number; role?: "upsell" }[],
) {
  const fees: PricingFees = {
    paymentFeeBps: store.paymentFeeBps,
    paymentFixedFeeCents: store.paymentFixedFeeCents,
    minProfitCents: store.minProfitCents,
    shippingFlatCents: store.shippingFlatCents,
    freeShippingThresholdCents: store.freeShippingThresholdCents,
    neverPriceBelowCost: store.neverPriceBelowCost,
  };
  const base = priceCart({
    moduleEnabled: false,
    config: {},
    blockAutomaticDiscounts: store.blockAutomaticDiscounts,
    fees,
    lines,
  });
  try {
    const snapshot = await getModuleSnapshot(store.id, "conversion");
    if (!snapshot) return base;
    return priceCart({
      moduleEnabled: snapshot.enabled,
      config: snapshot.config,
      blockAutomaticDiscounts: store.blockAutomaticDiscounts,
      fees,
      lines,
    });
  } catch {
    return base;
  }
}
