import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Beacon } from "@/components/beacon";
import { Chrome } from "@/components/chrome";
import { db } from "@/lib/db";
import { formatMoney } from "@/lib/money";
import { getCurrentStore, visibleProducts } from "@/lib/store/current";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const store = await getCurrentStore();
  const collection = store ? await db().collection.findUnique({ where: { storeId_slug: { storeId: store.id, slug } } }) : null;
  return { title: collection?.title ?? "Collection", description: collection?.description };
}

export default async function CollectionPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const store = await getCurrentStore();
  if (!store) notFound();
  const collection = await db().collection.findUnique({ where: { storeId_slug: { storeId: store.id, slug } } });
  if (!collection) notFound();
  const products = await visibleProducts(store.id, slug);
  return (
    <Chrome store={store}>
      <Beacon path={`/collections/${slug}`} />
      <div className="wrap">
        <p className="kicker">Collection</p>
        <h1 style={{ fontFamily: "var(--font-display), Georgia, serif", fontSize: "3rem", letterSpacing: "-0.04em", marginTop: 8 }}>{collection.title}</h1>
        <p className="lede">{collection.description}</p>
        <section className="grid">
          {products.map((product) => (
            <Link className="card" key={product.id} href={`/products/${product.slug}`}>
              <img src={product.images[0]?.url || "/products/mug.png"} alt={product.images[0]?.alt || ""} width={800} height={800} />
              <div>
                <h2>{product.title}</h2>
                <span className="price">{formatMoney(product.variants[0]?.priceCents ?? 0, store.currency)}</span>
              </div>
            </Link>
          ))}
        </section>
      </div>
    </Chrome>
  );
}
