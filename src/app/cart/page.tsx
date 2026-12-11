import Link from "next/link";
import { Chrome } from "@/components/chrome";
import { db } from "@/lib/db";
import { formatMoney } from "@/lib/money";
import { customerShippingCents } from "@/lib/profit";
import { getCurrentStore } from "@/lib/store/current";
import { checkout, readCart, updateCart } from "@/lib/storefront/actions";

export default async function CartPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const store = await getCurrentStore();
  const { error } = await searchParams;
  const cart = await readCart();
  if (!store) return <main className="wrap"><p>Set up the database first.</p></main>;
  const variants = cart.items.length
    ? await db().variant.findMany({ where: { id: { in: cart.items.map((item) => item.variantId) }, product: { storeId: store.id } }, include: { product: true } })
    : [];
  const lines = cart.items.flatMap((item) => {
    const variant = variants.find((row) => row.id === item.variantId);
    if (!variant) return [];
    return [{ ...item, title: `${variant.product.title} — ${variant.title}`, priceCents: variant.priceCents }];
  });
  const subtotal = lines.reduce((sum, line) => sum + line.priceCents * line.quantity, 0);
  const shipping = customerShippingCents(subtotal, store.shippingFlatCents, store.freeShippingThresholdCents);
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
            <span className="price">{formatMoney(line.priceCents * line.quantity, store.currency)}</span>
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
      </div>
    </Chrome>
  );
}
