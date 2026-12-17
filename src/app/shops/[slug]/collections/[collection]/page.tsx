import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Chrome } from "@/components/chrome";
import { ProductCard } from "@/components/product-card";
import { listQuickDrafts, loadQuickStore } from "@/lib/quick-setup/present";
import { visibleProducts } from "@/lib/store/current";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function ShopCollectionPage({ params }: { params: Promise<{ slug: string; collection: string }> }) {
  const { slug, collection: collectionSlug } = await params;
  const loaded = await loadQuickStore(slug);
  if (!loaded) notFound();
  const basePath = `/shops/${loaded.store.slug}`;
  const [drafts, active] = await Promise.all([
    listQuickDrafts(loaded.store.id, collectionSlug),
    visibleProducts(loaded.store.id, collectionSlug),
  ]);
  if (!drafts.length && !active.length) notFound();
  const title = drafts[0]?.collections.find((link) => link.collection.slug === collectionSlug)?.collection.title
    || active[0]?.collections.find((link) => link.collection.slug === collectionSlug)?.collection.title
    || collectionSlug;
  return (
    <div style={{ background: loaded.store.themeBackground, color: loaded.store.themeInk, minHeight: "100vh" }}>
      <Chrome store={loaded.store} prefix={basePath} footerNote={`Ships to ${loaded.presentation.countryName} once you confirm it.`}>
        <div className="wrap">
          <nav className="crumbs" aria-label="Breadcrumb"><Link href={basePath}>Home</Link> / <span>{title}</span></nav>
          <header className="page-head"><h1>{title}</h1></header>
          <section className="grid" aria-label={title}>
            {active.map((product) => (
              <ProductCard key={product.id} product={product} currency={loaded.store.currency} freeThresholdCents={loaded.store.freeShippingThresholdCents} href={`${basePath}/products/${product.slug}`} />
            ))}
            {drafts.map((product) => (
              <ProductCard key={product.id} product={product} currency={loaded.store.currency} freeThresholdCents={null} href={`${basePath}/products/${product.slug}`} draft />
            ))}
          </section>
        </div>
      </Chrome>
    </div>
  );
}
