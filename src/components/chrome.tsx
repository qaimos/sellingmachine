import Link from "next/link";
import type { Store } from "@prisma/client";
import { readCart } from "@/lib/storefront/actions";
import { db } from "@/lib/db";
import { brandFor } from "@/lib/brand";
import { formatMoney } from "@/lib/money";
import { SantaHat, Snowfall } from "@/components/holiday-decor";
import { BUILT_BY_URL, showBuiltBy } from "@/lib/built-by";
import { copyrightYears } from "@/lib/copyright-years";
import { readStorefrontTheme } from "@/lib/storefront/theme-store";
import { themeClass, themeStyle } from "@/lib/storefront/themes";

function shopHref(prefix: string, path: string): string {
  if (!prefix) return path;
  return path === "/" ? prefix : `${prefix}${path}`;
}

export async function Chrome({
  store,
  children,
  prefix = "",
  announce,
  footerNote,
}: {
  store: Store | null;
  children: React.ReactNode;
  prefix?: string;
  announce?: React.ReactNode;
  footerNote?: string;
}) {
  const collections = store ? await db().collection.findMany({ where: { storeId: store.id }, orderBy: { title: "asc" } }) : [];
  const cart = store ? await readCart() : { items: [] };
  const count = cart.items.reduce((sum, item) => sum + item.quantity, 0);
  const brand = brandFor(store);
  const theme = store ? await readStorefrontTheme(store.id) : null;
  const threshold = store?.freeShippingThresholdCents;
  const content = (
    <>
      {store ? <Snowfall /> : null}
      <a className="skip" href="#content">Skip to content</a>
      {store ? (
        <div className="announce">
          {announce ? <p>{announce}</p> : (
            <p>
              {threshold ? <>Free US shipping on orders of {formatMoney(threshold, store.currency)}+ </> : null}
              <span aria-hidden="true">·</span> Tracked delivery <span aria-hidden="true">·</span> Secure checkout by Stripe
            </p>
          )}
        </div>
      ) : null}
      <header className="masthead">
        <div className="wrap mast">
          <Link className="mark" href={shopHref(prefix, "/")} aria-label={`${store?.name ?? "Store"} home`}>
            <i aria-hidden="true">
              {(store?.name ?? "S").slice(0, 1)}
              <SantaHat className="santa-hat-logo" />
            </i>
            <strong>{store?.name ?? "SellingMachine"}</strong>
          </Link>
          <nav className="nav" aria-label="Shop">
            {collections.map((collection) => (
              <Link key={collection.id} href={shopHref(prefix, `/collections/${collection.slug}`)}>
                {collection.title}
              </Link>
            ))}
            <Link className="cart-link" href="/cart" aria-label={`Cart, ${count} item${count === 1 ? "" : "s"}`}>
              Cart <span className="badge">{count}</span>
            </Link>
          </nav>
        </div>
      </header>
      <main id="content">{children}</main>
      <footer className="site-footer">
        <div className="wrap footer-grid">
          <div>
            <p className="footer-name">{store?.name}</p>
            <p className="muted small">{footerNote ?? `${brand.eyebrow}. Ships to US addresses only.`}</p>
            {brand.operator ? <p className="muted small">{brand.operator}</p> : null}
            {store?.supportEmail ? <p className="small"><a href={`mailto:${store.supportEmail}`}>{store.supportEmail}</a></p> : null}
          </div>
          <div className="footer-links">
            <p className="footer-head">Shop</p>
            {collections.map((collection) => (
              <Link key={collection.id} href={shopHref(prefix, `/collections/${collection.slug}`)}>{collection.title}</Link>
            ))}
          </div>
          <div className="footer-links">
            <p className="footer-head">Help</p>
            <Link href={shopHref(prefix, "/policies/shipping")}>Shipping</Link>
            <Link href={shopHref(prefix, "/policies/returns")}>Returns</Link>
            <Link href={shopHref(prefix, "/policies/privacy")}>Privacy</Link>
            <Link href={shopHref(prefix, "/policies/terms")}>Terms</Link>
          </div>
        </div>
        <div className="wrap footer-base">
          <p className="muted small">© {copyrightYears(store?.createdAt)} {store?.name}. Prices in {store?.currency ?? "USD"}. Payments processed by Stripe.</p>
          {showBuiltBy() ? (
            <p className="muted small built-by">Built by <a href={BUILT_BY_URL} rel="noopener">qaimos.co.uk</a></p>
          ) : null}
        </div>
      </footer>
    </>
  );
  // Stores without a chosen design render exactly the same markup as before.
  if (!theme) return content;
  return (
    <div className={themeClass(theme)} style={themeStyle(theme) as React.CSSProperties}>
      {content}
    </div>
  );
}
