import Link from "next/link";
import { Chrome } from "@/components/chrome";
import { db } from "@/lib/db";
import { formatMoney } from "@/lib/money";
import { customerShippingCents } from "@/lib/profit";
import { conversionConfigSchema } from "@/lib/modules/conversion/config";
import { conversionIsActive, priceCart, upsellOfferPrice, type PricingFees } from "@/lib/modules/conversion/pricing";
import { getModuleSnapshot } from "@/lib/modules/state";
import { getCurrentStore } from "@/lib/store/current";
import { addToCart, checkout, readCart, updateCart } from "@/lib/storefront/actions";

export default async function CartPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const store = await getCurrentStore();
  const { error } = await searchParams;
  const cart = await readCart();
  if (!store) return <main className="wrap"><p>Set up the database first.</p></main>;
  const [variants, conversion] = await Promise.all([
    cart.items.length
      ? db().variant.findMany({ where: { id: { in: cart.items.map((item) => item.variantId) }, product: { storeId: store.id } }, include: { product: true } })
      : Promise.resolve([]),
    getModuleSnapshot(store.id, "conversion").catch(() => null),
  ]);
  const fees: PricingFees = {
    paymentFeeBps: store.paymentFeeBps,
    paymentFixedFeeCents: store.paymentFixedFeeCents,
    minProfitCents: store.minProfitCents,
    shippingFlatCents: store.shippingFlatCents,
    freeShippingThresholdCents: store.freeShippingThresholdCents,
    neverPriceBelowCost: store.neverPriceBelowCost,
  };
  const config = conversionConfigSchema.parse(conversion?.config ?? {});
  const active = conversionIsActive(Boolean(conversion?.enabled), config, store.blockAutomaticDiscounts);
  const draft = cart.items.flatMap((item) => {
    const variant = variants.find((row) => row.id === item.variantId);
    if (!variant) return [];
    return [{
      variantId: item.variantId,
      quantity: item.quantity,
      priceCents: variant.priceCents,
      costCents: variant.costCents,
      role: item.role,
      title: `${variant.product.title} — ${variant.title}`,
    }];
  });
  const priced = priceCart({
    moduleEnabled: Boolean(conversion?.enabled),
    config,
    blockAutomaticDiscounts: store.blockAutomaticDiscounts,
    fees,
    lines: draft,
  });
  const lines = priced.lines.flatMap((line) => {
    const source = draft.find((item) => item.variantId === line.variantId);
    if (!source) return [];
    return [{ ...line, title: source.title }];
  });
  const subtotal = priced.subtotalCents;
  const shipping = customerShippingCents(subtotal, store.shippingFlatCents, store.freeShippingThresholdCents);
  const upsells = active ? config.upsells.offers.filter((offer) => !cart.items.some((item) => item.variantId === offer.variantId)) : [];
  const upsellVariants = upsells.length
    ? await db().variant.findMany({ where: { id: { in: upsells.map((offer) => offer.variantId) }, product: { storeId: store.id, status: "active" } }, include: { product: true } })
    : [];
  return (
    <Chrome store={store}>
      <div className="wrap" style={{ padding: "28px 0 64px" }}>
        <h1>Cart</h1>
        {error ? <p className="notice">{error}</p> : null}
        {lines.length === 0 ? <p>The cart is empty. <Link href="/">Continue browsing</Link>.</p> : null}
        {lines.map((line) => (
          <form key={line.variantId} action={updateCart} className="option">
            <input type="hidden" name="variantId" value={line.variantId} />
            <span>{line.title}</span>
            <label>
              Qty
              <input name="quantity" type="number" min={0} max={10} defaultValue={line.quantity} />
            </label>
            <span className="price">{formatMoney(line.unitPriceCents * line.quantity, store.currency)}</span>
            {line.label ? <span className="kicker">{line.label}</span> : null}
            <button className="btn secondary" type="submit">Update</button>
          </form>
        ))}
        {lines.length ? (
          <form action={checkout} className="stack" style={{ maxWidth: 420, marginTop: 20 }}>
            <p>Subtotal {formatMoney(subtotal, store.currency)}</p>
            <p>Shipping {formatMoney(shipping, store.currency)}</p>
            <p><strong>Total {formatMoney(subtotal + shipping, store.currency)}</strong></p>
            <label>
              Email
              <input name="email" type="email" required autoComplete="email" />
            </label>
            <button className="btn" type="submit">Checkout with Stripe</button>
            <p className="kicker">Payment is confirmed by the Stripe webhook, not by this page.</p>
          </form>
        ) : null}
        {upsellVariants.length ? (
          <section>
            <h2>Add-ons</h2>
            {upsellVariants.map((variant) => {
              const offer = upsells.find((item) => item.variantId === variant.id);
              if (!offer) return null;
              const pricedOffer = upsellOfferPrice({
                active,
                config,
                offer,
                priceCents: variant.priceCents,
                costCents: variant.costCents,
                fees,
              });
              if (!pricedOffer) return null;
              return (
                <form key={offer.id} action={addToCart} className="option">
                  <input type="hidden" name="variantId" value={variant.id} />
                  <input type="hidden" name="role" value="upsell" />
                  <span>{pricedOffer.headline} · {variant.product.title}</span>
                  <span className="price">{formatMoney(pricedOffer.unitPriceCents, store.currency)}</span>
                  <button className="btn secondary" type="submit">Add</button>
                </form>
              );
            })}
          </section>
        ) : null}
      </div>
    </Chrome>
  );
}
