import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Chrome } from "@/components/chrome";
import { DraftProduct } from "@/components/draft-product";
import { descriptionBlocks } from "@/lib/brand";
import { formatMoney } from "@/lib/money";
import { findQuickDraft, loadQuickStore } from "@/lib/quick-setup/present";
import { visibleProduct } from "@/lib/store/current";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function ShopProductPage({ params }: { params: Promise<{ slug: string; product: string }> }) {
  const { slug, product: productSlug } = await params;
  const loaded = await loadQuickStore(slug);
  if (!loaded) notFound();
  const basePath = `/shops/${loaded.store.slug}`;
  const draft = await findQuickDraft(loaded.store.id, productSlug);
  if (draft) {
    return <DraftProduct store={loaded.store} product={draft} basePath={basePath} countryName={loaded.presentation.countryName} />;
  }
  const product = await visibleProduct(loaded.store.id, productSlug);
  if (!product) notFound();
  const blocks = descriptionBlocks(product.description);
  const price = product.variants[0]?.priceCents ?? 0;
  return (
    <div style={{ background: loaded.store.themeBackground, color: loaded.store.themeInk, minHeight: "100vh" }}>
      <Chrome store={loaded.store} prefix={basePath} footerNote={`Ships to ${loaded.presentation.countryName} once you confirm it.`}>
        <div className="wrap">
          <nav className="crumbs" aria-label="Breadcrumb">
            <Link href={basePath}>Home</Link> / <span>{product.title}</span>
          </nav>
          <article className="product">
            <div className="gallery">
              <div className="gallery-main">
                <img src={product.images[0]?.url || "/products/mug.png"} alt={product.images[0]?.alt || product.title} width={800} height={800} />
              </div>
            </div>
            <div className="product-info">
              <p className="kicker">{product.brand}</p>
              <h1>{product.title}</h1>
              <div className="buybox">
                <p className="buy-price"><span>{price > 0 ? formatMoney(price, loaded.store.currency) : "Price not set"}</span></p>
                <p>This preview does not take payment. Checkout stays on the shop domain after you attach one.</p>
              </div>
              <div className="desc">
                <h2>Details</h2>
                {blocks.map((block, index) =>
                  block.type === "p" ? <p key={index}>{block.text}</p> : (
                    <ul key={index}>{block.items.map((item) => <li key={item}>{item}</li>)}</ul>
                  ),
                )}
              </div>
            </div>
          </article>
        </div>
      </Chrome>
    </div>
  );
}
