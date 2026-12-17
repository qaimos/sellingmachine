import type { Metadata } from "next";
import Link from "next/link";
import { Beacon } from "@/components/beacon";
import { Chrome } from "@/components/chrome";
import { SantaHat } from "@/components/holiday-decor";
import { ProductCard } from "@/components/product-card";
import { QuickStorefront } from "@/components/quick-storefront";
import { brandFor } from "@/lib/brand";
import { db } from "@/lib/db";
import { formatMoney } from "@/lib/money";
import { quickSetupDraftOnly, readQuickSetupPresentation } from "@/lib/quick-setup/present";
import { getCurrentStore, visibleProducts } from "@/lib/store/current";

export async function generateMetadata(): Promise<Metadata> {
  const store = await getCurrentStore();
  if (!store) return {};
  const brand = brandFor(store);
  const draftOnly = await quickSetupDraftOnly(store.id);
  return {
    title: { absolute: `${store.name} | ${brand.eyebrow}` },
    description: store.tagline,
    alternates: { canonical: "/" },
    openGraph: { title: store.name, description: store.tagline, type: "website", siteName: store.name },
    ...(draftOnly ? { robots: { index: false, follow: false } } : {}),
  };
}

export default async function HomePage({ searchParams }: { searchParams: Promise<{ setup?: string }> }) {
  const query = await searchParams;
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
  const presentation = await readQuickSetupPresentation(store.id);
  if (presentation) {
    return (
      <QuickStorefront
        store={store}
        presentation={presentation}
        setup={query.setup === "1"}
        basePath=""
        preview={false}
      />
    );
  }
  const brand = brandFor(store);
  const products = await visibleProducts(store.id);
  const collections = await db().collection.findMany({
    where: { storeId: store.id },
    orderBy: { title: "asc" },
    include: { products: { include: { product: { include: { images: { orderBy: { position: "asc" }, take: 1 }, variants: true } } } } },
  });
  const hero = products.slice(0, 3);
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "Organization", name: store.name, url: `https://${store.domain}`, email: store.supportEmail || undefined, parentOrganization: { "@type": "Organization", name: "QAIMOS LTD" } },
      { "@type": "WebSite", name: store.name, url: `https://${store.domain}`, description: store.tagline },
    ],
  };
  return (
    <Chrome store={store}>
      <Beacon path="/" />
      <section className="hero">
        <div className="wrap hero-grid">
          <div className="hero-copy">
            <p className="kicker"><SantaHat className="santa-hat-kicker" />{brand.eyebrow}</p>
            <h1>{brand.headline}</h1>
            <p className="lede">{brand.sub}</p>
            <div className="cta-row">
              <a className="btn primary" href="#products">{brand.cta}</a>
              <Link className="btn ghost" href="/policies/shipping">Shipping &amp; returns</Link>
            </div>
            <ul className="hero-points">
              <li>{store.freeShippingThresholdCents ? `Free US shipping over ${formatMoney(store.freeShippingThresholdCents, store.currency)}` : "US shipping"}</li>
              <li>Tracked delivery</li>
              <li>Secure Stripe checkout</li>
            </ul>
          </div>
          <div className="hero-art" aria-hidden={hero.length === 0}>
            {hero.map((product, index) => (
              <Link key={product.id} href={`/products/${product.slug}`} className={`hero-tile t${index}`}>
                <img src={product.images[0]?.url || "/products/mug.png"} alt={product.images[0]?.alt || product.title} width={480} height={480} />
              </Link>
            ))}
          </div>
        </div>
      </section>
      <div className="wrap">
        {collections.length > 1 ? (
          <section aria-labelledby="cats" className="section">
            <h2 id="cats">Shop by category</h2>
            <div className="cats">
              {collections.map((collection) => {
                const first = collection.products.map((row) => row.product).find((product) => product.images[0] && product.status === "active");
                return (
                  <Link key={collection.id} className="cat" href={`/collections/${collection.slug}`}>
                    {first ? <img src={first.images[0].url} alt="" width={320} height={320} loading="lazy" /> : null}
                    <span>
                      <strong>{collection.title}</strong>
                      <small>{collection.products.length} products</small>
                    </span>
                  </Link>
                );
              })}
            </div>
          </section>
        ) : null}
        <section id="products" aria-labelledby="all" className="section">
          <div className="section-head">
            <h2 id="all">All products</h2>
            <p className="muted small">{products.length} products · US shipping only</p>
          </div>
          <div className="grid">
            {products.map((product) => (
              <ProductCard key={product.id} product={product} currency={store.currency} freeThresholdCents={store.freeShippingThresholdCents} />
            ))}
          </div>
        </section>
        <section className="trust" aria-label="Why shop with us">
          {brand.trust.map((item) => (
            <div key={item.title}>
              <strong>{item.title}</strong>
              <p className="muted small">{item.text}</p>
            </div>
          ))}
        </section>
      </div>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
    </Chrome>
  );
}
