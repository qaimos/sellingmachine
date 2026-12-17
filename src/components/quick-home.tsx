import type { Store } from "@prisma/client";
import Link from "next/link";
import { Chrome } from "@/components/chrome";
import { ProductCard } from "@/components/product-card";
import type { QuickPresentation } from "@/lib/quick-setup/present";

export type QuickShelfItem = {
  id: string;
  slug: string;
  title: string;
  draft: boolean;
  images: { url: string; alt: string }[];
  variants: { priceCents: number; stock: number }[];
};

export type QuickShelf = {
  slug: string;
  title: string;
  description: string;
  count: number;
};

function pathFor(basePath: string, path: string): string {
  if (!basePath) return path;
  return path === "/" ? basePath : `${basePath}${path}`;
}

export function QuickHome({
  store,
  presentation,
  items,
  shelves,
  setup,
  basePath,
  preview,
}: {
  store: Store;
  presentation: QuickPresentation;
  items: QuickShelfItem[];
  shelves: QuickShelf[];
  setup: boolean;
  basePath: string;
  preview: boolean;
}) {
  const drafts = items.filter((item) => item.draft);
  const published = items.filter((item) => !item.draft);
  return (
    <div
      className="quick-shop"
      style={{
        ["--paper" as string]: store.themeBackground,
        ["--ink" as string]: store.themeInk,
        ["--accent" as string]: store.themeAccent,
        background: "var(--paper)",
        color: "var(--ink)",
        minHeight: "100vh",
      }}
    >
      <Chrome
        store={store}
        prefix={basePath}
        announce="Sample shop · Draft products are not for sale · Prices are not set"
        footerNote={`${presentation.countryName ? `Ships to ${presentation.countryName} once you confirm it.` : "Shipping is not confirmed yet."} Draft policies are in the footer.`}
      >
        {setup ? (
          <aside className="wrap setup-next" aria-label="What to do next">
            <p className="kicker">What next</p>
            <h2>Your shop is a draft. You still decide what goes on sale.</h2>
            <ol>
              <li><Link href="/admin/products">Add real products and prices.</Link> The samples stay drafts until you publish them.</li>
              <li><Link href="/admin/settings">Connect Stripe</Link> before you take a payment, and confirm the shipping rate.</li>
              <li>
                {preview
                  ? <>This is a preview, so the shop already on this address was left alone. <Link href="/admin/settings">Attach a domain</Link> when you want this shop to be the one visitors see.</>
                  : <>This address is showing the new shop. <Link href="/admin/settings">Check the domain</Link> before you share it.</>}
              </li>
              <li><Link href="/admin/quick-setup">Regenerate or start over</Link> if the draft is off. Nothing here is locked.</li>
            </ol>
          </aside>
        ) : null}
        <section className="hero">
          <div className="wrap hero-grid">
            <div className="hero-copy">
              <p className="kicker">Draft shop · {presentation.countryName}</p>
              <h1>{presentation.heroHeadline}</h1>
              <p className="lede">{presentation.heroSub}</p>
              <div className="cta-row">
                <a className="btn primary" href="#products">See the samples</a>
                <Link className="btn ghost" href={pathFor(basePath, "/policies/shipping")}>Draft policies</Link>
              </div>
              <ul className="hero-points">
                <li>Samples, not a live catalog</li>
                <li>No prices until you set them</li>
                <li>Ships to {presentation.countryName} after you confirm it</li>
              </ul>
            </div>
            <div className="hero-art" aria-hidden={drafts.length === 0 && published.length === 0}>
              {(published.length ? published : drafts).slice(0, 3).map((product, index) => (
                <Link key={product.id} href={pathFor(basePath, `/products/${product.slug}`)} className={`hero-tile t${index}`}>
                  <img src={product.images[0]?.url || "/products/mug.png"} alt="" width={480} height={480} />
                </Link>
              ))}
            </div>
          </div>
        </section>
        <div className="wrap">
          {presentation.about ? (
            <section className="section" aria-labelledby="about">
              <h2 id="about">About this draft</h2>
              <p className="lede">{presentation.about}</p>
            </section>
          ) : null}
          {shelves.length > 1 ? (
            <section aria-labelledby="cats" className="section">
              <h2 id="cats">Categories</h2>
              <div className="cats">
                {shelves.map((shelf) => (
                  <Link key={shelf.slug} className="cat" href={pathFor(basePath, `/collections/${shelf.slug}`)}>
                    <span>
                      <strong>{shelf.title}</strong>
                      <small>{shelf.count} draft{shelf.count === 1 ? "" : "s"}</small>
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          ) : null}
          <section id="products" className="section" aria-labelledby="samples">
            <div className="section-head">
              <h2 id="samples">{published.length ? "Published" : "Sample products"}</h2>
              <p className="muted small">{drafts.length ? `${drafts.length} draft${drafts.length === 1 ? "" : "s"} · not for sale` : "No drafts"}</p>
            </div>
            {published.length ? (
              <div className="grid">
                {published.map((product) => (
                  <ProductCard key={product.id} product={product} currency={store.currency} freeThresholdCents={store.freeShippingThresholdCents} href={pathFor(basePath, `/products/${product.slug}`)} />
                ))}
              </div>
            ) : null}
            {drafts.length ? (
              <div className="grid">
                {drafts.map((product) => (
                  <ProductCard key={product.id} product={product} currency={store.currency} freeThresholdCents={null} href={pathFor(basePath, `/products/${product.slug}`)} draft />
                ))}
              </div>
            ) : (
              <p className="empty">No sample products yet. <Link href="/admin/quick-setup">Generate them</Link> or add your own.</p>
            )}
          </section>
        </div>
      </Chrome>
    </div>
  );
}
