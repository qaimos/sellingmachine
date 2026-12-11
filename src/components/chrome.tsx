import Link from "next/link";
import type { Store } from "@prisma/client";
import { readCart } from "@/lib/storefront/actions";
import { db } from "@/lib/db";

export async function Chrome({
  store,
  children,
}: {
  store: Store | null;
  children: React.ReactNode;
}) {
  const collections = store ? await db().collection.findMany({ where: { storeId: store.id }, orderBy: { title: "asc" } }) : [];
  const cart = store ? await readCart() : { items: [] };
  const count = cart.items.reduce((sum, item) => sum + item.quantity, 0);
  return (
    <>
      <a className="kicker" href="#content" style={{ position: "absolute", left: 12, top: -40 }}>
        Skip to content
      </a>
      <header className="wrap mast">
        <Link className="mark" href="/">
          <i aria-hidden="true" />
          <strong>{store?.name ?? "SellingMachine"}</strong>
        </Link>
        <nav className="nav" aria-label="Shop">
          {collections.map((collection) => (
            <Link key={collection.id} href={`/collections/${collection.slug}`}>
              {collection.title}
            </Link>
          ))}
          <Link href="/cart">Cart ({count})</Link>
        </nav>
      </header>
      <main id="content">{children}</main>
      <footer className="wrap site-footer">
        <div>
          <Link href="/policies/shipping">Shipping</Link>
          <Link href="/policies/returns">Returns</Link>
          <Link href="/policies/privacy">Privacy</Link>
          <Link href="/policies/terms">Terms</Link>
        </div>
        <p className="kicker">Powered by SellingMachine</p>
      </footer>
    </>
  );
}
