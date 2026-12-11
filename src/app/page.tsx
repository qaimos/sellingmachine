import Link from "next/link";
import { Beacon } from "@/components/beacon";
import { Chrome } from "@/components/chrome";
import { formatMoney } from "@/lib/money";
import { getCurrentStore, visibleProducts } from "@/lib/store/current";

export default async function HomePage() {
  const store = await getCurrentStore();
  if (!store) {
    return (
      <main className="wrap" style={{ padding: "48px 0" }}>
        <h1>SellingMachine needs a database</h1>
        <p>Set DATABASE_URL, run <code>npm run db:push</code> and <code>npm run db:seed</code>, then reload. The setup wizard on localhost is at /setup.</p>
        <p><Link href="/setup">Open setup</Link></p>
      </main>
    );
  }
  const products = await visibleProducts(store.id);
  return (
    <Chrome store={store}>
      <Beacon path="/" />
      <div className="wrap">
        <section className="hero">
          <div>
            <p className="kicker">{store.currency} · ships to {store.shipToCountries}</p>
            <h1>{store.name}</h1>
            <p className="lede">{store.tagline}</p>
          </div>
          <aside>
            <p>Flat shipping {formatMoney(store.shippingFlatCents, store.currency)}.</p>
            {store.freeShippingThresholdCents ? (
              <p>Free when the order reaches {formatMoney(store.freeShippingThresholdCents, store.currency)}.</p>
            ) : null}
          </aside>
        </section>
        <section className="grid" aria-label="Products">
          {products.map((product) => {
            const price = Math.min(...product.variants.filter((variant) => variant.stock > 0).map((variant) => variant.priceCents));
            return (
              <Link className="card" key={product.id} href={`/products/${product.slug}`}>
                <img src={product.images[0]?.url || "/products/mug.png"} alt={product.images[0]?.alt || product.title} width={800} height={800} />
                <div>
                  <h2>{product.title}</h2>
                  <span className="price">{formatMoney(price, store.currency)}</span>
                </div>
              </Link>
            );
          })}
        </section>
      </div>
    </Chrome>
  );
}
