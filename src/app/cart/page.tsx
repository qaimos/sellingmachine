import Link from "next/link";
import { Chrome } from "@/components/chrome";
import { ShippingBar } from "@/components/shipping-bar";
import { brandFor } from "@/lib/brand";
import { db } from "@/lib/db";
import { formatMoney } from "@/lib/money";
import { customerShippingCents } from "@/lib/profit";
import { conversionConfigSchema } from "@/lib/modules/conversion/config";
import { conversionIsActive, priceCart, upsellOfferPrice, type PricingFees } from "@/lib/modules/conversion/pricing";
import { getModuleSnapshot } from "@/lib/modules/state";
import { getCurrentStore } from "@/lib/store/current";
import { addToCart, checkout, readCart, removeFromCart, updateCart } from "@/lib/storefront/actions";

export const metadata = { title: "Your cart", robots: { index: false } };

export default async function CartPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const store = await getCurrentStore();
  const { error } = await searchParams;
  const cart = await readCart();
  if (!store) return <main className="wrap"><p>Set up the database first.</p></main>;
  const brand = brandFor(store);
  const variants = cart.items.length
    ? await db().variant.findMany({
        where: { id: { in: cart.items.map((item) => item.variantId) }, product: { storeId: store.id } },
        include: { product: { include: { images: { orderBy: { position: "asc" }, take: 1 } } } },
      })
    : [];
  const conversion = await getModuleSnapshot(store.id, "conversion").catch(() => null);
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
  const base = cart.items.flatMap((item) => {
    const variant = variants.find((row) => row.id === item.variantId);
    if (!variant) return [];
    const max = Math.max(1, Math.min(10, variant.stock));
    return [{
      ...item,
      quantity: Math.min(item.quantity, max),
      max,
      title: variant.product.title,
      option: variant.title,
      slug: variant.product.slug,
      image: variant.imageUrl || variant.product.images[0]?.url || "/products/mug.png",
      priceCents: variant.priceCents,
      costCents: variant.costCents,
    }];
  });
  const priced = priceCart({
    moduleEnabled: Boolean(conversion?.enabled),
    config,
    blockAutomaticDiscounts: store.blockAutomaticDiscounts,
    fees,
    lines: base,
  });
  const lines = base.map((line) => {
    const p = priced.lines.find((row) => row.variantId === line.variantId);
    return { ...line, unitPriceCents: p?.unitPriceCents ?? line.priceCents, label: p?.label };
  });
  const subtotal = priced.subtotalCents;
  const upsells = active ? config.upsells.offers.filter((offer) => !cart.items.some((item) => item.variantId === offer.variantId)) : [];
  const upsellVariants = upsells.length
    ? await db().variant.findMany({ where: { id: { in: upsells.map((offer) => offer.variantId) }, product: { storeId: store.id, status: "active" } }, include: { product: true } })
    : [];
  const shipping = customerShippingCents(subtotal, store.shippingFlatCents, store.freeShippingThresholdCents);
  return (
    <Chrome store={store}>
      <div className="wrap cart-page">
        <h1>Your cart</h1>
        {error ? <p className="notice" role="alert">{error}</p> : null}
        {lines.length === 0 ? (
          <div className="empty">
            <p>Your cart is empty.</p>
            <Link className="btn primary" href="/">Continue shopping</Link>
          </div>
        ) : (
          <div className="cart-grid">
            <section aria-label="Items in your cart">
              <ShippingBar subtotalCents={subtotal} thresholdCents={store.freeShippingThresholdCents} flatCents={store.shippingFlatCents} currency={store.currency} />
              <ul className="lines">
                {lines.map((line) => (
                  <li key={line.variantId} className="line">
                    <Link href={`/products/${line.slug}`}><img src={line.image} alt={line.title} width={96} height={96} /></Link>
                    <div className="line-info">
                      <Link href={`/products/${line.slug}`}><strong>{line.title}</strong></Link>
                      {line.option && line.option !== "Standard" ? <span className="muted small">{line.option}</span> : null}
                      <span className="muted small">{formatMoney(line.unitPriceCents, store.currency)} each</span>
                      {line.label ? <span className="kicker">{line.label}</span> : null}
                      <div className="line-actions">
                        <form action={updateCart} className="qty-form">
                          <input type="hidden" name="variantId" value={line.variantId} />
                          <label>
                            <span className="sr">Quantity for {line.title}</span>
                            <input name="quantity" type="number" inputMode="numeric" min={0} max={line.max} defaultValue={line.quantity} />
                          </label>
                          <button className="btn ghost small" type="submit">Update</button>
                        </form>
                        <form action={removeFromCart}>
                          <input type="hidden" name="variantId" value={line.variantId} />
                          <button className="linkbtn" type="submit">Remove</button>
                        </form>
                      </div>
                    </div>
                    <span className="price line-price">{formatMoney(line.unitPriceCents * line.quantity, store.currency)}</span>
                  </li>
                ))}
              </ul>
            </section>
            <aside id="checkout" className="summary" aria-label="Order summary">
              <h2>Order summary</h2>
              <dl>
                <div><dt>Subtotal</dt><dd>{formatMoney(subtotal, store.currency)}</dd></div>
                <div><dt>US shipping</dt><dd>{shipping === 0 ? "Free" : formatMoney(shipping, store.currency)}</dd></div>
                <div className="total"><dt>Total</dt><dd>{formatMoney(subtotal + shipping, store.currency)}</dd></div>
              </dl>
              <form action={checkout} className="stack">
                <label>
                  Email for your receipt and tracking
                  <input name="email" type="email" required autoComplete="email" placeholder="you@example.com" />
                </label>
                <button className="btn primary block" type="submit">Checkout securely with Stripe</button>
              </form>
              <ul className="assure">
                {brand.trust.map((item) => (<li key={item.title}><strong>{item.title}.</strong> {item.text}</li>))}
              </ul>
              <p className="muted small">We deliver to US addresses only. You confirm your delivery address on the Stripe page.</p>
            </aside>
          </div>
        )}
        {upsellVariants.length ? (
          <section className="section" aria-label="Add-ons">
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
