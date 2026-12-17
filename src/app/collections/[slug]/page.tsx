import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Beacon } from "@/components/beacon";
import { Chrome } from "@/components/chrome";
import { ProductCard } from "@/components/product-card";
import { db } from "@/lib/db";
import { listQuickDrafts } from "@/lib/quick-setup/present";
import { getCurrentStore, visibleProducts } from "@/lib/store/current";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const store = await getCurrentStore();
  const collection = store ? await db().collection.findUnique({ where: { storeId_slug: { storeId: store.id, slug } } }) : null;
  return {
    title: collection?.title ?? "Collection",
    description: collection?.description,
    alternates: { canonical: `/collections/${slug}` },
  };
}

export default async function CollectionPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const store = await getCurrentStore();
  if (!store) notFound();
  const collection = await db().collection.findUnique({ where: { storeId_slug: { storeId: store.id, slug } } });
  if (!collection) notFound();
  const products = await visibleProducts(store.id, slug);
  const drafts = await listQuickDrafts(store.id, slug);
  return (
    <Chrome store={store}>
      <Beacon path={`/collections/${slug}`} />
      <div className="wrap">
        <nav className="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> / <span>{collection.title}</span></nav>
        <header className="page-head">
          <h1>{collection.title}</h1>
          <p className="lede">{collection.description}</p>
        </header>
        <section className="grid" aria-label={collection.title}>
          {products.map((product) => (
            <ProductCard key={product.id} product={product} currency={store.currency} freeThresholdCents={store.freeShippingThresholdCents} />
          ))}
          {drafts.map((product) => (
            <ProductCard key={product.id} product={product} currency={store.currency} freeThresholdCents={null} draft />
          ))}
        </section>
      </div>
    </Chrome>
  );
}
